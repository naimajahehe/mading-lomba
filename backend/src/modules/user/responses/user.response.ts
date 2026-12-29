/**
 * Fungsi pembentuk response modul user.
 * Membedakan response privat (userResponse untuk pemilik/admin) dan response publik
 * (publicUserResponse untuk GET /api/users/:username tanpa membocorkan email/PII).
 */
import type {PublicUserResponse, UserResponse, UserTypes} from "../../../types/user.types";

/** Response data user privat (untuk /me dan manajemen admin): tanpa password hash & OTP. */
export const userResponse = (user: UserTypes): UserResponse => {
    return {
        id: user._id.toString(),
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        username: user.username,
        gender: user.gender,
        role: user.role,
        isVerified: user.isVerified,
        hasGoogleLinked: !!user.googleId,
        hasPassword: !!user.password
    };
};

/** Response profil publik (GET /api/users/:username) — tanpa email, gender, atau status verifikasi. */
export const publicUserResponse = (user: UserTypes): PublicUserResponse => {
    return {
        id: user._id.toString(),
        firstName: user.firstName,
        lastName: user.lastName,
        username: user.username,
        role: user.role
    };
};
