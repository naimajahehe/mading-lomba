/**
 * Utility JWT: pembuatan dan verifikasi token dengan pemisahan klaim `purpose`.
 * - Access token         : berlaku 15 menit (purpose: 'access')
 * - Refresh token        : berlaku 15 hari (purpose: 'refresh'), disimpan di Session
 * - Email verify token   : berlaku 1 jam (purpose: 'verify-email')
 * - Password reset token : berlaku 15 menit (purpose: 'reset-password') + jti sekali pakai
 */
import jwt, {type SignOptions} from 'jsonwebtoken';
import 'dotenv/config';
import {randomUUID} from "node:crypto";
import {AuthError} from "../errors/auth-error";
import type {TokenPayload, TokenPurpose} from "../types/common.types";

const getAccessSecret = (): string => {
    const secret = process.env.JWT_ACCESS_SECRET;
    if (!secret) throw new Error('JWT_ACCESS_SECRET is not configured');
    return secret;
};

const getRefreshSecret = (): string => {
    const secret = process.env.JWT_REFRESH_SECRET;
    if (!secret) throw new Error('JWT_REFRESH_SECRET is not configured');
    return secret;
};

/** Masa berlaku refresh token dan dokumen Session (15 hari) — disinkronkan di satu konstanta. */
export const REFRESH_TOKEN_TTL_DAYS = 15;
export const REFRESH_TOKEN_TTL_MS = REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000;

export class JWT {
    /** Membuat access token (default 15 menit, purpose: 'access'). */
    static sign(payload: Pick<TokenPayload, 'id'>): string {
        const expiresIn = (process.env.JWT_ACCESS_EXPIRES || '15m') as SignOptions['expiresIn'];
        return jwt.sign({ id: payload.id, purpose: 'access' as TokenPurpose }, getAccessSecret(), { expiresIn });
    }

    /** Membuat token verifikasi email (1 jam, purpose: 'verify-email'). */
    static signEmailVerify(payload: Pick<TokenPayload, 'id'>): string {
        return jwt.sign({ id: payload.id, purpose: 'verify-email' as TokenPurpose }, getAccessSecret(), { expiresIn: '1h' });
    }

    /** Membuat token reset password sekali pakai (15 menit, purpose: 'reset-password', disertai jti). */
    static signPasswordReset(payload: Pick<TokenPayload, 'id'>): { token: string; jti: string } {
        const jti = randomUUID();
        const token = jwt.sign(
            { id: payload.id, purpose: 'reset-password' as TokenPurpose },
            getAccessSecret(),
            { expiresIn: '15m', jwtid: jti }
        );
        return { token, jti };
    }

    /** Membuat refresh token (15 hari, purpose: 'refresh', jti unik). */
    static signRefresh(payload: Pick<TokenPayload, 'id'>): string {
        const expiresIn = (process.env.JWT_REFRESH_EXPIRES || `${REFRESH_TOKEN_TTL_DAYS}d`) as SignOptions['expiresIn'];
        return jwt.sign(
            { id: payload.id, purpose: 'refresh' as TokenPurpose },
            getRefreshSecret(),
            { expiresIn, jwtid: randomUUID() }
        );
    }

    /** Memverifikasi token dan memastikan klaim `purpose` cocok dengan tujuan endpoint. */
    static verify(token: string, expectedPurpose: TokenPurpose = 'access'): TokenPayload {
        const decoded = jwt.verify(token, getAccessSecret()) as TokenPayload;
        if (typeof decoded !== "object" || !('id' in decoded) || decoded.purpose !== expectedPurpose) {
            throw new AuthError('Invalid Token');
        }
        return decoded;
    }

    /** Memverifikasi refresh token; melempar error jika invalid/kedaluwarsa/purpose salah. */
    static verifyRefresh(token: string): TokenPayload {
        const decoded = jwt.verify(token, getRefreshSecret()) as TokenPayload;
        if (typeof decoded !== "object" || !('id' in decoded) || decoded.purpose !== 'refresh') {
            throw new AuthError('Invalid Token');
        }
        return decoded;
    }
}
