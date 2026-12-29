import React from 'react';
import { TeamPostService } from '../services/teamPostService';
import DiscussionThread from './DiscussionThread';

export default function TeamPostCommentThread({ teamPostId, onCountChange }) {
  return (
    <DiscussionThread
      targetId={teamPostId}
      fetchComments={TeamPostService.getComments}
      postComment={TeamPostService.addComment}
      deleteComment={TeamPostService.removeComment}
      placeholder="Tanya soal peran, timeline, dsb…"
      onCountChange={onCountChange}
    />
  );
}
