/**
 * Router modul competition — mapping URL ke method CompetitionController.
 * Semua path relatif terhadap /api/competitions (di-mount di applications/web.ts).
 */
import {Router} from "express";
import {CompetitionController} from "../controllers/competition.controller";
import {adminMiddleware, authMiddleware, optionalAuthMiddleware} from "../../../middlewares/auth-middleware";
import {publicReadRateLimit} from "../../../middlewares/rate-limit-middleware";

const competitionRouter: Router = Router();

// Unggah lomba wajib login; hasilnya berstatus pending sampai disetujui admin
competitionRouter.post('/', authMiddleware, CompetitionController.create);
// Daftar lomba milik user yang sedang login (semua status) — wajib SEBELUM '/:id'
competitionRouter.get('/mine', authMiddleware, CompetitionController.getMine);
// Admin-only: riwayat & statistik — wajib SEBELUM '/:id'
competitionRouter.get('/audit', authMiddleware, adminMiddleware, CompetitionController.audit);
competitionRouter.get('/stats', authMiddleware, adminMiddleware, CompetitionController.stats);
// Feed publik (dengan scoping role via optionalAuthMiddleware)
competitionRouter.get('/', publicReadRateLimit, optionalAuthMiddleware, CompetitionController.getAll);
// Detail 1 lomba (mendukung deep link notifikasi & share URL)
competitionRouter.get('/:id', publicReadRateLimit, optionalAuthMiddleware, CompetitionController.getById);

// Admin-only: moderasi
competitionRouter.patch('/:id/approve', authMiddleware, adminMiddleware, CompetitionController.approve);
competitionRouter.patch('/:id/reject', authMiddleware, adminMiddleware, CompetitionController.reject);

// Hapus lomba: hanya dapat dilakukan oleh pemilik lomba atau admin
competitionRouter.delete('/:id', authMiddleware, CompetitionController.delete);

export default competitionRouter;
