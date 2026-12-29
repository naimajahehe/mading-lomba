import type {
    AuthGoogleRequest,
    AuthLoginRequest,
    AuthRegisterRequest,
    AuthRegisterResponse,
    AuthResetPasswordRequest,
    AuthResponse,
    AuthTokenResponse
} from "../../../types/auth.types";
import type {TokenPayload, TokenPurpose} from "../../../types/common.types";
import {Validation} from "../../../validations/validation";
import UserModel from "../../user/models/user.model";
import {ResponseError} from "../../../errors/response-error";
import {Nodemailer} from "../../../utils/nodemailer";
import {JWT, REFRESH_TOKEN_TTL_MS} from "../../../utils/jwt";
import {GoogleAuth} from "../../../utils/google-auth";
import bcrypt from "bcrypt";
import {Types} from "mongoose";
import {customAlphabet} from "nanoid";
import {authResponse, registerResponse} from "../responses/auth.response";
import {AuthValidation} from "../validations/auth.validation";
import Session from "../models/session.model";
import {AuthError} from "../../../errors/auth-error";
import logger from "../../../applications/logging";

const randomDigits = customAlphabet('0123456789', 4);
const OTP_TTL_MS = 10 * 60 * 1000; // 10 menit
const OTP_MAX_ATTEMPTS = 5;

/**
 * AuthService — seluruh logika bisnis autentikasi.
 * Memisahkan tujuan token (access / refresh / verify-email / reset-password),
 * membatasi percobaan & TTL OTP, serta mencegah account takeover & pre-hijacking.
 */
export class AuthService {
    /** Helper: cari user berdasarkan email tervalidasi (dinormalisasi lowercase). */
    private static async findByEmailOptional(email: string) {
        const validateEmail: string = Validation.validate(AuthValidation.EMAIL, email);
        return UserModel.findOne({ email: validateEmail });
    }

    /** Helper: verifikasi token sesuai `expectedPurpose` lalu cari user dari payload-nya. */
    private static async findByToken(token: string, expectedPurpose: TokenPurpose) {
        const validateToken: string = Validation.validate(AuthValidation.TOKEN, token);
        const decoded: TokenPayload = JWT.verify(validateToken, expectedPurpose);
        if (!Types.ObjectId.isValid(decoded.id)) {
            throw new AuthError('Invalid Token');
        }
        const user = await UserModel.findById(new Types.ObjectId(decoded.id));
        if (!user) throw new ResponseError(404, 'User not found');
        return { user, decoded };
    }

    /**
     * Mendaftarkan user baru.
     * Alur: validasi → cek duplikat → hash password → simpan → kirim email verifikasi.
     * Tidak mengembalikan token; user wajib verifikasi email sebelum login.
     */
    static async register(request: AuthRegisterRequest): Promise<AuthRegisterResponse> {
        const registerRequest: AuthRegisterRequest = Validation.validate(AuthValidation.REGISTER, request);

        // Username dan email harus unik
        const registerUser = await UserModel.findOne({
            $or: [{ username: registerRequest.username }, { email: registerRequest.email }]
        });
        if (registerUser) throw new ResponseError(400, 'Username or email already exists');

        const hashedPassword = await bcrypt.hash(registerRequest.password, 10);
        const { confirmPassword, ...data } = registerRequest;
        const user = new UserModel({
            ...data,
            password: hashedPassword,
        });

        await user.save();

        // Token verifikasi memakai purpose khusus 'verify-email' (tidak bisa dipakai sebagai access token)
        const verifyToken = JWT.signEmailVerify({ id: user._id.toString() });
        Nodemailer.sendVerifyEmail(verifyToken, user.email)
            .catch(err => logger.warn(`Failed to send verify email: ${err.message}`));

        return registerResponse(user);
    }

    /**
     * Login dengan username & password.
     * Ditolak jika email belum diverifikasi (403).
     * Menghasilkan access token + refresh token, dan menyimpan sesi di database.
     */
    static async login(request: AuthLoginRequest): Promise<AuthResponse> {
        const loginRequest: AuthLoginRequest = Validation.validate(AuthValidation.LOGIN, request);
        const user = await UserModel.findOne({
            username: loginRequest.username
        });
        // Pesan error seragam agar tidak membocorkan eksistensi username atau metode login
        if (!user || !user.password) {
            throw new ResponseError(400, 'Incorrect username or password');
        }

        const isMatch: boolean = await bcrypt.compare(loginRequest.password, user.password);
        if (!isMatch) throw new ResponseError(400, 'Incorrect username or password');

        // Wajib verifikasi email terlebih dahulu
        if (!user.isVerified) throw new ResponseError(403, 'Email is not verified, please verify your email first');

        const [accessToken, refreshToken] = [
            JWT.sign({ id: user._id.toString() }),
            JWT.signRefresh({ id: user._id.toString() })
        ];

        await new Session({
            user: user._id,
            token: refreshToken,
            expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS)
        }).save();

