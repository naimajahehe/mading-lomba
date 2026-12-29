/**
 * Middleware proteksi endpoint.
 * Memverifikasi access token (purpose: 'access') dari header X-API-TOKEN atau Authorization: Bearer,
 * memastikan user ada dan sudah terverifikasi, lalu menempelkan data user ke req.user.
 */
import type {NextFunction, Request, Response} from "express";
import UserModel from "../modules/user/models/user.model";
import type {UserRequest} from "../types/user.types";
import {JWT} from "../utils/jwt";
import {AuthError} from "../errors/auth-error";
import {ResponseError} from "../errors/response-error";

/** Ekstrak access token dari header X-API-TOKEN atau Authorization: Bearer <token>. */
export function extractAccessToken(req: Request): string | undefined {
    const apiToken = req.get('X-API-TOKEN')?.trim();
    if (apiToken) return apiToken;
    const authHeader = req.get('Authorization')?.trim();
    if (authHeader && /^Bearer\s+/i.test(authHeader)) {
        return authHeader.replace(/^Bearer\s+/i, '').trim() || undefined;
    }
    return undefined;
}

export const authMiddleware = async (req: UserRequest, res: Response, next: NextFunction) => {
    try {
        const token = extractAccessToken(req);
        if (!token) {
            throw new AuthError('API token is required');
        }

        // Verifikasi token khusus purpose 'access', lalu pastikan user masih ada & terverifikasi
        const decoded = JWT.verify(token, 'access');
        const user = await UserModel.findById(decoded.id);
        if (!user) {
            throw new AuthError('User not found');
        }
        if (!user.isVerified) {
            throw new AuthError('Email is not verified');
        }

        req.user = user;
        next();
    } catch (e) {
        next(e);
    }
};

/**
 * Seperti authMiddleware, tapi untuk route publik yang PERILAKUNYA berubah
 * jika ada user login (mis. GET /competitions untuk visibilitas lomba pending/rejected milik sendiri).
 * Token hilang/invalid/kedaluwarsa TIDAK melempar error — request diteruskan sebagai tamu.
 */
export const optionalAuthMiddleware = async (req: UserRequest, res: Response, next: NextFunction) => {
    try {
        const token = extractAccessToken(req);
        if (token) {
            const decoded = JWT.verify(token, 'access');
            const user = await UserModel.findById(decoded.id);
            if (user && user.isVerified) {
                req.user = user;
            }
        }
    } catch {
        // token tidak valid/kedaluwarsa pada route opsional — lanjutkan sebagai tamu
    }
    next();
};

/**
 * Wajib dipasang SETELAH authMiddleware (butuh req.user sudah terisi).
 * Menolak request dengan 403 jika user yang login bukan admin.
 */
export const adminMiddleware = (req: UserRequest, res: Response, next: NextFunction) => {
    if (req.user?.role !== 'admin') {
        return next(new ResponseError(403, 'Forbidden: admin only'));
    }
    next();
};
