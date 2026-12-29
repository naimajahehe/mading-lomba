/**
 * Konfigurasi aplikasi Express.
 * Merakit header keamanan, CORS, middleware global, router modul, dan error handler.
 */
import express, {type NextFunction, type Request, type Response} from "express";
import cors from 'cors';
import fs from "node:fs";
import path from "node:path";
import swaggerUi from 'swagger-ui-express';
import mongoose from "../../mongoose/config";
import {errorMiddleware} from "../middlewares/error-middleware";
import authRouter from "../modules/auth/routers/auth.router";
import userRouter from "../modules/user/routers/user.router";
import competitionRouter from "../modules/competition/routers/competition.router";
import chatRouter from "../modules/chat/routers/chat.router";
import bookmarkRouter from "../modules/bookmark/routers/bookmark.router";
import uploadRouter from "../modules/upload/routers/upload.router";
import achievementRouter from "../modules/achievement/routers/achievement.router";
import teamPostRouter from "../modules/teampost/routers/teampost.router";
import commentRouter from "../modules/comment/routers/comment.router";
import notificationRouter from "../modules/notification/routers/notification.router";
import {success} from "../utils/api-response";

/** Cari swagger.json baik saat dijalankan via tsx (src/) maupun node hasil build (dist/src/). */
function loadSwaggerDocument(): Record<string, unknown> | null {
    const candidates = [
        path.resolve(__dirname, '../../swagger.json'),
        path.resolve(__dirname, '../../../swagger.json'),
        path.resolve(process.cwd(), 'swagger.json'),
    ];
    for (const candidate of candidates) {
        if (fs.existsSync(candidate)) {
            return JSON.parse(fs.readFileSync(candidate, 'utf8'));
        }
    }
    return null;
}

const DEFAULT_ORIGINS = [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:4173',
    'http://localhost:4000',
    'http://localhost:3000',
];

const allowedOrigins = (process.env.CORS_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
const effectiveOrigins = allowedOrigins.length > 0 ? allowedOrigins : DEFAULT_ORIGINS;

/** Header keamanan HTTP standar (pengganti ringan Helmet tanpa dependensi tambahan). */
function securityHeaders(_req: Request, res: Response, next: NextFunction) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-XSS-Protection', '0');
    res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
    if (process.env.NODE_ENV === 'production') {
        res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
}

const web = express();
web.disable('x-powered-by');
if (process.env.TRUST_PROXY === 'true' || process.env.TRUST_PROXY === '1') {
    web.set('trust proxy', 1);
}

web.use(securityHeaders);
web.use(cors({
    origin: (origin, callback) => {
        // Izinkan request tanpa header Origin (mis. curl, Postman, server-to-server, mobile)
        if (!origin || effectiveOrigins.includes('*') || effectiveOrigins.includes(origin)) {
            return callback(null, true);
        }
        return callback(null, false);
    },
    allowedHeaders: ['Content-Type', 'X-API-TOKEN', 'Authorization'],
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
}));

// Parsing body request dengan batas ukuran eksplisit
web.use(express.json({ limit: '1mb' }));
web.use(express.urlencoded({ extended: false, limit: '1mb' }));

// Healthcheck endpoint untuk monitoring/readiness probe
web.get('/api/health', (_req, res) => {
    const dbConnected = mongoose.connection.readyState === 1;
    return success(res, dbConnected ? 200 : 503, dbConnected ? 'OK' : 'Database unavailable', {
        status: dbConnected ? 'ok' : 'degraded',
        dbState: mongoose.connection.readyState
    });
});

// Expose API docs (Swagger UI) jika swagger.json ditemukan
const swaggerDocument = loadSwaggerDocument();
if (swaggerDocument) {
    web.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));
}

// Registrasi router per modul
web.use('/api/auth', authRouter);
web.use('/api/users', userRouter);
web.use('/api/competitions', competitionRouter);
web.use('/api/chat', chatRouter);
web.use('/api/bookmarks', bookmarkRouter);
web.use('/api/uploads', uploadRouter);
web.use('/api/achievements', achievementRouter);
web.use('/api/teamposts', teamPostRouter);
web.use('/api/comments', commentRouter);
web.use('/api/notifications', notificationRouter);

// Error handler harus dipasang paling akhir agar menangkap semua error dari route di atasnya
web.use(errorMiddleware);

export default web;
