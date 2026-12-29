/**
 * Konfigurasi koneksi MongoDB.
 * Semua model meng-import mongoose dari file ini agar koneksi konsisten.
 * Query debug hanya aktif jika MONGOOSE_DEBUG=true (dengan redaksi field sensitif).
 */
import logger from "../src/applications/logging";
import mongoose from "mongoose";
import "dotenv/config";

const SENSITIVE_KEYS = new Set(['password', 'token', 'verificationCode', 'resetTokenJti']);

function redactSensitive(value: unknown): unknown {
    if (!value || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map(redactSensitive);
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        out[k] = SENSITIVE_KEYS.has(k) ? '[REDACTED]' : redactSensitive(v);
    }
    return out;
}

if (process.env.MONGOOSE_DEBUG === 'true') {
    mongoose.set("debug", (collectionName, method, query, doc) => {
        logger.debug({
            collection: collectionName,
            method,
            query: redactSensitive(query),
            doc: redactSensitive(doc),
        }, "Mongoose Query Executed");
    });
}

let connectPromise: Promise<typeof mongoose> | null = null;

/** Membuka koneksi MongoDB secara eksplisit (idempoten). Dipanggil di main.ts sebelum listen. */
export async function connectDB(uri?: string): Promise<typeof mongoose> {
    if (mongoose.connection.readyState === 1) return mongoose;
    if (connectPromise) return connectPromise;

    const targetUri = uri || process.env.MONGODB_URI;
    if (!targetUri) {
        throw new Error('MONGODB_URI is not configured');
    }

    connectPromise = mongoose.connect(targetUri)
        .then((conn) => {
            logger.info('MongoDB connected');
            return conn;
        })
        .catch((err) => {
            connectPromise = null;
            logger.error({ err }, 'MongoDB connection error');
            throw err;
        });

    return connectPromise;
}

export default mongoose;
