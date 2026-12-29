/**
 * Klien MinIO untuk penyimpanan objek (poster lomba, dsb).
 * Konfigurasi dari .env — lihat ensureBucket() yang dipanggil sekali saat server start
 * (main.ts) untuk memastikan bucket ada dan bisa dibaca publik tanpa autentikasi.
 */
import {Client} from "minio";
import 'dotenv/config';
import logger from "../applications/logging";

const ENDPOINT = process.env.MINIO_ENDPOINT || 'localhost';
const PORT = Number(process.env.MINIO_PORT) || 9000;
const USE_SSL = process.env.MINIO_USE_SSL === 'true';
const ACCESS_KEY = process.env.MINIO_ACCESS_KEY || '';
const SECRET_KEY = process.env.MINIO_SECRET_KEY || '';
const BUCKET = process.env.MINIO_BUCKET || 'campushub';
const PUBLIC_URL = (process.env.MINIO_PUBLIC_URL || `http${USE_SSL ? 's' : ''}://${ENDPOINT}:${PORT}`).replace(/\/$/, '');

export const minioClient = new Client({
    endPoint: ENDPOINT,
    port: PORT,
    useSSL: USE_SSL,
    accessKey: ACCESS_KEY,
    secretKey: SECRET_KEY,
});

/** Kebijakan bucket: siapa saja boleh GetObject (baca), tapi tidak bisa listing/tulis. */
const publicReadPolicy = (bucket: string) => JSON.stringify({
    Version: '2012-10-17',
    Statement: [{
        Effect: 'Allow',
        Principal: {AWS: ['*']},
        Action: ['s3:GetObject'],
        Resource: [`arn:aws:s3:::${bucket}/*`]
    }]
});

/** Pastikan bucket ada + kebijakan publik-baca sudah terpasang. Dipanggil sekali saat server start. */
export async function ensureBucket(): Promise<void> {
    if (!process.env.MINIO_ENDPOINT || !process.env.MINIO_BUCKET) {
        logger.warn('MinIO belum dikonfigurasi di .env — skip ensureBucket()');
        return;
    }
    const exists = await minioClient.bucketExists(BUCKET);
    if (!exists) {
        await minioClient.makeBucket(BUCKET);
        logger.info(`MinIO bucket "${BUCKET}" dibuat`);
    }
    await minioClient.setBucketPolicy(BUCKET, publicReadPolicy(BUCKET));
    logger.info(`MinIO siap — bucket "${BUCKET}" @ ${PUBLIC_URL}`);
}

/** Unggah buffer ke MinIO, kembalikan URL publik lengkap ke objeknya. */
export async function uploadObject(objectName: string, buffer: Buffer, mimetype: string): Promise<string> {
    await minioClient.putObject(BUCKET, objectName, buffer, buffer.length, {'Content-Type': mimetype});
    return `${PUBLIC_URL}/${BUCKET}/${objectName}`;
}

/** Hapus objek dari MinIO berdasarkan URL publiknya (best-effort, tidak melempar error ke caller). */
export async function deleteObjectByUrl(url: string | null | undefined): Promise<void> {
    if (!url || !process.env.MINIO_ENDPOINT || !process.env.MINIO_BUCKET) return;
    const prefix = `${PUBLIC_URL}/${BUCKET}/`;
    if (!url.startsWith(prefix)) return;
    const objectName = url.slice(prefix.length);
    if (!objectName) return;
    try {
        await minioClient.removeObject(BUCKET, objectName);
    } catch (err) {
        logger.warn({ err, objectName }, 'Gagal menghapus objek poster dari MinIO');
    }
}
