/**
 * UploadController — lapisan HTTP modul upload.
 * Memverifikasi magic bytes (signature biner asli) JPG/PNG sebelum mengunggah ke MinIO,
 * sehingga ekstensi & Content-Type tidak bergantung pada header atau nama file dari client.
 */
import type {NextFunction, Request, Response} from "express";
import {randomUUID} from "node:crypto";
import {success} from "../../../utils/api-response";
import {ResponseError} from "../../../errors/response-error";
import {uploadObject} from "../../../utils/minio";

/** Deteksi format gambar asli dari magic bytes buffer (hanya izinkan JPEG dan PNG). */
export function detectImageType(buffer: Buffer): { ext: '.jpg' | '.png'; mime: 'image/jpeg' | 'image/png' } | null {
    if (!buffer || buffer.length < 8) return null;
    // JPEG: FF D8 FF
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
        return { ext: '.jpg', mime: 'image/jpeg' };
    }
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
        buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
        buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
    ) {
        return { ext: '.png', mime: 'image/png' };
    }
    return null;
}

export class UploadController {
    /** POST /api/uploads/poster — unggah poster lomba ke MinIO, mengembalikan URL publiknya. */
    static async poster(req: Request, res: Response, _next: NextFunction): Promise<Response> {
        if (!req.file) {
            throw new ResponseError(400, 'File poster wajib diunggah');
        }
        const detected = detectImageType(req.file.buffer);
        if (!detected) {
            throw new ResponseError(400, 'Isi file tidak valid — hanya gambar JPG/PNG asli yang diizinkan');
        }
        const objectName = `posters/${randomUUID()}${detected.ext}`;
        const url = await uploadObject(objectName, req.file.buffer, detected.mime);
        return success(res, 201, 'Poster uploaded successfully', { url });
    }
}
