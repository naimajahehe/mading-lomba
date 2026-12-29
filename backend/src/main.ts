/**
 * Entry point aplikasi.
 * Memuat variabel .env, memastikan koneksi MongoDB siap, lalu menjalankan server Express.
 */
import "dotenv/config";
import {connectDB} from "../mongoose/config";
import web from "./applications/web";
import logger from "./applications/logging";
import {startReminderScheduler} from "./jobs/reminder.scheduler";
import {ensureBucket} from "./utils/minio";

// Port diambil dari .env, fallback ke 4000 (konsisten dengan backend/.env & frontend)
const PORT = Number(process.env.PORT) || 4000;

async function bootstrap() {
    await connectDB();
    web.listen(PORT, () => {
        logger.info(`Listen on http://localhost:${PORT}`);
        startReminderScheduler();
        ensureBucket().catch((err) => logger.error(err, 'Gagal menyiapkan bucket MinIO'));
    });
}

bootstrap().catch((err) => {
    logger.fatal({ err }, 'Gagal menjalankan server');
    process.exit(1);
});
