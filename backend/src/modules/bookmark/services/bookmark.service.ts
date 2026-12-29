/**
 * BookmarkService — logika bisnis fitur simpan lomba (Lomba Tersimpan).
 */
import {Types} from "mongoose";
import BookmarkModel from "../models/bookmark.model";
import CompetitionModel from "../../competition/models/competition.model";
import {competitionResponse} from "../../competition/responses/competition.response";
import type {CompetitionResponse} from "../../../types/competition.types";
import {ResponseError} from "../../../errors/response-error";

export class BookmarkService {
    /** Simpan lomba (hanya lomba approved yang bisa disimpan). Idempoten. */
    static async save(userId: Types.ObjectId, competitionId: string): Promise<void> {
        if (!Types.ObjectId.isValid(competitionId)) {
            throw new ResponseError(404, 'Competition not found');
        }
        const competition = await CompetitionModel.findOne({ _id: competitionId, status: 'approved' });
        if (!competition) {
            throw new ResponseError(404, 'Competition not found');
        }

        await BookmarkModel.updateOne(
            { user: userId, competition: competitionId },
            { $setOnInsert: { user: userId, competition: competitionId } },
            { upsert: true }
        );
    }

    /** Hapus simpanan. Idempoten — aman dipanggil walau ID tidak valid / belum tersimpan. */
    static async remove(userId: Types.ObjectId, competitionId: string): Promise<void> {
        if (!Types.ObjectId.isValid(competitionId)) return;
        await BookmarkModel.deleteOne({ user: userId, competition: competitionId });
    }

    /** Ambil semua lomba yang disimpan user, urut dari yang terbaru disimpan (termasuk author role). */
    static async getMine(userId: Types.ObjectId): Promise<CompetitionResponse[]> {
        const bookmarks = await BookmarkModel.find({ user: userId })
            .sort({ createdAt: -1 })
            .populate({
                path: 'competition',
                populate: { path: 'author', select: 'username email role' }
            });

        return bookmarks
            .filter((b: any) => b.competition && b.competition.status === 'approved')
            .map((b: any) => competitionResponse(b.competition));
    }
}
