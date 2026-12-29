/**
 * Router modul user — mapping URL ke method UserController.
 * Semua path relatif terhadap /api/users (di-mount di applications/web.ts).
 * Seluruh endpoint di modul ini dilindungi auth-middleware (wajib login).
 */
import {Router} from "express";
import {UserController} from "../controllers/user.controller";
import {adminMiddleware, authMiddleware} from "../../../middlewares/auth-middleware";
import {publicReadRateLimit} from "../../../middlewares/rate-limit-middleware";

const userRouter: Router = Router();

userRouter.get('/me', authMiddleware, UserController.get);
userRouter.patch('/me', authMiddleware, UserController.update);
userRouter.patch('/me/password', authMiddleware, UserController.updatePassword);
// Publik: top kontributor. Harus terdaftar SEBELUM '/:username'.
userRouter.get('/leaderboard', publicReadRateLimit, UserController.leaderboard);
// Admin-only: daftar semua user + ubah role user lain
userRouter.get('/', authMiddleware, adminMiddleware, UserController.getAll);
userRouter.patch('/:id/role', authMiddleware, adminMiddleware, UserController.updateRole);
userRouter.get('/:username', publicReadRateLimit, UserController.getUsername);

export default userRouter;
