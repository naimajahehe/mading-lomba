/**
 * CompetitionController — lapisan HTTP modul competition.
 * req.user sudah lengkap (termasuk role) dari authMiddleware / optionalAuthMiddleware
 * sehingga tidak perlu query UserModel.findById ulang.
 */
import type {NextFunction, Response} from "express";
import type {UserRequest} from "../../../types/user.types";
import type {
    CompetitionAuditResponse,
    CompetitionCreateRequest,
    CompetitionResponse,
    CompetitionStatsResponse
} from "../../../types/competition.types";
import {CompetitionService} from "../services/competition.service";
import {success} from "../../../utils/api-response";
import type {Pageable} from "../../../types/common.types";

function parsePaging(query: Record<string, unknown>, defaultSize: number): { page: number; size: number } {
    let page = parseInt(String(query.page ?? '1'), 10);
    let size = parseInt(String(query.size ?? String(defaultSize)), 10);
    if (!Number.isFinite(page) || page < 1) page = 1;
    if (!Number.isFinite(size) || size < 1) size = defaultSize;
    size = Math.min(Math.max(size, 1), 100);
    return { page, size };
}

export class CompetitionController {
    /** POST /api/competitions — unggah lomba baru (masuk antrean moderasi). */
    static async create(req: UserRequest, res: Response, _next: NextFunction): Promise<Response> {
        const request = req.body as CompetitionCreateRequest;
        const response: CompetitionResponse = await CompetitionService.create(req.user!._id, request);
        return success(res, 201, 'Competition submitted successfully, waiting for admin approval', response);
    }

    /** GET /api/competitions/mine — ambil semua lomba kiriman user yang sedang login. */
    static async getMine(req: UserRequest, res: Response, _next: NextFunction): Promise<Response> {
        const { page, size } = parsePaging(req.query as Record<string, unknown>, 50);
        const response: Pageable<CompetitionResponse> = await CompetitionService.getMine(req.user!._id, page, size);
        return success(res, 200, 'My competitions retrieved successfully', response);
    }

    /** GET /api/competitions/:id — ambil detail 1 lomba (approved untuk publik; pending/rejected hanya pemilik/admin). */
    static async getById(req: UserRequest, res: Response, _next: NextFunction): Promise<Response> {
        const requester = req.user ? { id: String(req.user._id), role: req.user.role } : undefined;
        const response: CompetitionResponse = await CompetitionService.getById(String(req.params.id), requester);
        return success(res, 200, 'Competition retrieved successfully', response);
    }

    /** GET /api/competitions — ambil lomba (approved untuk publik; status lain dibatasi sesuai role). */
    static async getAll(req: UserRequest, res: Response, _next: NextFunction): Promise<Response> {
        const { page, size } = parsePaging(req.query as Record<string, unknown>, 10);

        const filters: any = {};
        if (req.query.q) filters.q = String(req.query.q);
        if (req.query.category) filters.category = String(req.query.category);
        if (req.query.fee) filters.fee = String(req.query.fee);
        if (req.query.format) filters.format = String(req.query.format);
        if (req.query.level) filters.level = String(req.query.level);
        if (req.query.tags) filters.tags = String(req.query.tags);
        if (req.query.tab) filters.tab = String(req.query.tab);
        if (req.query.status) filters.status = String(req.query.status);

        const requester = req.user ? { id: String(req.user._id), role: req.user.role } : undefined;
        const response: Pageable<CompetitionResponse> = await CompetitionService.getAll(page, size, filters, requester);
        return success(res, 200, 'Competitions retrieved successfully', response);
    }

    /** DELETE /api/competitions/:id — hapus lomba beserta relasi (pemilik atau admin). */
    static async delete(req: UserRequest, res: Response, _next: NextFunction): Promise<Response> {
        const id = String(req.params.id);
        await CompetitionService.delete(id, req.user!._id, req.user!.role);
        return success(res, 200, 'Competition deleted successfully', { id });
    }

    /** PATCH /api/competitions/:id/approve — admin-only. */
    static async approve(req: UserRequest, res: Response, _next: NextFunction): Promise<Response> {
        const response = await CompetitionService.approve(String(req.params.id), req.user!._id);
        return success(res, 200, 'Competition approved', response);
    }

    /** PATCH /api/competitions/:id/reject — admin-only, body { rejectionReason }. */
    static async reject(req: UserRequest, res: Response, _next: NextFunction): Promise<Response> {
        const { rejectionReason } = req.body as { rejectionReason: string };
        const response = await CompetitionService.reject(String(req.params.id), req.user!._id, rejectionReason);
        return success(res, 200, 'Competition rejected', response);
    }

    /** GET /api/competitions/audit — admin-only: riwayat moderasi. */
    static async audit(req: UserRequest, res: Response, _next: NextFunction): Promise<Response> {
        const { page, size } = parsePaging(req.query as Record<string, unknown>, 20);
        const response: Pageable<CompetitionAuditResponse> = await CompetitionService.getAudit(page, size);
        return success(res, 200, 'Moderation audit retrieved successfully', response);
    }

    /** GET /api/competitions/stats — admin-only: dashboard statistik. */
    static async stats(_req: UserRequest, res: Response, _next: NextFunction): Promise<Response> {
        const response: CompetitionStatsResponse = await CompetitionService.getStats();
        return success(res, 200, 'Stats retrieved successfully', response);
    }
}
