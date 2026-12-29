/**
 * ReminderService — cek lomba tersimpan (bookmark) yang mendekati deadline pendaftaran,
 * lalu kirim notifikasi in-app + email di ambang H-7/H-3/H-1 (sekali per ambang per bookmark).
 * Query dioptimasi: cari lomba pada jendela tanggal terlebih dahulu sebelum mencari bookmark,
 * dan lakukan klaim atomik ($addToSet) untuk mencegah notifikasi ganda pada eksekusi bersamaan.
 */
import CompetitionModel from "../../competition/models/competition.model";
import BookmarkModel from "../../bookmark/models/bookmark.model";
import {NotificationService} from "./notification.service";
import {Nodemailer} from "../../../utils/nodemailer";
import logger from "../../../applications/logging";

const THRESHOLDS = [7, 3, 1] as const;

const formatDateID = (date: Date): string =>
    date.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });

export class ReminderService {
    /** Jalankan pengecekan untuk semua ambang H- yang didukung. */
    static async run(): Promise<void> {
        for (const threshold of THRESHOLDS) {
            await this.processThreshold(threshold);
        }
    }

    /**
     * Cari lomba approved yang deadline-nya jatuh `threshold` hari dari sekarang,
     * lalu ambil bookmark terkait yang belum diingatkan di ambang ini.
     */
    private static async processThreshold(threshold: number): Promise<void> {
        const windowStart = new Date();
        windowStart.setHours(0, 0, 0, 0);
        windowStart.setDate(windowStart.getDate() + threshold);
        const windowEnd = new Date(windowStart);
        windowEnd.setDate(windowEnd.getDate() + 1);

        // 1. Cari lomba dulu (terindeks oleh { status: 1, registrationDeadline: 1 })
        const competitions = await CompetitionModel.find({
            status: 'approved',
            registrationDeadline: { $gte: windowStart, $lt: windowEnd }
        })
            .select('_id title registrationDeadline')
            .lean();

        if (competitions.length === 0) return;

        const compMap = new Map(competitions.map((c: any) => [String(c._id), c]));
        const compIds = competitions.map((c: any) => c._id);

        // 2. Hanya tarik bookmark yang merujuk lomba pada jendela tanggal tersebut
        const bookmarks = await BookmarkModel.find({
            competition: { $in: compIds },
            remindedThresholds: { $ne: threshold }
        })
            .populate('user', 'email firstName')
            .lean();

        if (bookmarks.length === 0) return;

        const dayLabel = threshold === 1 ? 'besok' : `${threshold} hari lagi`;

        for (const bookmark of bookmarks as any[]) {
            const competition = compMap.get(String(bookmark.competition));
            const user = bookmark.user;
            if (!competition || !user) continue;

            // 3. Klaim atomik sebelum mengirim agar multi-instance/retry tidak mengirim dobel
            const claimed = await BookmarkModel.findOneAndUpdate(
                { _id: bookmark._id, remindedThresholds: { $ne: threshold } },
                { $addToSet: { remindedThresholds: threshold } }
            );
            if (!claimed) continue;

            const deadlineLabel = formatDateID(new Date(competition.registrationDeadline));

            await NotificationService.create(
                user._id,
                'deadline_reminder',
                `Deadline lomba ${dayLabel}`,
                `Pendaftaran "${competition.title}" ditutup ${dayLabel} (${deadlineLabel}).`,
                '#/tersimpan'
            );

            if (user.email) {
                try {
                    await Nodemailer.sendDeadlineReminder(user.email, competition.title, threshold, deadlineLabel);
                } catch (err) {
                    logger.error(err, 'Gagal mengirim email reminder deadline');
                }
            }
        }
    }
}
