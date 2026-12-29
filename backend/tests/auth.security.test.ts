import {afterAll, beforeAll, beforeEach, describe, expect, it, vi} from "vitest";
import {apiFetch, clearDatabase, startTestServer, stopTestServer, type TestContext} from "./test-helper";
import {Nodemailer} from "../src/utils/nodemailer";
import {GoogleAuth} from "../src/utils/google-auth";
import UserModel from "../src/modules/user/models/user.model";
import Session from "../src/modules/auth/models/session.model";

let ctx: TestContext;
let capturedVerifyToken = '';
let capturedOtpCode = 0;

beforeAll(async () => {
    ctx = await startTestServer();
});

afterAll(async () => {
    await stopTestServer(ctx);
});

beforeEach(async () => {
    await clearDatabase();
    capturedVerifyToken = '';
    capturedOtpCode = 0;

    vi.restoreAllMocks();
    vi.spyOn(Nodemailer, 'sendVerifyEmail').mockImplementation(async (token: string) => {
        capturedVerifyToken = token;
        return ['ok'];
    });
    vi.spyOn(Nodemailer, 'sendVerificationCode').mockImplementation(async () => {
        capturedOtpCode = 654321;
        return capturedOtpCode;
    });
});

async function registerAndVerify(username: string, email: string, password = 'Password123') {
    const reg = await apiFetch(ctx.baseUrl, '/api/auth/register', {
        method: 'POST',
        body: {
            firstName: 'Budi',
            lastName: 'Santoso',
            email,
            username,
            password,
            confirmPassword: password,
            gender: 'male',
        },
    });
    expect(reg.status).toBe(201);
    const verifyToken = capturedVerifyToken;
    expect(verifyToken).toBeTruthy();

    const ver = await apiFetch(ctx.baseUrl, `/api/auth/verify-email?token=${encodeURIComponent(verifyToken)}`);
    expect(ver.status).toBe(200);
    return { userId: reg.body.data.id as string, verifyToken };
}

