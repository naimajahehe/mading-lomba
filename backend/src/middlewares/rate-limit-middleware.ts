/**
 * Rate limiter untuk endpoint yang rawan disalahgunakan:
 * - Chat AI (kuota Ollama kampus terbatas)
 * - Feed publik lomba (mencegah scraping/DoS ringan)
 * - Endpoint autentikasi & sensitif (mencegah brute-force login & OTP)
 * - Upload poster (mencegah spam penyimpanan MinIO)
 */
import rateLimit from "express-rate-limit";
import {fail} from "../utils/api-response";

const shouldSkipRateLimit = () => process.env.DISABLE_RATE_LIMIT === 'true';

/** POST /api/chat — dibatasi ketat karena tiap request memanggil LLM kampus. */
export const chatRateLimit = rateLimit({
    windowMs: 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    skip: shouldSkipRateLimit,
    handler: (_req, res) => fail(res, 429, 'Too many requests', 'Terlalu banyak permintaan chat, coba lagi sebentar lagi.')
});

/** GET /api/competitions (dan endpoint publik read-only lain) — lebih longgar. */
export const publicReadRateLimit = rateLimit({
    windowMs: 60 * 1000,
    limit: 120,
    standardHeaders: true,
    legacyHeaders: false,
    skip: shouldSkipRateLimit,
    handler: (_req, res) => fail(res, 429, 'Too many requests', 'Terlalu banyak permintaan, coba lagi sebentar lagi.')
});

/** Endpoint auth umum (login, register, google, refresh, logout). */
export const authRateLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: true,
    legacyHeaders: false,
    skip: shouldSkipRateLimit,
    handler: (_req, res) => fail(res, 429, 'Too many requests', 'Terlalu banyak percobaan autentikasi, coba lagi beberapa menit lagi.')
});

/** Endpoint auth sensitif (forgot-password, verify-code, reset-password, resend-verify-email). */
export const sensitiveAuthRateLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    skip: shouldSkipRateLimit,
    handler: (_req, res) => fail(res, 429, 'Too many requests', 'Terlalu banyak percobaan verifikasi/reset, coba lagi dalam 15 menit.')
});

/** POST /api/uploads/poster — mencegah penyalahgunaan kuota penyimpanan MinIO. */
export const uploadRateLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: true,
    legacyHeaders: false,
    skip: shouldSkipRateLimit,
    handler: (_req, res) => fail(res, 429, 'Too many requests', 'Terlalu banyak unggahan file, coba lagi sebentar lagi.')
});
