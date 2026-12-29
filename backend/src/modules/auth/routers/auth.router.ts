/**
 * Router modul auth — mapping URL ke method AuthController.
 * Semua path relatif terhadap /api/auth (di-mount di applications/web.ts).
 * Dilindungi rate limiter untuk mencegah brute-force login, OTP, dan spam email.
 */
import {Router} from "express";
import {AuthController} from "../controllers/auth.controller";
import {authRateLimit, sensitiveAuthRateLimit} from "../../../middlewares/rate-limit-middleware";

const authRouter: Router = Router();

authRouter.post('/register', authRateLimit, AuthController.register);
authRouter.post('/login', authRateLimit, AuthController.login);
authRouter.post('/google', authRateLimit, AuthController.google);
authRouter.get('/verify-email', authRateLimit, AuthController.verifyEmail);
authRouter.post('/resend-verify-email', sensitiveAuthRateLimit, AuthController.resendVerifyEmail);
authRouter.post('/verify-code', sensitiveAuthRateLimit, AuthController.verifyCode);
authRouter.post('/forgot-password', sensitiveAuthRateLimit, AuthController.forgotPassword);
authRouter.post('/reset-password', sensitiveAuthRateLimit, AuthController.resetPassword);
authRouter.post('/refresh-token', authRateLimit, AuthController.session);
authRouter.post('/logout', authRateLimit, AuthController.logout);

export default authRouter;
