import {Types} from "mongoose";
import TeamPostModel from "../models/teampost.model";
import TeamPostVoteModel from "../models/teampost-vote.model";
import TeamPostCommentModel from "../models/teampost-comment.model";
import CompetitionModel from "../../competition/models/competition.model";
import {teamPostResponse, type TeamPostExtras} from "../responses/teampost.response";
import type {TeamPostCreateRequest, TeamPostResponse, TeamPostVoteValue} from "../../../types/teampost.types";
import {Validation} from "../../../validations/validation";
import {TeamPostValidation} from "../validations/teampost.validation";
import type {Pageable} from "../../../types/common.types";
import {ResponseError} from "../../../errors/response-error";

export class TeamPostService {
    static async create(authorId: Types.ObjectId, request: TeamPostCreateRequest): Promise<TeamPostResponse> {
        const validated: TeamPostCreateRequest = Validation.validate(TeamPostValidation.CREATE, request);
        let competitionId: Types.ObjectId | null = null;

        if (validated.competition && validated.competition.trim()) {
            const rawCompId = validated.competition.trim();
            if (!Types.ObjectId.isValid(rawCompId)) {
                throw new ResponseError(400, 'ID lomba tidak valid');
            }
            const comp = await CompetitionModel.findOne({ _id: rawCompId, status: 'approved' }).select('_id').lean();
            if (!comp) {
                throw new ResponseError(404, 'Competition not found');
            }
            competitionId = new Types.ObjectId(rawCompId);
        }

        const post = new TeamPostModel({
            ...validated,
            competition: competitionId,
            author: authorId
        });
        await post.save();
        await post.populate([
            { path: 'author', select: 'username email' },
            { path: 'competition', select: 'title' }
        ]);
        return teamPostResponse(post);
    }

    static async getAll(page: number, size: number, requesterId?: string): Promise<Pageable<TeamPostResponse>> {
        const skip = Math.max(0, (page - 1) * size);
        const [total, posts] = await Promise.all([
            TeamPostModel.countDocuments(),
            TeamPostModel.find()
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(size)
                .populate('author', 'username email')
                .populate('competition', 'title')
        ]);

        const extrasByPostId = await this.getExtrasFor(posts.map(p => p._id), requesterId);

        return {
            data: posts.map(p => teamPostResponse(p, extrasByPostId.get(String(p._id)))),
            paging: { page, size, total }
        };
    }

    /** Hitung score (jumlah vote), vote milik requester, dan jumlah komentar untuk sekumpulan teampost sekaligus. */
    private static async getExtrasFor(postIds: Types.ObjectId[], requesterId?: string): Promise<Map<string, TeamPostExtras>> {
        const map = new Map<string, TeamPostExtras>();
        if (postIds.length === 0) return map;

        const [scoreAgg, commentAgg, myVotes] = await Promise.all([
            TeamPostVoteModel.aggregate([
                { $match: { teamPost: { $in: postIds } } },
                { $group: { _id: '$teamPost', score: { $sum: '$value' } } }
            ]),
            TeamPostCommentModel.aggregate([
                { $match: { teamPost: { $in: postIds } } },
                { $group: { _id: '$teamPost', count: { $sum: 1 } } }
            ]),
            requesterId && Types.ObjectId.isValid(requesterId)
                ? TeamPostVoteModel.find({ teamPost: { $in: postIds }, user: requesterId })
                : Promise.resolve([])
        ]);

        for (const id of postIds) map.set(String(id), { score: 0, myVote: null, commentCount: 0 });
        scoreAgg.forEach((s: any) => {
            const entry = map.get(String(s._id));
            if (entry) entry.score = s.score;
        });
        commentAgg.forEach((c: any) => {
            const entry = map.get(String(c._id));
            if (entry) entry.commentCount = c.count;
        });
        (myVotes as any[]).forEach((v) => {
            const entry = map.get(String(v.teamPost));
            if (entry) entry.myVote = v.value;
        });

        return map;
    }

    static async remove(id: string, userId: Types.ObjectId, userRole: string): Promise<void> {
        if (!Types.ObjectId.isValid(id)) throw new ResponseError(404, 'Team post not found');
        const post = await TeamPostModel.findById(id);
        if (!post) throw new ResponseError(404, 'Team post not found');
        if (String(post.author) !== String(userId) && userRole !== 'admin') {
            throw new ResponseError(403, 'Forbidden: not allowed to delete this post');
        }
        await Promise.all([
            TeamPostModel.deleteOne({ _id: id }),
            TeamPostVoteModel.deleteMany({ teamPost: id }),
            TeamPostCommentModel.deleteMany({ teamPost: id })
        ]);
    }

    /**
     * Vote naik/turun secara aman terhadap concurrency (menangani klik ganda/E11000).
     * Klik ulang tombol yang sama = toggle off (hapus vote); klik arah berlawanan = ganti arah.
     */
    static async vote(id: string, userId: Types.ObjectId, value: TeamPostVoteValue): Promise<{ score: number; myVote: TeamPostVoteValue | null }> {
        const validated = Validation.validate(TeamPostValidation.VOTE, { value });
        if (!Types.ObjectId.isValid(id)) throw new ResponseError(404, 'Team post not found');
        const post = await TeamPostModel.findById(id).select('_id').lean();
        if (!post) throw new ResponseError(404, 'Team post not found');

        let myVote: TeamPostVoteValue | null;
        // Coba hapus dulu jika sudah ada vote dengan arah sama (atomik toggle-off)
        const removedSame = await TeamPostVoteModel.findOneAndDelete({
            teamPost: post._id,
            user: userId,
            value: validated.value
        });

        if (removedSame) {
            myVote = null;
        } else {
            // Upsert arah baru (aman terhadap race condition klik ganda)
            try {
                await TeamPostVoteModel.updateOne(
                    { teamPost: post._id, user: userId },
                    { $set: { value: validated.value } },
                    { upsert: true }
                );
            } catch (err: any) {
                if (err?.code === 11000) {
                    await TeamPostVoteModel.updateOne(
                        { teamPost: post._id, user: userId },
                        { $set: { value: validated.value } }
                    );
                } else {
                    throw err;
                }
            }
            myVote = validated.value;
        }

        const scoreAgg = await TeamPostVoteModel.aggregate([
            { $match: { teamPost: post._id } },
            { $group: { _id: null, score: { $sum: '$value' } } }
        ]);

        return { score: scoreAgg[0]?.score ?? 0, myVote };
    }
}
