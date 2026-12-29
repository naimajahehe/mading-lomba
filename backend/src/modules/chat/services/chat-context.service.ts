/**
 * ChatContextService — menyusun konteks aplikasi (lomba, prestasi, cari tim, data pribadi user)
 * untuk disisipkan ke prompt chatbot berdasarkan kata kunci pesan user.
 * - Memetakan sinonim kategori (desain → seni, pendidikan/sains/debat → akademik, sosial → lainnya)
 *   ke enum kategori asli DB agar fallback tidak tertekan oleh hasil kosong.
 * - Menyaring upcomingCompetitions agar hanya menampilkan lomba aktif (belum kedaluwarsa).
 * - Menyembunyikan contactInfo pengumuman Cari Tim bagi tamu anonim demi privasi mahasiswa.
 * - Menjalankan query independen secara paralel (Promise.all).
 */
import {Types} from "mongoose";
import CompetitionModel from "../../competition/models/competition.model";
import TeamPostModel from "../../teampost/models/teampost.model";
import AchievementModel from "../../achievement/models/achievement.model";
import BookmarkModel from "../../bookmark/models/bookmark.model";
import NotificationModel from "../../notification/models/notification.model";

const MAX_ITEMS = 8;

const CATEGORY_SYNONYMS: Record<string, string> = {
    teknologi: 'teknologi',
    hackathon: 'teknologi',
    coding: 'teknologi',
    pemrograman: 'teknologi',
    bisnis: 'bisnis',
    startup: 'bisnis',
    kewirausahaan: 'bisnis',
    seni: 'seni',
    desain: 'seni',
    fotografi: 'seni',
    musik: 'seni',
    olahraga: 'olahraga',
    esport: 'olahraga',
    akademik: 'akademik',
    pendidikan: 'akademik',
    sains: 'akademik',
    debat: 'akademik',
    esai: 'akademik',
    lkti: 'akademik',
    sosial: 'lainnya',
    lainnya: 'lainnya'
};

const CATEGORY_KEYWORD_LIST = Object.keys(CATEGORY_SYNONYMS);

const trim = (text: string | null | undefined, len = 160): string => {
    if (!text) return "";
    const clean = String(text).replace(/\s+/g, " ").trim();
    return clean.length > len ? clean.slice(0, len) + "…" : clean;
};

const fmtDate = (d: Date | null | undefined): string => d ? new Date(d).toLocaleDateString("id-ID") : "-";

export class ChatContextService {
    /** Susun blok CONTEXT lengkap secara paralel untuk disisipkan ke prompt. */
    static async build(prompt: string, userId?: string): Promise<string> {
        const lower = prompt.toLowerCase();
        const isAuthenticated = Boolean(userId && Types.ObjectId.isValid(userId));

        const matchedKeyword = CATEGORY_KEYWORD_LIST.find((k) => lower.includes(k));
        const mappedCategory = matchedKeyword ? CATEGORY_SYNONYMS[matchedKeyword] : null;

        const tasks: Array<{ isSpecific: boolean; promise: Promise<string> }> = [
            { isSpecific: false, promise: this.appStats() }
        ];

        if (mappedCategory) {
            tasks.push({ isSpecific: true, promise: this.competitionsByCategory(mappedCategory) });
        }
        if (/deadline|segera tutup|mau tutup|minggu ini|mendesak|buru-buru/.test(lower)) {
            tasks.push({ isSpecific: true, promise: this.closingSoon() });
        }
        if (/cari tim|rekan tim|partner|anggota tim|gabung tim|butuh tim/.test(lower)) {
            tasks.push({ isSpecific: true, promise: this.openTeamPosts(isAuthenticated) });
        }
        if (/prestasi|wall of fame|juara|menang|penghargaan/.test(lower)) {
            tasks.push({ isSpecific: true, promise: this.recentAchievements() });
        }
        tasks.push({ isSpecific: true, promise: this.searchCompetitions(prompt) });

        if (isAuthenticated && userId) {
            if (/kiriman saya|punya saya|submission saya|lomba saya|status lomba/.test(lower)) {
                tasks.push({ isSpecific: true, promise: this.myCompetitions(userId) });
            }
            if (/tersimpan|bookmark|favorit/.test(lower)) {
                tasks.push({ isSpecific: true, promise: this.myBookmarks(userId) });
            }
            if (/notifikasi/.test(lower)) {
                tasks.push({ isSpecific: true, promise: this.myNotifications(userId) });
            }
        }

        const results = await Promise.all(tasks.map((t) => t.promise));
        const sections: string[] = [];
        let hasSpecificContent = false;

        results.forEach((text, idx) => {
            if (text) {
                sections.push(text);
                if (tasks[idx].isSpecific) hasSpecificContent = true;
            }
        });

        // Fallback jika tidak ada section spesifik yang menghasilkan data
        if (!hasSpecificContent) {
            const upcoming = await this.upcomingCompetitions();
            if (upcoming) sections.push(upcoming);
        }

        return sections.filter(Boolean).join("\n\n");
    }

