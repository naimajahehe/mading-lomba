/**
 * Model User — dokumen utama pengguna.
 * Password selalu disimpan sebagai hash bcrypt (di-hash di AuthService).
 */
import mongoose from "../../../../mongoose/config";
import type {UserTypes} from "../../../types/user.types";

const userSchema = new mongoose.Schema<UserTypes>({
    firstName: {
        type: String,
        required: true,
        trim: true
    },
    lastName: {
        type: String,
        required: true,
        trim: true
    },
    email: {
        type: String,
        required: true,
        lowercase: true,
        trim: true
    },
    username: {
        type: String,
        required: true,
        trim: true
    },
    // Opsional: kosong untuk akun yang dibuat lewat Google OAuth dan belum pernah set password
    password: {
        type: String,
        required: false,
        default: null
    },
    // Opsional: Google tidak mengirim data gender, diisi belakangan lewat update profil
    gender: {
        type: String,
        enum: ["male", "female"],
        required: false,
        default: null
    },
    // Role tidak pernah diterima dari input register/update profil;
    // hanya bisa diubah lewat jalur khusus (admin). Default: mahasiswa.
    role: {
        type: String,
        enum: ["mahasiswa", "dosen", "ukm", "eksternal", "admin"],
        default: "mahasiswa"
    },
    // false sampai user mengklik link verifikasi email; login ditolak selama false
    isVerified: {
        type: Boolean,
        default: false
    },
    // Kode reset password 6 digit; null jika tidak sedang reset (sekali pakai, TTL 10 menit, maks 5 salah)
    verificationCode: {
        type: Number,
        default: null
    },
    verificationCodeExpiresAt: {
        type: Date,
        default: null
    },
    verificationCodeAttempts: {
        type: Number,
        default: 0
    },
    // jti token reset password aktif agar benar-benar sekali pakai
    resetTokenJti: {
        type: String,
        default: null
    },
    // id akun Google (sub claim) — tanpa default: null agar partial unique index bekerja mulus
    googleId: {
        type: String,
        required: false
    },
}, {
    timestamps: true
});

// Email dan username harus unik di level database
userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ username: 1 }, { unique: true });
// partialFilterExpression hanya mengindeks dokumen saat googleId benar-benar berupa string
// (mengatasi bug MongoDB di mana sparse index tetap mengindeks nilai `null` eksplisit)
userSchema.index(
    { googleId: 1 },
    { unique: true, partialFilterExpression: { googleId: { $type: 'string' } } }
);

const UserModel = mongoose.model("User", userSchema);

export default UserModel;
