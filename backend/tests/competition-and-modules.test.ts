import {afterAll, beforeAll, beforeEach, describe, expect, it, vi} from "vitest";
import bcrypt from "bcrypt";
import {apiFetch, clearDatabase, startTestServer, stopTestServer, type TestContext} from "./test-helper";
import UserModel from "../src/modules/user/models/user.model";
import BookmarkModel from "../src/modules/bookmark/models/bookmark.model";
import CommentModel from "../src/modules/comment/models/comment.model";
import NotificationModel from "../src/modules/notification/models/notification.model";
import TeamPostModel from "../src/modules/teampost/models/teampost.model";
import {ReminderService} from "../src/modules/notification/services/reminder.service";
import {Nodemailer} from "../src/utils/nodemailer";
import {detectImageType} from "../src/modules/upload/controllers/upload.controller";

let ctx: TestContext;

beforeAll(async () => {
    ctx = await startTestServer();
});

afterAll(async () => {
    await stopTestServer(ctx);
});

beforeEach(async () => {
    await clearDatabase();
    vi.restoreAllMocks();
    vi.spyOn(Nodemailer, 'sendDeadlineReminder').mockResolvedValue();
});

async function createLoggedInUser(username: string, email: string, role: 'mahasiswa' | 'admin' | 'ukm' = 'mahasiswa') {
    const hash = await bcrypt.hash('Password123', 10);
    const user = await UserModel.create({
        firstName: 'Test',
        lastName: username,
        email,
        username,
        password: hash,
        gender: 'male',
        role,
        isVerified: true,
    });
    const login = await apiFetch(ctx.baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { username, password: 'Password123' },
    });
    expect(login.status).toBe(200);
    return { user, token: login.body.data.accessToken as string };
}