    /** Statistik ringkas seluruh aplikasi — selalu disertakan agar bot punya gambaran umum. */
    private static async appStats(): Promise<string> {
        const [byCategory, achievementCount, teamPostCount, competitionTotal] = await Promise.all([
            CompetitionModel.aggregate([
                { $match: { status: "approved" } },
                { $group: { _id: "$category", count: { $sum: 1 } } }
            ]),
            AchievementModel.countDocuments({ status: "approved" }),
            TeamPostModel.countDocuments(),
            CompetitionModel.countDocuments({ status: "approved" })
        ]);
        const catTxt = byCategory.map((c: any) => `${c._id}: ${c.count}`).join(", ");
        return `STATISTIK APLIKASI:\n- Total lomba tayang: ${competitionTotal}${catTxt ? ` (${catTxt})` : ''}\n- Total prestasi di Wall of Fame: ${achievementCount}\n- Total pengumuman cari tim: ${teamPostCount}`;
    }

    private static async competitionsByCategory(category: string): Promise<string> {
        const items = await CompetitionModel.find({
            status: "approved",
            category,
            registrationDeadline: { $gte: new Date() }
        } as any)
            .sort({ registrationDeadline: 1 })
            .limit(MAX_ITEMS)
            .select("title registrationDeadline organizer description")
            .lean();
        if (items.length === 0) return "";
        const list = items.map((c: any, i: number) =>
            `${i + 1}) ${c.title} — deadline ${fmtDate(c.registrationDeadline)}, oleh ${c.organizer}. ${trim(c.description)}`
        ).join("\n");
        return `LOMBA AKTIF KATEGORI "${category.toUpperCase()}":\n${list}`;
    }

    private static async closingSoon(): Promise<string> {
        const now = new Date();
        const until = new Date();
        until.setDate(now.getDate() + 7);
        const items = await CompetitionModel.find({
            status: "approved",
            registrationDeadline: { $gte: now, $lte: until }
        })
            .sort({ registrationDeadline: 1 })
            .limit(MAX_ITEMS)
            .select("title registrationDeadline organizer category")
            .lean();
        if (items.length === 0) return "LOMBA YANG SEGERA TUTUP (7 HARI KE DEPAN): tidak ada.";
        const list = items.map((c: any, i: number) =>
            `${i + 1}) ${c.title} (${c.category}) — deadline ${fmtDate(c.registrationDeadline)}, oleh ${c.organizer}`
        ).join("\n");
        return `LOMBA YANG SEGERA TUTUP (7 HARI KE DEPAN):\n${list}`;
    }

    private static async openTeamPosts(includeContact: boolean): Promise<string> {
        const items = await TeamPostModel.find()
            .sort({ createdAt: -1 })
            .limit(MAX_ITEMS)
            .populate("author", "username")
            .select("title rolesNeeded contactInfo author createdAt")
            .lean();
        if (items.length === 0) return "PENGUMUMAN CARI TIM: belum ada.";
        const list = items.map((p: any, i: number) => {
            const contactPart = includeContact
                ? `kontak: ${p.contactInfo}`
                : 'kontak: (masuk akun untuk melihat kontak di halaman Cari Tim)';
            return `${i + 1}) "${p.title}" — butuh: ${p.rolesNeeded}, ${contactPart}, oleh ${p.author?.username ?? "?"}`;
        }).join("\n");
        return `PENGUMUMAN CARI TIM TERBARU:\n${list}`;
    }

    private static async recentAchievements(): Promise<string> {
        const items = await AchievementModel.find({ status: "approved" })
            .sort({ createdAt: -1 })
            .limit(MAX_ITEMS)
            .select("title teamOrUser rank year prodi")
            .lean();
        if (items.length === 0) return "WALL OF FAME: belum ada prestasi yang dipajang.";
        const list = items.map((a: any, i: number) =>
            `${i + 1}) ${a.rank} — "${a.title}" oleh ${a.teamOrUser} (${a.prodi}, ${a.year})`
        ).join("\n");
        return `PRESTASI TERBARU (WALL OF FAME):\n${list}`;
    }