        return authResponse(user, accessToken, refreshToken);
    }

    /**
     * Login/daftar otomatis lewat Google (Google Identity Services mengirim ID token dari frontend).
     * - googleId sudah pernah dipakai login       -> langsung login akun itu
     * - email sudah terdaftar (register manual)   -> ditautkan ke googleId; jika sebelumnya belum
     *   terverifikasi, password lokal dihapus untuk mencegah serangan pre-account hijacking
     * - belum terdaftar sama sekali               -> akun baru dibuat, isVerified true
     */
    static async googleLogin(request: AuthGoogleRequest): Promise<AuthResponse> {
        const validated: AuthGoogleRequest = Validation.validate(AuthValidation.GOOGLE_LOGIN, request);
        const profile = await GoogleAuth.verifyIdToken(validated.idToken);
        const normalizedEmail = profile.email.trim().toLowerCase();

        let user = await UserModel.findOne({ googleId: profile.googleId });

        if (!user) {
            user = await UserModel.findOne({ email: normalizedEmail });
            if (user) {
                // Cegah pre-hijacking: jika akun belum pernah memverifikasi email sebelumnya,
                // hapus password yang mungkin dibuat oleh pihak lain yang mengklaim email ini.
                if (!user.isVerified) {
                    user.password = null;
                    await Session.deleteMany({ user: user._id });
                }
                user.googleId = profile.googleId;
                user.isVerified = true;
                await user.save();
            }
        }

        if (!user) {
            const username = await this.generateUniqueUsername(normalizedEmail);
            user = new UserModel({
                firstName: profile.firstName,
                lastName: profile.lastName,
                email: normalizedEmail,
                username,
                password: null,
                gender: null,
                isVerified: true,
                googleId: profile.googleId
            });
            await user.save();
        }

        const [accessToken, refreshToken] = [
            JWT.sign({ id: user._id.toString() }),
            JWT.signRefresh({ id: user._id.toString() })
        ];

        await new Session({
            user: user._id,
            token: refreshToken,
            expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS)
        }).save();

        return authResponse(user, accessToken, refreshToken);
    }

    /** Turunkan username dari bagian lokal email; tambah suffix acak sampai unik. */
    private static async generateUniqueUsername(email: string): Promise<string> {
        const cleaned = email.split('@')[0].toLowerCase().replace(/[^a-z0-9]/g, '');
        const base = cleaned.length >= 5 ? cleaned.slice(0, 90) : `${cleaned}user`.slice(0, 90);

        let username = base;
        while (await UserModel.findOne({ username })) {
            username = `${base}${randomDigits()}`;
        }
        return username;
    }

    /** Mengirim ulang email verifikasi tanpa membocorkan status pendaftaran email. */
    static async resendVerifyEmail(email: string): Promise<void> {
        const user = await this.findByEmailOptional(email);
        if (!user || user.isVerified) return;

        const verifyToken = JWT.signEmailVerify({ id: user._id.toString() });
        await Nodemailer.sendVerifyEmail(verifyToken, user.email);
    }

    /**
     * Memverifikasi email dari link yang diklik user.
     * Hanya menerima token dengan purpose 'verify-email'.
     */
    static async verifyEmail(token: string): Promise<void> {
        const { user } = await this.findByToken(token, 'verify-email');

        if (user.isVerified) {
            throw new ResponseError(400, 'User is already verified');
        }

        user.isVerified = true;
        await user.save();
    }

    /**
     * Langkah 1 reset password: kirim kode 6 digit ke email dan simpan beserta TTL 10 menit.
     * Tidak mengembalikan kode OTP ke caller dan tidak membocorkan apakah email terdaftar.
     */
    static async forgotPassword(email: string): Promise<void> {
        const user = await this.findByEmailOptional(email);
        if (!user) return;

        const code = await Nodemailer.sendVerificationCode(user.email);
        user.verificationCode = code;
        user.verificationCodeExpiresAt = new Date(Date.now() + OTP_TTL_MS);
        user.verificationCodeAttempts = 0;
        await user.save();
    }

    /**
     * Langkah 2 reset password: cocokkan kode dari email dengan validasi TTL & batas percobaan.
     * Mengembalikan token reset khusus (purpose: 'reset-password', sekali pakai via jti).
     */
    static async verificationCode(code: number, email: string): Promise<AuthTokenResponse> {
        const validateCode = Validation.validate(AuthValidation.VERIFICATION_CODE, code);
        const user = await this.findByEmailOptional(email);

        if (!user || !user.verificationCode) {
            throw new ResponseError(400, 'Invalid or expired verification code');
        }

        if (!user.verificationCodeExpiresAt || user.verificationCodeExpiresAt.getTime() < Date.now()) {
            user.verificationCode = null;
            user.verificationCodeExpiresAt = null;
            user.verificationCodeAttempts = 0;
            await user.save();
            throw new ResponseError(400, 'Verification code has expired, please request a new one');
        }

        if (user.verificationCode !== validateCode) {
            user.verificationCodeAttempts = (user.verificationCodeAttempts || 0) + 1;
            if (user.verificationCodeAttempts >= OTP_MAX_ATTEMPTS) {
                user.verificationCode = null;
                user.verificationCodeExpiresAt = null;
                user.verificationCodeAttempts = 0;
                await user.save();
                throw new ResponseError(429, 'Too many invalid attempts, please request a new verification code');
            }
            await user.save();
            throw new ResponseError(400, 'Invalid verification code');
        }

        const { token, jti } = JWT.signPasswordReset({ id: user._id.toString() });
        user.verificationCode = null;
        user.verificationCodeExpiresAt = null;
        user.verificationCodeAttempts = 0;
        user.resetTokenJti = jti;
        await user.save();

        return { token };
    }

    /**
     * Langkah 3 reset password: ganti password memakai token reset sekali pakai (purpose: 'reset-password').
     * Setelah berhasil, token reset dicabut (jti dihapus) dan SEMUA sesi refresh token user ikut dicabut.
     */
    static async resetPassword(request: AuthResetPasswordRequest, token: string): Promise<void> {
        const requestPassword: AuthResetPasswordRequest = Validation.validate(AuthValidation.RESET_PASSWORD, request);
        const { user, decoded } = await this.findByToken(token, 'reset-password');

        if (!decoded.jti || !user.resetTokenJti || user.resetTokenJti !== decoded.jti) {
            throw new AuthError('Reset token has already been used or is invalid');
        }

        if (user.password) {
            const isSame = await bcrypt.compare(requestPassword.password, user.password);
            if (isSame) throw new ResponseError(400, 'The new password cannot be the same as the old password');
        }

        user.password = await bcrypt.hash(requestPassword.password, 10);
        user.resetTokenJti = null;
        await user.save();

        // Cabut seluruh sesi aktif setelah password direset
        await Session.deleteMany({ user: user._id });
    }

    /**
     * Menerbitkan access token baru sekaligus merotasi refresh token (refresh token rotation).
     * Sesi lama dihapus secara atomik agar refresh token tidak bisa dipakai ulang.
     */
    static async session(token: string): Promise<AuthTokenResponse> {
        const validateToken: string = Validation.validate(AuthValidation.TOKEN, token);
        const verifyToken: TokenPayload = JWT.verifyRefresh(validateToken);

        const session = await Session.findOneAndDelete({ token: validateToken });
        if (!session) throw new AuthError('Session not found');
        if (session.expiresAt.getTime() < Date.now()) {
            throw new AuthError('Token expired');
        }

        const user = await UserModel.findById(verifyToken.id);
        if (!user || !user.isVerified) throw new AuthError('User not found');

        const newAccessToken = JWT.sign({ id: user._id.toString() });
        const newRefreshToken = JWT.signRefresh({ id: user._id.toString() });

        await new Session({
            user: user._id,
            token: newRefreshToken,
            expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS)
        }).save();

        return {
            token: newAccessToken,
            refreshToken: newRefreshToken
        };
    }

    /** Cabut refresh token (logout). */
    static async logout(token: string): Promise<void> {
        if (!token) return;
        const validateToken: string = Validation.validate(AuthValidation.TOKEN, token);
        await Session.deleteOne({ token: validateToken });
    }
}
