/**
 * Tipe-tipe yang berkaitan dengan user.
 */
import type {Request} from "express";
import {Types} from "mongoose";

/** Role pengguna — menentukan hak akses (authorization). */
export type UserRole = "mahasiswa" | "dosen" | "ukm" | "eksternal" | "admin";

/** Bentuk dokumen User di database. */
export interface UserTypes {
    _id: Types.ObjectId;
    firstName: string;
    lastName: string;
    email: string;
    username: string;
    // Kosong (null) untuk akun yang dibuat lewat Google OAuth dan belum pernah set password
    password: string | null;
    gender: "male" | "female" | null;
    role: UserRole;
    isVerified: boolean;
    // Kode reset password 6 digit; null jika tidak sedang reset (sekali pakai)
    verificationCode: number | null;
    verificationCodeExpiresAt: Date | null;
    verificationCodeAttempts: number;
    // jti token reset password aktif (sekali pakai, dihapus setelah reset berhasil)
    resetTokenJti?: string | null;
    // id akun Google (sub claim); undefined/tidak diset untuk akun register manual
    googleId?: string | null;
}

/** Bentuk response data user yang aman dikirim ke client (tanpa password). */
export interface UserResponse {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    username: string;
    gender: "male" | "female" | null;
    role: UserRole;
    isVerified: boolean;
    // true jika akun terhubung ke Google
    hasGoogleLinked: boolean;
    // true jika akun sudah memiliki password lokal — dipakai frontend untuk form ubah password
    hasPassword: boolean;
}

/** Bentuk response profil publik (GET /api/users/:username) — tanpa PII seperti email/gender. */
export interface PublicUserResponse {
    id: string;
    firstName: string;
    lastName: string;
    username: string;
    role: UserRole;
}

/** Body update profil — semua field opsional, minimal satu harus diisi. */
export interface UserUpdateRequest {
    firstName?: string;
    lastName?: string;
    username?: string;
    gender?: "male" | "female";
}

/** Body ganti password — wajib menyertakan password lama. */
export interface UserUpdatePasswordRequest {
    oldPassword: string;
    newPassword: string;
    confirmPassword: string;
}

/** Request Express yang sudah membawa data user lengkap (diisi oleh auth-middleware). */
export interface UserRequest extends Request {
    user?: UserTypes;
}
