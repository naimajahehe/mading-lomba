/**
 * AchievementService — logika bisnis modul achievement (Wall of Fame).
 */
import {Types} from "mongoose";
import AchievementModel from "../models/achievement.model";
import {NotificationService} from "../../notification/services/notification.service";
import {achievementResponse} from "../responses/achievement.response";
import type {AchievementCreateRequest, AchievementResponse} from "../../../types/achievement.types";
import {Validation} from "../../../validations/validation";
import {AchievementValidation} from "../validations/achievement.validation";
import type {Pageable} from "../../../types/common.types";
import {ResponseError} from "../../../errors/response-error";

const AUTHOR_SELECT = 'username email role';
const ALLOWED_STATUS_FILTERS = new Set(['approved', 'pending', 'rejected', 'all']);

export class AchievementService {
    static async create(authorId: Types.ObjectId, request: AchievementCreateRequest): Promise<AchievementResponse> {
        const createRequest: AchievementCreateRequest = Validation.validate(AchievementValidation.CREATE, request);
        const achievement = new AchievementModel({ ...createRequest, author: authorId });
        await achievement.save();
        await achievement.populate('author', AUTHOR_SELECT);
        return achievementResponse(achievement, { id: String(authorId) });
    }

    static async getAll(
        page: number,
        size: number,
        status?: string,
        requester?: { id: string; role: string }
    ): Promise<Pageable<AchievementResponse>> {
        const skip = Math.max(0, (Number(page) - 1) * Number(size));
        const limit = Math.max(1, Number(size));

        const rawStatus = status ? String(status).toLowerCase() : '';
        const requestedStatus = ALLOWED_STATUS_FILTERS.has(rawStatus) ? rawStatus : '';
        const wantsNonApproved = requestedStatus.length > 0 && requestedStatus !== 'approved';
        const isAdmin = requester?.role === 'admin';

        const query: any = {};
        if (!wantsNonApproved) {
            query.status = 'approved';
        } else if (isAdmin) {
            if (requestedStatus !== 'all') query.status = requestedStatus;
        } else if (requester?.id) {
            query.author = requester.id;
            if (requestedStatus !== 'all') query.status = requestedStatus;
        } else {
            query.status = 'approved';
        }

        const [total, achievements] = await Promise.all([
            AchievementModel.countDocuments(query),
            AchievementModel.find(query)
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit)
                .populate('author', AUTHOR_SELECT)
        ]);

        return {
            data: achievements.map(a => achievementResponse(a, requester)),
            paging: { page, size, total }
        };
    }

    static async approve(id: string, adminId: Types.ObjectId): Promise<AchievementResponse> {
        const achievement = await this.findOrThrow(id);
        const rawAuthorId = achievement.author instanceof Types.ObjectId
            ? achievement.author
            : new Types.ObjectId(String(achievement.author));

        achievement.status = 'approved';
        achievement.rejectionReason = null;
        achievement.reviewedBy = adminId as any;
        achievement.reviewedAt = new Date();
        await achievement.save();
        await achievement.populate('author', AUTHOR_SELECT);

        await NotificationService.create(
            rawAuthorId,
            'submission_approved',
            'Prestasi disetujui',
            `Laporan prestasi "${achievement.title}" sudah disetujui dan tampil di Wall of Fame.`,
            '#/fame'
        );

        return achievementResponse(achievement, { id: String(adminId), role: 'admin' });
    }

    static async reject(id: string, adminId: Types.ObjectId, rejectionReason: string): Promise<AchievementResponse> {
        const validated = Validation.validate(AchievementValidation.REJECT, { rejectionReason });
        const achievement = await this.findOrThrow(id);
        const rawAuthorId = achievement.author instanceof Types.ObjectId
            ? achievement.author
            : new Types.ObjectId(String(achievement.author));

        achievement.status = 'rejected';
        achievement.rejectionReason = validated.rejectionReason;
        achievement.reviewedBy = adminId as any;
        achievement.reviewedAt = new Date();
        await achievement.save();
        await achievement.populate('author', AUTHOR_SELECT);

        await NotificationService.create(
            rawAuthorId,
            'submission_rejected',
            'Prestasi ditolak',
            `Laporan prestasi "${achievement.title}" ditolak. Alasan: ${validated.rejectionReason}`,
            '#/fame'
        );

        return achievementResponse(achievement, { id: String(adminId), role: 'admin' });
    }

    static async remove(id: string, userId: Types.ObjectId, userRole: string): Promise<void> {
        const achievement = await this.findOrThrow(id);
        if (String(achievement.author) !== String(userId) && userRole !== 'admin') {
            throw new ResponseError(403, 'Forbidden: not allowed to delete this achievement');
        }
        await AchievementModel.deleteOne({ _id: id });
    }

    private static async findOrThrow(id: string) {
        if (!Types.ObjectId.isValid(id)) {
            throw new ResponseError(404, 'Achievement not found');
        }
        const achievement = await AchievementModel.findById(id);
        if (!achievement) {
            throw new ResponseError(404, 'Achievement not found');
        }
        return achievement;
    }
}
