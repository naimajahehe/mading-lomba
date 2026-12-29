/**
 * CompetitionService — logika bisnis modul competition.
 */
import {Types} from "mongoose";
import CompetitionModel from "../models/competition.model";
import BookmarkModel from "../../bookmark/models/bookmark.model";
import CommentModel from "../../comment/models/comment.model";
import TeamPostModel from "../../teampost/models/teampost.model";
import {NotificationService} from "../../notification/services/notification.service";
import {competitionAuditResponse, competitionResponse} from "../responses/competition.response";
import type {
    CompetitionAuditResponse,
    CompetitionCreateRequest,
    CompetitionResponse,
    CompetitionStatsResponse
} from "../../../types/competition.types";
import {Validation} from "../../../validations/validation";
import {CompetitionValidation} from "../validations/competition.validation";
import type {Pageable} from "../../../types/common.types";
import {ResponseError} from "../../../errors/response-error";
import {deleteObjectByUrl} from "../../../utils/minio";

const AUTHOR_SELECT = 'username email role';
const ALLOWED_STATUS_FILTERS = new Set(['approved', 'pending', 'rejected', 'all']);

/** Escape metakarakter regex untuk mencegah error MongoDB / ReDoS pada query pendek. */
function escapeRegex(input: string): string {
    return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export class CompetitionService {
    /** Membuat lomba baru (status default "pending"). */
    static async create(authorId: Types.ObjectId, request: CompetitionCreateRequest): Promise<CompetitionResponse> {
        const createRequest: CompetitionCreateRequest = Validation.validate(CompetitionValidation.CREATE, request);

        const competition = new CompetitionModel({
            ...createRequest,
            author: authorId
        });
        await competition.save();
        await competition.populate('author', AUTHOR_SELECT);

        return competitionResponse(competition, { id: String(authorId) });
    }

    /** Ambil semua lomba milik user tertentu (semua status), terbaru dulu. */
    static async getMine(authorId: Types.ObjectId, page: number, size: number): Promise<Pageable<CompetitionResponse>> {
        const skip = Math.max(0, (Number(page) - 1) * Number(size));
        const limit = Math.max(1, Number(size));
        const query = { author: authorId };

        const [total, competitions] = await Promise.all([
            CompetitionModel.countDocuments(query),
            CompetitionModel.find(query)
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit)
                .populate('author', AUTHOR_SELECT)
        ]);

        const viewer = { id: String(authorId) };
        return {
            data: competitions.map(c => competitionResponse(c, viewer)),
            paging: { page, size, total }
        };
    }

    /** Ambil detail 1 lomba berdasarkan ID; lomba non-approved hanya bisa dilihat pemilik atau admin. */
    static async getById(id: string, requester?: { id: string; role: string }): Promise<CompetitionResponse> {
        if (!Types.ObjectId.isValid(id)) {
            throw new ResponseError(404, 'Competition not found');
        }
        const competition = await CompetitionModel.findById(id).populate('author', AUTHOR_SELECT);
        if (!competition) {
            throw new ResponseError(404, 'Competition not found');
        }
        const authorObj: any = competition.author;
        const authorId = authorObj?._id ? String(authorObj._id) : String(authorObj);
        const isOwnerOrAdmin = !!requester && (requester.role === 'admin' || requester.id === authorId);

        if (competition.status !== 'approved' && !isOwnerOrAdmin) {
            throw new ResponseError(404, 'Competition not found');
        }
        return competitionResponse(competition, requester);
    }

    /**
     * Ambil kompetisi, sorted by registration deadline terdekat.
     * Visibilitas status non-"approved":
     * - Tamu: selalu hanya "approved".
     * - User login biasa: hanya lomba miliknya sendiri.
     * - Admin: sesuai filter status.
     */
    static async getAll(
        page: number,
        size: number,
        filters?: any,
        requester?: { id: string; role: string }
    ): Promise<Pageable<CompetitionResponse>> {
        const skip = Math.max(0, (Number(page) - 1) * Number(size));
        const limit = Math.max(1, Number(size));

        const rawStatus = filters?.status ? String(filters.status).toLowerCase() : '';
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

        if (filters) {
            if (filters.q) {
                const q = String(filters.q).trim();
                if (q.length >= 3) {
                    query.$text = { $search: q };
                } else if (q.length > 0) {
                    const safeQ = escapeRegex(q);
                    query.$or = [
                        { title: { $regex: safeQ, $options: 'i' } },
                        { description: { $regex: safeQ, $options: 'i' } },
                        { organizer: { $regex: safeQ, $options: 'i' } },
                    ];
                }
            }
            if (filters.category) {
                const cats = Array.isArray(filters.category) ? filters.category : String(filters.category).split(',');
                query.category = { $in: cats };
            }
            if (filters.fee) query.fee = String(filters.fee);
            if (filters.format) query.format = String(filters.format);
            if (filters.level) {
                const lvls = Array.isArray(filters.level) ? filters.level : String(filters.level).split(',');
                query.level = { $in: lvls };
            }
            if (filters.tags) {
                const tags = Array.isArray(filters.tags) ? filters.tags : String(filters.tags).split(',');
                query.tags = { $in: tags };
            }
            if (filters.tab && String(filters.tab) === 'closing') {
                const now = new Date();
                const until = new Date();
                until.setDate(now.getDate() + 7);
                query.registrationDeadline = { $gte: now, $lte: until };
            }
        }

        const [total, competitions] = await Promise.all([
            CompetitionModel.countDocuments(query),
            CompetitionModel.find(query)
                .sort({ registrationDeadline: 1 })
                .skip(skip)
                .limit(limit)
                .populate('author', AUTHOR_SELECT)
        ]);

        const data = competitions.map(c => competitionResponse(c, requester));

        return {
            data,
            paging: { page, size, total }
        };
    }

    /** Hapus lomba beserta cascade cleanup pada Bookmark, Comment, TeamPost.competition, dan poster MinIO. */
    static async delete(id: string, userId: Types.ObjectId, userRole: string): Promise<void> {
        if (!Types.ObjectId.isValid(id)) {
            throw new ResponseError(404, 'Competition not found');
        }
        const competition = await CompetitionModel.findById(id);
        if (!competition) {
            throw new ResponseError(404, 'Competition not found');
        }
        const authorId = competition.author ? String(competition.author) : null;
        if (authorId !== String(userId) && userRole !== 'admin') {
            throw new ResponseError(403, 'Forbidden: not allowed to delete this competition');
        }

        const posterUrl = competition.posterUrl;
        await Promise.all([
            CompetitionModel.deleteOne({ _id: id }),
            BookmarkModel.deleteMany({ competition: id }),
            CommentModel.deleteMany({ competition: id }),
            TeamPostModel.updateMany({ competition: id }, { $set: { competition: null } })
        ]);

        if (posterUrl) {
            await deleteObjectByUrl(posterUrl);
        }
    }

    /** Setujui lomba (admin-only). */
    static async approve(id: string, adminId: Types.ObjectId): Promise<CompetitionResponse> {
        const competition = await this.findOrThrow(id);
        // Tangkap ObjectId author mentah SEBELUM populate agar aggregate $ne bekerja akurat
        const rawAuthorId = competition.author instanceof Types.ObjectId
            ? competition.author
            : new Types.ObjectId(String(competition.author));

        competition.status = 'approved';
        competition.rejectionReason = null;
        competition.reviewedBy = adminId as any;
        competition.reviewedAt = new Date();
        await competition.save();
        await competition.populate('author', AUTHOR_SELECT);

        await NotificationService.create(
            rawAuthorId,
            'submission_approved',
            'Lomba disetujui',
            `Kiriman lomba "${competition.title}" sudah disetujui dan tayang di feed publik.`,
            `#/papan?competition=${competition._id}`
        );
        await this.notifyInterestedUsers(competition, rawAuthorId);

        return competitionResponse(competition, { id: String(adminId), role: 'admin' });
    }

    /** Tolak lomba (admin-only) — wajib menyertakan alasan. */
    static async reject(id: string, adminId: Types.ObjectId, rejectionReason: string): Promise<CompetitionResponse> {
        const validated = Validation.validate(CompetitionValidation.REJECT, { rejectionReason });
        const competition = await this.findOrThrow(id);
        const rawAuthorId = competition.author instanceof Types.ObjectId
            ? competition.author
            : new Types.ObjectId(String(competition.author));

        competition.status = 'rejected';
        competition.rejectionReason = validated.rejectionReason;
        competition.reviewedBy = adminId as any;
        competition.reviewedAt = new Date();
        await competition.save();
        await competition.populate('author', AUTHOR_SELECT);

        await NotificationService.create(
            rawAuthorId,
            'submission_rejected',
            'Lomba ditolak',
            `Kiriman lomba "${competition.title}" ditolak. Alasan: ${validated.rejectionReason}`,
            '#/kiriman'
        );

        return competitionResponse(competition, { id: String(adminId), role: 'admin' });
    }

    /**
     * Beri tahu user yang pernah bookmark lomba di kategori yang sama (kecuali pembuat lomba sendiri).
     */
    private static async notifyInterestedUsers(competition: any, authorId: Types.ObjectId): Promise<void> {
        const interestedUserIds: string[] = await BookmarkModel.aggregate([
            { $match: { user: { $ne: authorId } } },
            { $lookup: { from: 'competitions', localField: 'competition', foreignField: '_id', as: 'comp' } },
            { $unwind: '$comp' },
            { $match: { 'comp.category': competition.category } },
            { $group: { _id: '$user' } }
        ]).then(rows => rows.map(r => String(r._id)));

        if (interestedUserIds.length === 0) return;
        await NotificationService.createMany(
            interestedUserIds,
            'new_in_category',
            'Lomba baru di kategori favoritmu',
            `Lomba baru "${competition.title}" baru saja tayang di kategori yang pernah kamu simpan.`,
            `#/papan?competition=${competition._id}`
        );
    }

    /** Riwayat moderasi (admin-only): semua lomba yang sudah pernah ditinjau, terbaru dulu. */
    static async getAudit(page: number, size: number): Promise<Pageable<CompetitionAuditResponse>> {
        const skip = Math.max(0, (Number(page) - 1) * Number(size));
        const limit = Math.max(1, Number(size));
        const query: any = { status: { $in: ['approved', 'rejected'] }, reviewedAt: { $ne: null } };

        const [total, competitions] = await Promise.all([
            CompetitionModel.countDocuments(query),
            CompetitionModel.find(query)
                .sort({ reviewedAt: -1 })
                .skip(skip)
                .limit(limit)
                .populate('author', AUTHOR_SELECT)
                .populate('reviewedBy', 'username')
        ]);

        return {
            data: competitions.map(c => competitionAuditResponse(c)),
            paging: { page, size, total }
        };
    }

    /** Statistik dashboard admin. */
    static async getStats(): Promise<CompetitionStatsResponse> {
        const [statusAgg, categoryAgg, monthAgg, topBookmarkedAgg] = await Promise.all([
            CompetitionModel.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
            CompetitionModel.aggregate([{ $group: { _id: '$category', count: { $sum: 1 } } }]),
            CompetitionModel.aggregate([
                { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } }, count: { $sum: 1 } } },
                { $sort: { _id: 1 } }
            ]),
            BookmarkModel.aggregate([
                { $group: { _id: '$competition', bookmarkCount: { $sum: 1 } } },
                { $sort: { bookmarkCount: -1 } },
                { $limit: 5 },
                { $lookup: { from: 'competitions', localField: '_id', foreignField: '_id', as: 'competition' } },
                { $unwind: '$competition' }
            ])
        ]);

        const byStatus: Record<string, number> = {};
        statusAgg.forEach((s: any) => byStatus[s._id] = s.count);
        const byCategory: Record<string, number> = {};
        categoryAgg.forEach((c: any) => byCategory[c._id] = c.count);
        const byMonth = monthAgg.map((m: any) => ({ month: m._id, count: m.count }));
        const topBookmarked = topBookmarkedAgg.map((t: any) => ({
            id: t.competition._id.toString(),
            title: t.competition.title,
            bookmarkCount: t.bookmarkCount
        }));

        return { byStatus, byCategory, byMonth, topBookmarked };
    }

    private static async findOrThrow(id: string) {
        if (!Types.ObjectId.isValid(id)) {
            throw new ResponseError(404, 'Competition not found');
        }
        const competition = await CompetitionModel.findById(id);
        if (!competition) {
            throw new ResponseError(404, 'Competition not found');
        }
        return competition;
    }
}