describe('Competitions, Moderation, Bookmarks, TeamPosts, Achievements, Reminders & Uploads', () => {
    it('rejects javascript: URLs (Stored XSS prevention) on competitions and achievements', async () => {
        const { token } = await createLoggedInUser('xssuser1', 'xss1@campus.ac.id');
        const future = new Date(Date.now() + 10 * 86400000).toISOString();

        const badComp = await apiFetch(ctx.baseUrl, '/api/competitions', {
            method: 'POST',
            token,
            body: {
                title: 'Lomba Uji XSS Link',
                description: 'Deskripsi panjang minimal dua puluh karakter untuk pengujian XSS.',
                category: 'teknologi',
                organizer: 'BEM Teknik',
                registrationDeadline: future,
                registrationLink: 'javascript:alert(1)',
            },
        });
        expect(badComp.status).toBe(400);

        const badAch = await apiFetch(ctx.baseUrl, '/api/achievements', {
            method: 'POST',
            token,
            body: {
                title: 'GEMASTIK Uji XSS',
                teamOrUser: 'Tim Penguji',
                rank: 'Juara 1',
                year: 2026,
                prodi: 'Informatika',
                proofUrl: 'javascript:alert(document.cookie)',
            },
        });
        expect(badAch.status).toBe(400);
    });

    it('handles regex special chars safely, scopes visibility, supports /mine & /:id, excludes author from new_in_category notification, and cascades on delete', async () => {
        const author = await createLoggedInUser('author1', 'author1@campus.ac.id', 'ukm');
        const watcher = await createLoggedInUser('watcher1', 'watcher1@campus.ac.id', 'mahasiswa');
        const admin = await createLoggedInUser('admin1', 'admin1@campus.ac.id', 'admin');
        const future = new Date(Date.now() + 15 * 86400000).toISOString();

        // Buat lomba #1 lalu approve agar author & watcher sama-sama bookmark kategori 'teknologi'
        const c1 = await apiFetch(ctx.baseUrl, '/api/competitions', {
            method: 'POST',
            token: author.token,
            body: {
                title: 'Hackathon Kampus Pertama',
                description: 'Deskripsi lengkap hackathon kampus pertama untuk mahasiswa.',
                category: 'teknologi',
                organizer: 'UKM IT',
                registrationDeadline: future,
                registrationLink: 'https://example.com/hack1',
            },
        });
        expect(c1.status).toBe(201);
        const comp1Id = c1.body.data.id;

        // Lomba pending tidak terlihat publik di GET /:id dan tidak bisa dibookmark
        expect((await apiFetch(ctx.baseUrl, `/api/competitions/${comp1Id}`)).status).toBe(404);
        expect((await apiFetch(ctx.baseUrl, `/api/bookmarks/${comp1Id}`, { method: 'POST', token: watcher.token })).status).toBe(404);
        // Namun pemilik bisa melihatnya di GET /:id dan GET /mine
        expect((await apiFetch(ctx.baseUrl, `/api/competitions/${comp1Id}`, { token: author.token })).status).toBe(200);
        const mineRes = await apiFetch(ctx.baseUrl, '/api/competitions/mine', { token: author.token });
        expect(mineRes.status).toBe(200);
        expect(mineRes.body.data.data).toHaveLength(1);

        // Approve lomba #1
        expect((await apiFetch(ctx.baseUrl, `/api/competitions/${comp1Id}/approve`, { method: 'PATCH', token: admin.token })).status).toBe(200);

        // Author & watcher sama-sama bookmark lomba #1
        expect((await apiFetch(ctx.baseUrl, `/api/bookmarks/${comp1Id}`, { method: 'POST', token: author.token })).status).toBe(200);
        expect((await apiFetch(ctx.baseUrl, `/api/bookmarks/${comp1Id}`, { method: 'POST', token: watcher.token })).status).toBe(200);

        // Pastikan GET /api/bookmarks menyertakan authorRole ('ukm')
        const savedRes = await apiFetch(ctx.baseUrl, '/api/bookmarks', { token: watcher.token });
        expect(savedRes.status).toBe(200);
        expect(savedRes.body.data[0].authorRole).toBe('ukm');

        // Pencarian < 3 karakter dengan metakarakter regex tidak crash 500
        const regexRes = await apiFetch(ctx.baseUrl, '/api/competitions?q=%5B');
        expect(regexRes.status).toBe(200);

        // Buat lomba #2 di kategori yang sama oleh author, lalu approve
        const c2 = await apiFetch(ctx.baseUrl, '/api/competitions', {
            method: 'POST',
            token: author.token,
            body: {
                title: 'Hackathon Kampus Kedua',
                description: 'Deskripsi lengkap hackathon kampus kedua untuk mahasiswa.',
                category: 'teknologi',
                organizer: 'UKM IT',
                registrationDeadline: future,
            },
        });
        const comp2Id = c2.body.data.id;
        await NotificationModel.deleteMany({});
        expect((await apiFetch(ctx.baseUrl, `/api/competitions/${comp2Id}/approve`, { method: 'PATCH', token: admin.token })).status).toBe(200);

        // Author mendapat submission_approved, BUKAN new_in_category; watcher mendapat new_in_category
        const authorNotifs = await NotificationModel.find({ user: author.user._id }).lean();
        const watcherNotifs = await NotificationModel.find({ user: watcher.user._id }).lean();
        expect(authorNotifs.map((n) => n.type)).toEqual(['submission_approved']);
        expect(watcherNotifs.map((n) => n.type)).toEqual(['new_in_category']);

        // Tambah komentar & teampost terkait lomba #1, lalu hapus lomba #1 -> verifikasi cascade cleanup
        expect((await apiFetch(ctx.baseUrl, '/api/comments', {
            method: 'POST',
            token: watcher.token,
            body: { competitionId: comp1Id, text: 'Apakah terbuka untuk semester 2?' },
        })).status).toBe(201);

        const tp = await apiFetch(ctx.baseUrl, '/api/teamposts', {
            method: 'POST',
            token: watcher.token,
            body: {
                competition: comp1Id,
                title: 'Cari Frontend Developer',
                description: 'Butuh rekan tim untuk menyelesaikan prototipe web.',
                rolesNeeded: '1 Frontend',
                contactInfo: '081234567890',
            },
        });
        expect(tp.status).toBe(201);

        expect((await apiFetch(ctx.baseUrl, `/api/competitions/${comp1Id}`, { method: 'DELETE', token: author.token })).status).toBe(200);
        expect(await BookmarkModel.countDocuments({ competition: comp1Id })).toBe(0);
        expect(await CommentModel.countDocuments({ competition: comp1Id })).toBe(0);
        const updatedTp = await TeamPostModel.findById(tp.body.data.id).lean();
        expect(updatedTp?.competition).toBeNull();
    });

    it('supports TeamPost voting toggle/switch, Achievement notifications & delete, ReminderService idempotency, and upload magic bytes validation', async () => {
        const user = await createLoggedInUser('member1', 'member1@campus.ac.id');
        const admin = await createLoggedInUser('admin2', 'admin2@campus.ac.id', 'admin');

        // TeamPost voting toggle & switch
        const tp = await apiFetch(ctx.baseUrl, '/api/teamposts', {
            method: 'POST',
            token: user.token,
            body: {
                title: 'Cari Desainer UI/UX',
                description: 'Kita butuh desainer Figma untuk persiapan lomba minggu depan.',
                rolesNeeded: 'UI/UX Designer',
                contactInfo: 'member1@campus.ac.id',
            },
        });
        const tpId = tp.body.data.id;
        const v1 = await apiFetch(ctx.baseUrl, `/api/teamposts/${tpId}/vote`, { method: 'POST', token: user.token, body: { value: 1 } });
        expect(v1.body.data).toEqual({ score: 1, myVote: 1 });
        const v2 = await apiFetch(ctx.baseUrl, `/api/teamposts/${tpId}/vote`, { method: 'POST', token: user.token, body: { value: -1 } });
        expect(v2.body.data).toEqual({ score: -1, myVote: -1 });
        const v3 = await apiFetch(ctx.baseUrl, `/api/teamposts/${tpId}/vote`, { method: 'POST', token: user.token, body: { value: -1 } });
        expect(v3.body.data).toEqual({ score: 0, myVote: null });

        // Achievement approve -> notifikasi + DELETE
        const ach = await apiFetch(ctx.baseUrl, '/api/achievements', {
            method: 'POST',
            token: user.token,
            body: {
                title: 'Juara Gemastik 2026',
                teamOrUser: 'Tim Mading',
                rank: 'Juara 1',
                year: 2026,
                prodi: 'Informatika',
                repoUrl: 'https://github.com/example/repo',
            },
        });
        expect(ach.status).toBe(201);
        const achId = ach.body.data.id;
        expect((await apiFetch(ctx.baseUrl, `/api/achievements/${achId}/approve`, { method: 'PATCH', token: admin.token })).status).toBe(200);
        const achNotifs = await NotificationModel.find({ user: user.user._id, type: 'submission_approved' }).lean();
        expect(achNotifs).toHaveLength(1);
        expect((await apiFetch(ctx.baseUrl, `/api/achievements/${achId}`, { method: 'DELETE', token: user.token })).status).toBe(200);

        // ReminderService H-3 idempotency
        const deadlineIn3Days = new Date();
        deadlineIn3Days.setHours(12, 0, 0, 0);
        deadlineIn3Days.setDate(deadlineIn3Days.getDate() + 3);

        const c3 = await apiFetch(ctx.baseUrl, '/api/competitions', {
            method: 'POST',
            token: user.token,
            body: {
                title: 'Lomba Reminder H-3',
                description: 'Deskripsi lengkap lomba untuk menguji reminder H-3 otomatis.',
                category: 'akademik',
                organizer: 'BEM Kampus',
                registrationDeadline: deadlineIn3Days.toISOString(),
            },
        });
        const comp3Id = c3.body.data.id;
        await apiFetch(ctx.baseUrl, `/api/competitions/${comp3Id}/approve`, { method: 'PATCH', token: admin.token });
        await apiFetch(ctx.baseUrl, `/api/bookmarks/${comp3Id}`, { method: 'POST', token: user.token });

        await ReminderService.run();
        await ReminderService.run(); // run kedua tidak boleh mengirim duplikat
        const reminders = await NotificationModel.find({ user: user.user._id, type: 'deadline_reminder' }).lean();
        expect(reminders).toHaveLength(1);

        // Upload magic bytes validation
        const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
        const validJpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
        const fakeHtml = Buffer.from('<html><script>alert(1)</script></html>');
        expect(detectImageType(validPng)).toEqual({ ext: '.png', mime: 'image/png' });
        expect(detectImageType(validJpg)).toEqual({ ext: '.jpg', mime: 'image/jpeg' });
        expect(detectImageType(fakeHtml)).toBeNull();
    });
});
