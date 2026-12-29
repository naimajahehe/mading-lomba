/**
 * Utility pengiriman email via SMTP (konfigurasi dari .env).
 * Dipakai untuk verifikasi email, kode reset password, dan reminder deadline lomba.
 */
import nodemailer from 'nodemailer';
import 'dotenv/config';
import {randomInt} from 'node:crypto';
import {ResponseError} from "../errors/response-error";

const USER = process.env.SMTP_USER as string;
const HOST = process.env.SMTP_HOST as string;
const PASSWORD = process.env.SMTP_PASSWORD as string;
const PORT = Number(process.env.SMTP_PORT) || 587;
const APP_URL = (process.env.APP_URL || 'http://localhost:4000').replace(/\/$/, '');

/** Escape karakter HTML untuk mencegah HTML injection pada body email. */
function escapeHtml(text: string): string {
    return String(text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export class Nodemailer {
    // Transport SMTP dibuat sekali dan dipakai ulang untuk semua email
    private static transport = nodemailer.createTransport({
        host: HOST,
        port: PORT,
        secure: PORT === 465,
        auth: {
            user: USER,
            pass: PASSWORD
        }
    });

    /** Mengirim link verifikasi email berisi token JWT khusus verifikasi email. */
    static async sendVerifyEmail(token: string, email: string) {
        const verifyUrl = `${APP_URL}/api/auth/verify-email?token=${encodeURIComponent(token)}`;
        const info = await this.transport.sendMail({
            from: `"CampusHub Support" <${USER}>`,
            to: email,
            subject: 'Verifikasi Email — CampusHub',
            text: `Verifikasi email akun CampusHub kamu melalui tautan berikut: ${verifyUrl}`,
            html: `<p>Klik tautan berikut untuk memverifikasi email akun CampusHub kamu:</p><p><a href="${escapeHtml(verifyUrl)}">Verifikasi Email</a></p>`
        });
        return info.accepted;
    }

    /** Menghasilkan kode OTP 6 digit secara kriptografis (100000–999999) dan mengirimkannya ke email. */
    static async sendVerificationCode(email: string): Promise<number> {
        const code = randomInt(100000, 1000000);
        const info = await this.transport.sendMail({
            from: `"CampusHub Support" <${USER}>`,
            to: email,
            subject: 'Kode Reset Password — CampusHub',
            text: `Kode verifikasi reset password kamu adalah: ${code} (berlaku 10 menit).`,
            html: `<p>Kode verifikasi reset password kamu adalah:</p><h1>${code}</h1><p>Kode ini berlaku selama 10 menit dan jangan dibagikan ke siapa pun.</p>`
        });
        if (!info.accepted || info.accepted.length === 0) {
            throw new ResponseError(400, 'Failed to send verification code');
        }

        return code;
    }

    /** Mengirim email reminder deadline lomba tersimpan (dipanggil dari ReminderService). */
    static async sendDeadlineReminder(email: string, competitionTitle: string, daysLeft: number, deadlineLabel: string) {
        const dayLabel = daysLeft === 1 ? 'besok' : `${daysLeft} hari lagi`;
        const safeTitle = escapeHtml(competitionTitle);
        const safeDeadline = escapeHtml(deadlineLabel);
        await this.transport.sendMail({
            from: `"CampusHub" <${USER}>`,
            to: email,
            subject: `Pengingat: pendaftaran "${competitionTitle}" ditutup ${dayLabel}`,
            text: `Pendaftaran lomba "${competitionTitle}" yang kamu simpan ditutup ${dayLabel} (${deadlineLabel}). Jangan sampai terlewat!`,
            html: `<p>Pendaftaran lomba <strong>${safeTitle}</strong> yang kamu simpan ditutup <strong>${escapeHtml(dayLabel)}</strong> (${safeDeadline}). Jangan sampai terlewat!</p>`
        });
    }
}
