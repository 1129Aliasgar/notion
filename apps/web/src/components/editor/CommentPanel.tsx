'use client';

import React, { useEffect, useState } from 'react';
import type { CommentThreadRecord } from '@notion/shared';
import {
  Check,
  CheckCheck,
  CornerDownRight,
  Loader2,
  MessageSquare,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { Avatar } from '@/components/ui/Avatar';
import { cn, formatRelative } from '@/lib/utils';

interface CommentDraft {
  anchor: string;
  quote: string;
}

interface CommentPanelProps {
  pageId: string;
  threads: CommentThreadRecord[];
  loading: boolean;
  canComment: boolean;
  canManage: boolean;
  currentUserId: string;
  activeThreadId: string | null;
  draft: CommentDraft | null;
  onSelectThread: (threadId: string | null) => void;
  onClearDraft: () => void;
  onChanged: () => void;
  onClose: () => void;
}

export function CommentPanel({
  pageId,
  threads,
  loading,
  canComment,
  canManage,
  currentUserId,
  activeThreadId,
  draft,
  onSelectThread,
  onClearDraft,
  onChanged,
  onClose,
}: CommentPanelProps) {
  const [newComment, setNewComment] = useState('');
  const [posting, setPosting] = useState(false);
  const [replyText, setReplyText] = useState<Record<string, string>>({});
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (draft) setNewComment('');
  }, [draft]);

  const openThreads = threads.filter((thread) => !thread.resolved);
  const resolvedThreads = threads.filter((thread) => thread.resolved);

  const postComment = async () => {
    const content = newComment.trim();
    if (!content || posting) return;

    setPosting(true);
    setError(null);
    try {
      const response = await fetch(`/api/pages/${pageId}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content,
          anchor: draft?.anchor ?? '{}',
          quote: draft?.quote ?? '',
        }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        setError(data.error || 'Could not post the comment');
        return;
      }

      setNewComment('');
      onClearDraft();
      onChanged();
    } finally {
      setPosting(false);
    }
  };

  const reply = async (threadId: string) => {
    const content = replyText[threadId]?.trim();
    if (!content || replyingTo) return;

    setReplyingTo(threadId);
    setError(null);
    try {
      const response = await fetch(`/api/pages/${pageId}/comments/${threadId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        setError(data.error || 'Could not post the reply');
        return;
      }

      setReplyText((current) => ({ ...current, [threadId]: '' }));
      onChanged();
    } finally {
      setReplyingTo(null);
    }
  };

  const toggleResolved = async (thread: CommentThreadRecord) => {
    setError(null);
    const response = await fetch(`/api/pages/${pageId}/comments/${thread.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resolved: !thread.resolved }),
    });
    if (response.ok) onChanged();
  };

  const removeThread = async (thread: CommentThreadRecord) => {
    if (!window.confirm('Delete this comment thread?')) return;
    setError(null);
    const response = await fetch(`/api/pages/${pageId}/comments/${thread.id}`, {
      method: 'DELETE',
    });
    if (response.ok) {
      if (activeThreadId === thread.id) onSelectThread(null);
      onChanged();
    }
  };

  const renderThread = (thread: CommentThreadRecord) => {
    const isActive = thread.id === activeThreadId;
    const canDelete = canManage || thread.createdById === currentUserId;

    return (
      <article
        key={thread.id}
        className={cn(
          'rounded-lg border p-2.5 transition-colors',
          isActive
            ? 'border-amber-300 bg-amber-50/70 dark:border-amber-800/70 dark:bg-amber-950/25'
            : 'border-notion-200 bg-white hover:border-notion-300 dark:border-notion-800 dark:bg-notion-850 dark:hover:border-notion-700'
        )}
      >
        <button
          type="button"
          onClick={() => onSelectThread(isActive ? null : thread.id)}
          className="block w-full text-left"
        >
          {thread.quote && (
            <p className="mb-2 line-clamp-2 border-l-2 border-amber-400 pl-2 text-[11px] italic leading-4 text-notion-500 dark:text-notion-400">
              “{thread.quote}”
            </p>
          )}
        </button>

        <div className="space-y-2.5">
          {thread.comments.map((comment) => (
            <div key={comment.id} className="flex gap-2">
              <Avatar
                name={comment.user.name}
                color={comment.user.avatarColor}
                size="xs"
                className="mt-0.5"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-1.5">
                  <span className="truncate text-[11px] font-semibold text-notion-800 dark:text-notion-100">
                    {comment.user.id === currentUserId ? 'You' : comment.user.name}
                  </span>
                  <span className="shrink-0 text-[9px] text-notion-400">
                    {formatRelative(comment.createdAt)}
                  </span>
                </div>
                <p className="mt-0.5 whitespace-pre-wrap break-words text-[12px] leading-[1.55] text-notion-700 dark:text-notion-200">
                  {comment.content}
                </p>
              </div>
            </div>
          ))}
        </div>

        {isActive && (
          <div className="mt-2.5 border-t border-notion-150 pt-2 dark:border-notion-800">
            {canComment ? (
              <div className="flex items-end gap-1.5">
                <textarea
                  value={replyText[thread.id] ?? ''}
                  onChange={(event) =>
                    setReplyText((current) => ({ ...current, [thread.id]: event.target.value }))
                  }
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                      event.preventDefault();
                      void reply(thread.id);
                    }
                  }}
                  rows={2}
                  placeholder="Reply…"
                  className="min-h-[42px] flex-1 resize-none rounded-md border border-notion-200 bg-white px-2 py-1.5 text-[12px] leading-5 text-notion-800 outline-none transition focus:border-accent/50 focus:ring-2 focus:ring-accent/10 dark:border-notion-700 dark:bg-notion-900 dark:text-notion-100"
                />
                <button
                  type="button"
                  onClick={() => void reply(thread.id)}
                  disabled={!replyText[thread.id]?.trim() || replyingTo === thread.id}
                  className="flex h-8 w-8 items-center justify-center rounded-md bg-accent text-white transition hover:bg-accent/90 disabled:opacity-40"
                  title="Send reply"
                >
                  {replyingTo === thread.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            ) : (
              <p className="text-[11px] text-notion-400">View-only access</p>
            )}

            <div className="mt-1.5 flex items-center justify-between">
              <button
                type="button"
                onClick={() => void toggleResolved(thread)}
                className="flex items-center gap-1 rounded px-1.5 py-1 text-[10px] font-medium text-notion-500 transition hover:bg-notion-100 hover:text-notion-800 dark:text-notion-400 dark:hover:bg-notion-800 dark:hover:text-notion-100"
              >
                {thread.resolved ? (
                  <>
                    <CheckCheck className="h-3 w-3" /> Reopen
                  </>
                ) : (
                  <>
                    <Check className="h-3 w-3" /> Resolve
                  </>
                )}
              </button>

              {canDelete && (
                <button
                  type="button"
                  onClick={() => void removeThread(thread)}
                  className="flex items-center gap-1 rounded px-1.5 py-1 text-[10px] font-medium text-rose-500 transition hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/40"
                >
                  <Trash2 className="h-3 w-3" /> Delete
                </button>
              )}
            </div>
          </div>
        )}
      </article>
    );
  };

  return (
    <aside
      id="comment-sidebar"
      className="flex h-full w-[300px] shrink-0 flex-col border-l border-notion-200 bg-notion-50 dark:border-notion-800 dark:bg-notion-900"
    >
      <header className="flex h-11 shrink-0 items-center justify-between border-b border-notion-200 px-3 dark:border-notion-800">
        <div className="flex items-center gap-1.5">
          <MessageSquare className="h-4 w-4 text-notion-500 dark:text-notion-400" />
          <h2 className="text-[12px] font-semibold text-notion-800 dark:text-notion-100">
            Comments
          </h2>
          <span className="rounded bg-notion-200 px-1.5 py-0.5 text-[9px] font-bold text-notion-600 dark:bg-notion-800 dark:text-notion-300">
            {openThreads.length}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md p-1 text-notion-400 transition hover:bg-notion-150 hover:text-notion-700 dark:hover:bg-notion-800 dark:hover:text-notion-200"
          aria-label="Close comments"
        >
          <X className="h-4 w-4" />
        </button>
      </header>

      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-2.5">
        {draft && (
          <div className="rounded-lg border border-amber-300 bg-amber-50/80 p-2.5 dark:border-amber-800/70 dark:bg-amber-950/25">
            <div className="mb-1.5 flex items-start justify-between gap-2">
              <p className="line-clamp-2 text-[11px] italic leading-4 text-amber-800 dark:text-amber-200">
                “{draft.quote || 'Whole page'}”
              </p>
              <button
                type="button"
                onClick={onClearDraft}
                className="shrink-0 text-amber-600 hover:text-amber-800 dark:text-amber-400"
                aria-label="Cancel comment"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
            <textarea
              id="new-comment-input"
              autoFocus
              value={newComment}
              onChange={(event) => setNewComment(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault();
                  void postComment();
                }
              }}
              rows={3}
              placeholder={canComment ? 'Add a comment…' : 'You have view-only access'}
              disabled={!canComment}
              className="w-full resize-none rounded-md border border-amber-200 bg-white px-2 py-1.5 text-[12px] leading-5 text-notion-800 outline-none transition focus:border-amber-400 focus:ring-2 focus:ring-amber-200/50 disabled:opacity-60 dark:border-amber-800/60 dark:bg-notion-900 dark:text-notion-100"
            />
            <div className="mt-1.5 flex justify-end">
              <button
                id="btn-post-comment"
                type="button"
                onClick={() => void postComment()}
                disabled={!canComment || !newComment.trim() || posting}
                className="flex items-center gap-1.5 rounded-md bg-accent px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-accent/90 disabled:opacity-40"
              >
                {posting ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
                Comment
              </button>
            </div>
          </div>
        )}

        {error && (
          <p className="rounded-md bg-rose-50 px-2 py-1.5 text-[11px] text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
            {error}
          </p>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-8 text-notion-400">
            <Loader2 className="h-4 w-4 animate-spin" />
          </div>
        ) : threads.length === 0 && !draft ? (
          <div className="px-2 py-8 text-center">
            <span className="text-xl">💬</span>
            <p className="mt-2 text-[12px] font-medium text-notion-600 dark:text-notion-300">
              No comments yet
            </p>
            <p className="mt-1 text-[11px] leading-4 text-notion-400">
              Select text in the page and press <span className="font-semibold">Comment</span> to
              start a thread.
            </p>
          </div>
        ) : (
          <>
            {openThreads.map(renderThread)}
            {resolvedThreads.length > 0 && (
              <div className="pt-1">
                <p className="mb-1.5 flex items-center gap-1 px-0.5 text-[9px] font-semibold uppercase tracking-wider text-notion-400">
                  <CornerDownRight className="h-2.5 w-2.5" /> Resolved
                </p>
                {resolvedThreads.map(renderThread)}
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
