/**
 * Definisi aturan validasi tiap field (dipakai bersama oleh semua skema).
 * Diletakkan terpusat agar aturan konsisten di seluruh modul.
 */
import {z} from "zod";

/** Hanya mengizinkan URL dengan protokol http:// atau https:// (mencegah Stored XSS via javascript:/data:). */
export const httpUrl = (message: string) =>
    z.url(message).refine((val) => /^https?:\/\//i.test(val), {
        message: 'URL harus diawali http:// atau https://'
    });

export const fields = {
    email: z.email().trim().toLowerCase().min(3, 'minimal 3 karakter').max(100, 'maksimal 100 karakter'),
    token: z.string().min(1, 'Wajib mengisi token'),
    firstName: z.string().trim().min(3, 'minimal 3 karakter').max(100, 'maksimal 100 karakter'),
    lastName: z.string().trim().min(3, 'minimal 3 karakter').max(100, 'maksimal 100 karakter'),
    username: z.string().trim().min(5, 'minimal 5 karakter').max(100, 'maksimal 100 karakter'),
    password: z.string().min(8, 'minimal 8 karakter').max(100, 'maksimal 100 karakter'),
    confirmPassword: z.string().min(8, 'minimal 8 karakter').max(100, 'maksimal 100 karakter'),
    gender: z.enum(['male', 'female'], 'gender male atau female saja'),
    verificationCode: z.number().int().min(100000, "Verifikasi kode minimal 6 digit").max(999999, "Verifikasi kode maksimal 6 digit"),
    idToken: z.string().min(1, 'Wajib mengisi idToken')
};
