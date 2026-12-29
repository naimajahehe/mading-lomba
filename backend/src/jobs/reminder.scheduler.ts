/**
 * Scheduler cron untuk reminder deadline lomba tersimpan (H-7/H-3/H-1).
 * Dijadwalkan sekali sehari pada pukul 07:00 zona waktu kampus (default Asia/Makassar).
 */
import cron from "node-cron";
import {ReminderService} from "../modules/notification/services/reminder.service";
import logger from "../applications/logging";

const SCHEDULE = '0 7 * * *';
const TIMEZONE = process.env.REMINDER_TIMEZONE || process.env.TZ || 'Asia/Makassar';

export function startReminderScheduler(): void {
    cron.schedule(SCHEDULE, async () => {
        try {
            await ReminderService.run();
        } catch (err) {
            logger.error(err, 'Reminder scheduler gagal berjalan');
        }
    }, { timezone: TIMEZONE });
    logger.info(`Reminder scheduler aktif (jadwal: "${SCHEDULE}", timezone: "${TIMEZONE}")`);
}
