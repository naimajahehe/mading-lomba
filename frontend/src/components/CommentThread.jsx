import React from 'react';
import { CommentService } from '../services/commentService';
import DiscussionThread from './DiscussionThread';

export default function CommentThread({ competitionId }) {
  return (
    <DiscussionThread
      targetId={competitionId}
      fetchComments={CommentService.getByCompetition}
      postComment={CommentService.create}
      deleteComment={CommentService.remove}
      placeholder="Tanya soal syarat, technical meeting, dsb…"
      showHeader
    />
  );
}