    /** Cari lomba yang judulnya disebut langsung di pesan user (mis. nama lomba spesifik). */
    private static async searchCompetitions(prompt: string): Promise<string> {
        const words = prompt
            .split(/[^\p{L}\p{N}]+/u)
            .filter((w) => w.length >= 4 && !CATEGORY_KEYWORD_LIST.includes(w.toLowerCase()));
        if (words.length === 0) return "";
        const query = words.slice(0, 8).join(" ");
        const items = await CompetitionModel.find(
            { status: "approved", $text: { $search: query } },
            { score: { $meta: "textScore" } }
        )
            .sort({ score: { $meta: "textScore" } })
            .limit(5)
            .select("title registrationDeadline organizer description")
            .lean()
            .catch(() => []);
        if (!items || items.length === 0) return "";
        const list = items.map((c: any, i: number) =>
            `${i + 1}) ${c.title} — deadline ${fmtDate(c.registrationDeadline)}, oleh ${c.organizer}. ${trim(c.description)}`
        ).join("\n");
        return `LOMBA YANG MUNGKIN DIMAKSUD (hasil pencarian berdasarkan pesan user):\n${list}`;
    }

    private static async myCompetitions(userId: string): Promise<string> {
        const items = await CompetitionModel.find({ author: userId })
            .sort({ createdAt: -1 })
            .limit(MAX_ITEMS)
            .select("title status rejectionReason registrationDeadline")
            .lean();
        if (items.length === 0) return "KIRIMAN LOMBA MILIK USER INI: belum pernah mengunggah lomba.";
        const list = items.map((c: any, i: number) =>
            `${i + 1}) ${c.title} — status: ${c.status}${c.status === "rejected" && c.rejectionReason ? ` (alasan: ${c.rejectionReason})` : ""}`
        ).join("\n");
        return `KIRIMAN LOMBA MILIK USER INI:\n${list}`;
    }

    private static async myBookmarks(userId: string): Promise<string> {
        const items = await BookmarkModel.find({ user: userId })
            .sort({ createdAt: -1 })
            .limit(MAX_ITEMS)
            .populate("competition", "title registrationDeadline")
            .lean();
        const valid = items.filter((b: any) => b.competition);
        if (valid.length === 0) return "LOMBA TERSIMPAN (BOOKMARK) MILIK USER INI: belum ada yang disimpan.";
        const list = valid.map((b: any, i: number) =>
            `${i + 1}) ${b.competition.title} — deadline ${fmtDate(b.competition.registrationDeadline)}`
        ).join("\n");
        return `LOMBA TERSIMPAN (BOOKMARK) MILIK USER INI:\n${list}`;
    }

    private static async myNotifications(userId: string): Promise<string> {
        const items = await NotificationModel.find({ user: userId })
            .sort({ createdAt: -1 })
            .limit(5)
            .select("title message read createdAt")
            .lean();
        if (items.length === 0) return "NOTIFIKASI MILIK USER INI: belum ada notifikasi.";
        const list = items.map((n: any, i: number) =>
            `${i + 1}) [${n.read ? "sudah dibaca" : "BELUM DIBACA"}] ${n.title}: ${trim(n.message, 100)}`
        ).join("\n");
        return `NOTIFIKASI TERBARU MILIK USER INI:\n${list}`;
    }

    /** Hanya menampilkan lomba aktif (deadline belum terlewati). */
    private static async upcomingCompetitions(): Promise<string> {
        const items = await CompetitionModel.find({
            status: "approved",
            registrationDeadline: { $gte: new Date() }
        })
            .sort({ registrationDeadline: 1 })
            .limit(5)
            .select("title registrationDeadline organizer description")
            .lean();
        if (items.length === 0) return "LOMBA AKTIF TERDEKAT: belum ada lomba yang masih buka pendaftaran.";
        const list = items.map((c: any, i: number) => {
            const desc = trim(c.description);
            return `${i + 1}) ${c.title} — deadline: ${fmtDate(c.registrationDeadline)}. ${desc}`;
        }).join("\n");
        return `LOMBA AKTIF DENGAN DEADLINE TERDEKAT:\n${list}`;
    }
}