describe('Auth & User Security Fixes (P0)', () => {
    it('allows multiple manual registrations without E11000 duplicate googleId: null', async () => {
        const u1 = await registerAndVerify('manualuser1', 'Manual1@Campus.ac.id');
        const u2 = await registerAndVerify('manualuser2', 'Manual2@Campus.ac.id');
        expect(u1.userId).not.toBe(u2.userId);

        // Email tersimpan lowercase
        const saved = await UserModel.findById(u1.userId);
        expect(saved?.email).toBe('manual1@campus.ac.id');
    });

    it('rejects verify-email token when used as X-API-TOKEN (JWT purpose isolation)', async () => {
        await apiFetch(ctx.baseUrl, '/api/auth/register', {
            method: 'POST',
            body: {
                firstName: 'Unver',
                lastName: 'User',
                email: 'unver@campus.ac.id',
                username: 'unveruser1',
                password: 'Password123',
                confirmPassword: 'Password123',
                gender: 'male',
            },
        });
        expect(capturedVerifyToken).toBeTruthy();

        const meRes = await apiFetch(ctx.baseUrl, '/api/users/me', { token: capturedVerifyToken });
        expect(meRes.status).toBe(401);
    });

    it('hides email and PII on public GET /api/users/:username', async () => {
        await registerAndVerify('publicuser1', 'secret.email@campus.ac.id');
        const res = await apiFetch(ctx.baseUrl, '/api/users/publicuser1');
        expect(res.status).toBe(200);
        expect(res.body.data.username).toBe('publicuser1');
        expect(res.body.data.email).toBeUndefined();
        expect(res.body.data.gender).toBeUndefined();
        expect(res.body.data.password).toBeUndefined();
    });

    it('never leaks OTP in POST /api/auth/forgot-password and enforces OTP attempts, reset purpose, single-use jti, and session revocation', async () => {
        const { userId } = await registerAndVerify('victimuser', 'victim@campus.ac.id');

        const loginRes = await apiFetch(ctx.baseUrl, '/api/auth/login', {
            method: 'POST',
            body: { username: 'victimuser', password: 'Password123' },
        });
        expect(loginRes.status).toBe(200);
        const { accessToken, refreshToken } = loginRes.body.data;

        // 1. forgot-password MUST return data: null (tidak pernah bocorkan OTP)
        const forgotRes = await apiFetch(ctx.baseUrl, '/api/auth/forgot-password', {
            method: 'POST',
            body: { email: 'victim@campus.ac.id' },
        });
        expect(forgotRes.status).toBe(200);
        expect(forgotRes.body.data).toBeNull();
        expect(capturedOtpCode).toBe(654321);

        // Email tidak terdaftar juga mengembalikan 200 (anti-enumerasi)
        const unknownForgot = await apiFetch(ctx.baseUrl, '/api/auth/forgot-password', {
            method: 'POST',
            body: { email: 'nobody@campus.ac.id' },
        });
        expect(unknownForgot.status).toBe(200);

        // 2. Access token TIDAK BOLEH dipakai untuk reset-password
        const misuseAccess = await apiFetch(ctx.baseUrl, `/api/auth/reset-password?token=${encodeURIComponent(accessToken)}`, {
            method: 'POST',
            body: { password: 'NewPassword99', confirmPassword: 'NewPassword99' },
        });
        expect(misuseAccess.status).toBe(401);

        // 3. Verifikasi OTP -> token reset TIDAK BOLEH dipakai sebagai access token
        const verifyOtpRes = await apiFetch(ctx.baseUrl, '/api/auth/verify-code?email=victim@campus.ac.id', {
            method: 'POST',
            body: { verificationCode: capturedOtpCode },
        });
        expect(verifyOtpRes.status).toBe(200);
        const resetToken = verifyOtpRes.body.data.token;

        const misuseReset = await apiFetch(ctx.baseUrl, '/api/users/me', { token: resetToken });
        expect(misuseReset.status).toBe(401);

        // 4. Reset password berhasil, mencabut sesi aktif, dan token reset hanya sekali pakai
        const resetRes = await apiFetch(ctx.baseUrl, `/api/auth/reset-password?token=${encodeURIComponent(resetToken)}`, {
            method: 'POST',
            body: { password: 'NewPassword99', confirmPassword: 'NewPassword99' },
        });
        expect(resetRes.status).toBe(200);

        const remainingSessions = await Session.countDocuments({ user: userId });
        expect(remainingSessions).toBe(0);

        const replayReset = await apiFetch(ctx.baseUrl, `/api/auth/reset-password?token=${encodeURIComponent(resetToken)}`, {
            method: 'POST',
            body: { password: 'AnotherPass88', confirmPassword: 'AnotherPass88' },
        });
        expect(replayReset.status).toBe(401);

        // Refresh token lama sudah dicabut
        const oldRefresh = await apiFetch(ctx.baseUrl, '/api/auth/refresh-token', {
            method: 'POST',
            body: { refreshToken },
        });
        expect(oldRefresh.status).toBe(401);
    });

    it('locks out OTP after 5 failed attempts', async () => {
        await registerAndVerify('otpuser1', 'otp1@campus.ac.id');
        await apiFetch(ctx.baseUrl, '/api/auth/forgot-password', {
            method: 'POST',
            body: { email: 'otp1@campus.ac.id' },
        });

        for (let i = 0; i < 4; i++) {
            const wrong = await apiFetch(ctx.baseUrl, '/api/auth/verify-code?email=otp1@campus.ac.id', {
                method: 'POST',
                body: { verificationCode: 111111 },
            });
            expect(wrong.status).toBe(400);
        }
        const fifth = await apiFetch(ctx.baseUrl, '/api/auth/verify-code?email=otp1@campus.ac.id', {
            method: 'POST',
            body: { verificationCode: 111111 },
        });
        expect(fifth.status).toBe(429);

        // Kode yang tadinya benar kini sudah dihapus
        const afterLock = await apiFetch(ctx.baseUrl, '/api/auth/verify-code?email=otp1@campus.ac.id', {
            method: 'POST',
            body: { verificationCode: capturedOtpCode },
        });
        expect(afterLock.status).toBe(400);
    });

    it('rotates refresh token on POST /api/auth/refresh-token', async () => {
        await registerAndVerify('rotuser1', 'rot1@campus.ac.id');
        const loginRes = await apiFetch(ctx.baseUrl, '/api/auth/login', {
            method: 'POST',
            body: { username: 'rotuser1', password: 'Password123' },
        });
        const firstRefresh = loginRes.body.data.refreshToken;

        const ref1 = await apiFetch(ctx.baseUrl, '/api/auth/refresh-token', {
            method: 'POST',
            body: { refreshToken: firstRefresh },
        });
        expect(ref1.status).toBe(200);
        expect(ref1.body.data.token).toBeTruthy();
        expect(ref1.body.data.refreshToken).toBeTruthy();
        expect(ref1.body.data.refreshToken).not.toBe(firstRefresh);

        // Reuse token lama harus ditolak 401
        const reuseOld = await apiFetch(ctx.baseUrl, '/api/auth/refresh-token', {
            method: 'POST',
            body: { refreshToken: firstRefresh },
        });
        expect(reuseOld.status).toBe(401);

        // Token baru bisa dipakai lagi
        const ref2 = await apiFetch(ctx.baseUrl, '/api/auth/refresh-token', {
            method: 'POST',
            body: { refreshToken: ref1.body.data.refreshToken },
        });
        expect(ref2.status).toBe(200);
    });

    it('prevents Google OAuth pre-account hijacking by clearing unverified local password', async () => {
        // Penyerang mendaftarkan email korban tanpa memverifikasi email
        await apiFetch(ctx.baseUrl, '/api/auth/register', {
            method: 'POST',
            body: {
                firstName: 'Attacker',
                lastName: 'Claim',
                email: 'target@gmail.com',
                username: 'prehijack1',
                password: 'AttackerPassword123',
                confirmPassword: 'AttackerPassword123',
                gender: 'male',
            },
        });

        vi.spyOn(GoogleAuth, 'verifyIdToken').mockResolvedValue({
            googleId: 'google-sub-999',
            email: 'target@gmail.com',
            firstName: 'Real',
            lastName: 'Owner',
        });

        // Korban login dengan Google
        const gRes = await apiFetch(ctx.baseUrl, '/api/auth/google', {
            method: 'POST',
            body: { idToken: 'fake-google-id-token' },
        });
        expect(gRes.status).toBe(200);

        // Password buatan penyerang harus sudah dihapus sehingga tidak bisa login
        const attackerLogin = await apiFetch(ctx.baseUrl, '/api/auth/login', {
            method: 'POST',
            body: { username: 'prehijack1', password: 'AttackerPassword123' },
        });
        expect(attackerLogin.status).toBe(400);
    });

    it('blocks admin from demoting themselves', async () => {
        const { userId } = await registerAndVerify('adminself1', 'adminself@campus.ac.id');
        await UserModel.updateOne({ _id: userId }, { $set: { role: 'admin' } });

        const loginRes = await apiFetch(ctx.baseUrl, '/api/auth/login', {
            method: 'POST',
            body: { username: 'adminself1', password: 'Password123' },
        });
        const adminToken = loginRes.body.data.accessToken;

        const demoteRes = await apiFetch(ctx.baseUrl, `/api/users/${userId}/role`, {
            method: 'PATCH',
            token: adminToken,
            body: { role: 'mahasiswa' },
        });
        expect(demoteRes.status).toBe(400);
    });
});
