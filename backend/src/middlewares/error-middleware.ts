/**
 * Error handler terpusat (middleware error Express).
 * Semua error yang dilempar controller/service via next(e) berakhir di sini,
 * lalu dipetakan ke response JSON ApiResponse sesuai jenis errornya.
 */
import type {NextFunction, Request, Response} from "express";
import type {ApiResponse} from "../types/common.types";
import {ZodError} from "zod";
import {ResponseError} from "../errors/response-error";
import {MongooseError} from "mongoose";
import {JsonWebTokenError, TokenExpiredError} from "jsonwebtoken";
import {AuthError} from "../errors/auth-error";
import {fail} from "../utils/api-response";
import logger from "../applications/logging";

const isProd = () => process.env.NODE_ENV === 'production';

export const errorMiddleware = (error: Error, _req: Request, res: Response<ApiResponse<null>>, _next: NextFunction): Response => {
    // Validasi zod gagal → 400 dengan daftar pesan per field
    if (error instanceof ZodError) {
        return fail(res, 400, 'Validation Error', error.issues.map(e => `${e.path.join('.')}: ${e.message}`));
    }

    // Error bisnis → status sesuai yang ditentukan saat dilempar
    if (error instanceof ResponseError) {
        return fail(res, error.status, 'Request Error', error.message);
    }

    // Duplicate key error MongoDB (E11000) bukan subclass MongooseError — tangani rapi sebagai 409
    if ((error as any)?.code === 11000) {
        const keyPattern = (error as any)?.keyPattern as Record<string, unknown> | undefined;
        const fields = keyPattern ? Object.keys(keyPattern).join(', ') : 'data';
        return fail(res, 409, 'Conflict', `Duplicate value for ${fields}`);
    }

    // Error dari Mongoose (validasi skema, cast error, dsb.)
    if (error instanceof MongooseError) {
        logger.warn({ err: error }, 'Mongoose error');
        return fail(res, 400, 'Validation Error', isProd() ? 'Invalid database input' : error.message);
    }

    // Error autentikasi (token hilang, sesi tidak ada, dsb.)
    if (error instanceof AuthError) {
        return fail(res, 401, error.message, error.errorMessage);
    }

    // Dicek SEBELUM JsonWebTokenError karena TokenExpiredError adalah subclass-nya
    if (error instanceof TokenExpiredError) {
        return fail(res, 401, 'Unauthorized', 'Token Expired');
    }

    // JWT rusak / signature tidak cocok
    if (error instanceof JsonWebTokenError) {
        return fail(res, 401, 'Unauthorized', 'Invalid Token');
    }

    // Fallback: error tak terduga → 500 (jangan bocorkan detail internal di production)
    logger.error({ err: error }, 'Unhandled server error');
    return fail(res, 500, 'Internal Server Error', isProd() ? 'Something went wrong' : error.message);
};
