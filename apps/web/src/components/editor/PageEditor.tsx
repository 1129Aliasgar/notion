'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import * as Y from 'yjs';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Collaboration from '@tiptap/extension-collaboration';
import CollaborationCursor from '@tiptap/extension-collaboration-cursor';
import Placeholder from '@tiptap/extension-placeholder';
import Underline from '@tiptap/extension-underline';
import type { WebsocketProvider } from 'y-websocket';
import type {
  CommentThreadRecord,
  NamedVersionSummary,
  PageAccess,
} from '@notion/shared';
import {
  Archive,
  ChevronRight,
  CircleAlert,
  History,
  Loader2,
  Lock,
  MessageSquare,
  MoreHorizontal,
  Share2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { useCollab } from '@/hooks/useCollab';
import { PresenceAvatars } from './PresenceAvatars';
import { EditorToolbar } from './EditorToolbar';
import { CommentPanel } from './CommentPanel';
import { VersionPanel, type VersionPreview } from './VersionPanel';
import VersionDiff from './VersionDiff';
import { ShareDialog } from './ShareDialog';
import {
  CommentHighlight,
  updateCommentDecorations,
  type CommentAnchor,
} from './CommentHighlight';
import { pushYEvent, observeYEvents } from '@/lib/yjs/events';
import { restoreYDocFromState } from '@/lib/yjs/diff';
import { decodeBase64 } from '@/lib/yjs/base64';
import { parseCommentAnchor } from '@/lib/yjs/commentAnchors';
import { cn, formatRelative } from '@/lib/utils';

interface PageEditorProps {
  page: {
    id: string;
    title: string;
    icon: string;
    parentId: string | null;
    updatedAt: string;
    workspace: { id: string; name: string; slug: string; icon: string };
    createdBy: { name: string; avatarColor: string };
  };
  ancestors: Array<{ id: string; title: string; icon: string }>;
  access: PageAccess;
  user: { id: string; name: string; email: string; avatarColor: string };
}

interface CommentDraft {
  anchor: string;
  quote: string;
}

export function PageEditor({ page, ancestors, access, user }: PageEditorProps) {
  const router = useRouter();
  const { ydoc, provider, status, synced, error, setTyping } = useCollab({
    pageId: page.id,
    user: { id: user.id, name: user.name, avatarColor: user.avatarColor },
    canEdit: access.canEdit,
  });

  const [title, setTitle] = useState(page.title);
  const [threads, setThreads] = useState<CommentThreadRecord[]>([]);
  const [versions, setVersions] = useState<NamedVersionSummary[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(true);
  const [versionsLoading, setVersionsLoading] = useState(true);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [draft, setDraft] = useState<CommentDraft | null>(null);
  const [preview, setPreview] = useState<VersionPreview | null>(null);
  const [titleSaving, setTitleSaving] = useState(false);
  const titleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const deletingRef = useRef(false);

  const refreshComments = useCallback(async () => {
    setCommentsLoading(true);
    try {
      const response = await fetch(`/api/pages/${page.id}/comments`, { cache: 'no-store' });
      if (response.ok) setThreads((await response.json()) as CommentThreadRecord[]);
    } catch {
      // transient network errors are recoverable on the next event
    } finally {
      setCommentsLoading(false);
    }
  }, [page.id]);

  const refreshVersions = useCallback(async () => {
    setVersionsLoading(true);
    try {
      const response = await fetch(`/api/pages/${page.id}/versions`, { cache: 'no-store' });
      if (response.ok) setVersions((await response.json()) as NamedVersionSummary[]);
    } catch {
      // transient network errors are recoverable on the next event
    } finally {
      setVersionsLoading(false);
    }
  }, [page.id]);

  useEffect(() => {
    void refreshComments();
    void refreshVersions();
  }, [refreshComments, refreshVersions]);

  useEffect(() => {
    return observeYEvents(ydoc, (event) => {
      if (event.type === 'comments') void refreshComments();
      else if (event.type === 'versions') void refreshVersions();
      else if (event.type === 'title' && event.title) setTitle(event.title);
      else if (event.type === 'page-updated') router.refresh();
    });
  }, [ydoc, refreshComments, refreshVersions, router]);

  const notifyComments = useCallback(() => {
    pushYEvent(ydoc, { type: 'comments', actorId: user.id });
    void refreshComments();
  }, [ydoc, user.id, refreshComments]);

  const notifyVersions = useCallback(() => {
    pushYEvent(ydoc, { type: 'versions', actorId: user.id });
    void refreshVersions();
  }, [ydoc, user.id, refreshVersions]);

  const saveTitle = useCallback(
    async (nextTitle: string) => {
      if (!access.canEdit) return;
      const clean = nextTitle.trim() || 'Untitled';
      setTitleSaving(true);
      try {
        const response = await fetch(`/api/pages/${page.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: clean }),
        });
        if (response.ok) {
          pushYEvent(ydoc, { type: 'title', title: clean, actorId: user.id });
          router.refresh();
        }
      } finally {
        setTitleSaving(false);
      }
    },
    [access.canEdit, page.id, ydoc, user.id, router]
  );

  const onTitleChange = (value: string) => {
    setTitle(value);
    if (!access.canEdit) return;
    if (titleTimer.current) clearTimeout(titleTimer.current);
    titleTimer.current = setTimeout(() => {
      void saveTitle(value);
    }, 650);
  };

  useEffect(() => {
    return () => {
      if (titleTimer.current) clearTimeout(titleTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!actionsOpen) return;
    const onMouseDown = (event: MouseEvent) => {
      if (!actionsRef.current?.contains(event.target as Node)) setActionsOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setActionsOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [actionsOpen]);

  const closeArchiveDialog = useCallback(() => {
    if (deleting) return;
    setArchiveOpen(false);
    setDeleteError(null);
  }, [deleting]);

  const archiveDocument = useCallback(async () => {
    if (!access.canManage || deletingRef.current) return;
    deletingRef.current = true;
    setDeleting(true);
    setDeleteError(null);
    try {
      const response = await fetch(`/api/pages/${page.id}`, { method: 'DELETE' });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setDeleteError(
          payload.error || 'Could not archive this document. Please try again.'
        );
        return;
      }
      setArchiveOpen(false);
      const destination = page.parentId
        ? `/w/${page.workspace.slug}/p/${page.parentId}`
        : `/w/${page.workspace.slug}`;
      router.push(destination);
      router.refresh();
    } catch {
      setDeleteError('Could not reach the server. Please try again.');
    } finally {
      deletingRef.current = false;
      setDeleting(false);
    }
  }, [access.canManage, page.id, page.parentId, page.workspace.slug, router]);

  const requestComment = useCallback((anchor: { from: number; to: number; quote: string }) => {
    setDraft({
      anchor: JSON.stringify({ from: anchor.from, to: anchor.to, quote: anchor.quote }),
      quote: anchor.quote,
    });
    setVersionsOpen(false);
    setCommentsOpen(true);
  }, []);

  const restoreVersion = useCallback(
    (version: VersionPreview) => {
      if (!access.canEdit) return;
      restoreYDocFromState(ydoc, decodeBase64(version.state));
      pushYEvent(ydoc, { type: 'versions', actorId: user.id });
      setPreview(null);
      void refreshVersions();
      router.refresh();
    },
    [access.canEdit, ydoc, user.id, refreshVersions, router]
  );

  const commentAnchors = useMemo<CommentAnchor[]>(
    () =>
      threads.map((thread) => {
        const parsed = parseCommentAnchor(thread.anchor);
        return {
          threadId: thread.id,
          from: parsed.from ?? 0,
          to: parsed.to ?? 0,
          quote: parsed.quote ?? thread.quote,
          resolved: thread.resolved,
          active: thread.id === activeThreadId,
        };
      }),
    [threads, activeThreadId]
  );

  const statusLabel =
    status === 'connected' ? 'Live' : status === 'connecting' ? 'Connecting' : 'Offline';

  return (
    <div className="relative flex h-full overflow-hidden bg-white dark:bg-notion-950">
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Document toolbar */}
        <header className="relative z-20 flex h-11 shrink-0 items-center justify-between gap-3 border-b border-notion-200 px-3 dark:border-notion-800">
          <nav className="flex min-w-0 items-center gap-1 text-[11px] text-notion-500 dark:text-notion-400">
            <span className="truncate font-medium text-notion-600 dark:text-notion-300">
              {page.workspace.icon} {page.workspace.name}
            </span>
            {ancestors.map((ancestor) => (
              <React.Fragment key={ancestor.id}>
                <ChevronRight className="h-3 w-3 shrink-0 text-notion-300 dark:text-notion-600" />
                <span className="max-w-[140px] truncate">{ancestor.title}</span>
              </React.Fragment>
            ))}
            <ChevronRight className="h-3 w-3 shrink-0 text-notion-300 dark:text-notion-600" />
            <span className="max-w-[180px] truncate font-medium text-notion-800 dark:text-notion-100">
              {title || 'Untitled'}
            </span>
          </nav>

          <div className="flex shrink-0 items-center gap-1.5">
            <span
              id="connection-status"
              className={cn(
                'hidden items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium sm:flex',
                status === 'connected' && 'text-emerald-600 dark:text-emerald-400',
                status === 'connecting' && 'text-amber-600 dark:text-amber-400',
                status === 'disconnected' && 'text-rose-600 dark:text-rose-400'
              )}
              title={synced ? 'Synced with collaborators' : statusLabel}
            >
              {status === 'disconnected' ? (
                <WifiOff className="h-3 w-3" />
              ) : (
                <Wifi className="h-3 w-3" />
              )}
              {statusLabel}
            </span>

            <PresenceAvatars provider={provider} currentUserId={user.id} />

            {!access.canEdit && (
              <span className="hidden items-center gap-1 rounded border border-notion-200 px-1.5 py-0.5 text-[10px] font-medium text-notion-500 md:flex dark:border-notion-700 dark:text-notion-400">
                <Lock className="h-2.5 w-2.5" />
                {access.canComment ? 'Comment only' : 'View only'}
              </span>
            )}

            <button
              type="button"
              id="btn-comment-sidebar"
              onClick={() => {
                setCommentsOpen((value) => !value);
                setVersionsOpen(false);
                setActionsOpen(false);
              }}
              className={cn(
                'flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium text-notion-500 transition hover:bg-notion-150 hover:text-notion-800 dark:text-notion-400 dark:hover:bg-notion-800 dark:hover:text-notion-100',
                commentsOpen && 'bg-notion-150 text-notion-800 dark:bg-notion-800 dark:text-notion-100'
              )}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Comments</span>
            </button>

            <button
              type="button"
              id="btn-version-history"
              onClick={() => {
                setVersionsOpen((value) => !value);
                setCommentsOpen(false);
                setActionsOpen(false);
              }}
              className={cn(
                'flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium text-notion-500 transition hover:bg-notion-150 hover:text-notion-800 dark:text-notion-400 dark:hover:bg-notion-800 dark:hover:text-notion-100',
                versionsOpen && 'bg-notion-150 text-notion-800 dark:bg-notion-800 dark:text-notion-100'
              )}
            >
              <History className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">History</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActionsOpen(false);
                setShareOpen(true);
              }}
              className="flex h-7 items-center gap-1 rounded-md bg-notion-800 px-2.5 text-[11px] font-semibold text-white transition hover:bg-notion-700 dark:bg-notion-100 dark:text-notion-900 dark:hover:bg-white"
            >
              <Share2 className="h-3.5 w-3.5" />
              Share
            </button>

            {access.canManage && (
              <div className="relative" ref={actionsRef}>
                <button
                  type="button"
                  id="btn-page-actions"
                  onClick={() => setActionsOpen((value) => !value)}
                  aria-label="Page actions"
                  aria-haspopup="menu"
                  aria-expanded={actionsOpen}
                  aria-controls="page-actions-menu"
                  className={cn(
                    'flex h-7 w-7 items-center justify-center rounded-md text-notion-500 transition hover:bg-notion-150 hover:text-notion-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 dark:text-notion-400 dark:hover:bg-notion-800 dark:hover:text-notion-100',
                    actionsOpen && 'bg-notion-150 text-notion-800 dark:bg-notion-800 dark:text-notion-100'
                  )}
                >
                  <MoreHorizontal className="h-4 w-4" />
                </button>

                {actionsOpen && (
                  <div
                    id="page-actions-menu"
                    role="menu"
                    aria-label="Page actions"
                    className="absolute right-0 top-full z-50 mt-1 w-52 overflow-hidden rounded-lg border border-notion-200 bg-white py-1 shadow-pop animate-fade-in dark:border-notion-700 dark:bg-notion-850"
                  >
                    <button
                      type="button"
                      id="btn-archive-document"
                      role="menuitem"
                      onClick={() => {
                        setActionsOpen(false);
                        setDeleteError(null);
                        setArchiveOpen(true);
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12px] text-rose-600 transition-colors hover:bg-rose-50 focus-visible:bg-rose-50 focus-visible:outline-none dark:text-rose-300 dark:hover:bg-rose-950/40 dark:focus-visible:bg-rose-950/40"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      Archive document
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </header>

        {error && (
          <div className="flex items-center justify-between gap-3 border-b border-rose-200 bg-rose-50 px-4 py-2 text-[12px] text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300">
            <span className="flex items-center gap-1.5">
              <CircleAlert className="h-3.5 w-3.5" /> {error}
            </span>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded border border-rose-300 px-2 py-0.5 text-[10px] font-semibold hover:bg-rose-100 dark:border-rose-800 dark:hover:bg-rose-950/50"
            >
              Retry
            </button>
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-[780px] px-6 pb-24 pt-10 sm:px-12">
            <div className="mb-1 flex items-center gap-2 text-[11px] text-notion-400">
              <span>Last edited {formatRelative(page.updatedAt)}</span>
              <span>·</span>
              <span>Created by {page.createdBy.name}</span>
              {titleSaving && <span className="text-accent">Saving title…</span>}
            </div>

            <div className="mb-2 flex items-start gap-3">
              <span className="mt-1 select-none text-[40px] leading-none">{page.icon}</span>
              <input
                value={title}
                onChange={(event) => onTitleChange(event.target.value)}
                onBlur={() => {
                  if (titleTimer.current) clearTimeout(titleTimer.current);
                  void saveTitle(title);
                }}
                readOnly={!access.canEdit}
                placeholder="Untitled"
                aria-label="Page title"
                className="min-w-0 flex-1 resize-none bg-transparent text-[40px] font-bold leading-[1.15] tracking-[-0.035em] text-notion-900 outline-none placeholder:text-notion-300 read-only:cursor-default dark:text-notion-50 dark:placeholder:text-notion-700"
              />
            </div>

            {provider ? (
              <CollaborativeCanvas
                key={page.id}
                ydoc={ydoc}
                provider={provider}
                user={user}
                canEdit={access.canEdit}
                canComment={access.canComment}
                commentAnchors={commentAnchors}
                activeThreadId={activeThreadId}
                onTyping={setTyping}
                onRequestComment={requestComment}
                onSelectThread={(threadId) => {
                  setActiveThreadId(threadId);
                  if (threadId) setCommentsOpen(true);
                }}
              />
            ) : (
              <div className="space-y-3 pt-4">
                {[92, 100, 86, 94, 72].map((width, index) => (
                  <div
                    key={index}
                    className="h-3.5 animate-pulse rounded bg-notion-100 dark:bg-notion-800"
                    style={{ width: `${width}%` }}
                  />
                ))}
                <p className="pt-2 text-[12px] text-notion-400">
                  {error ? 'Reconnect to start editing.' : 'Connecting to the live document…'}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {(commentsOpen || versionsOpen) && (
        <div className="absolute inset-y-0 right-0 z-30 flex shadow-xl lg:static lg:z-auto lg:shadow-none">
          {commentsOpen && (
            <CommentPanel
              pageId={page.id}
              threads={threads}
              loading={commentsLoading}
              canComment={access.canComment}
              canManage={access.canManage}
              currentUserId={user.id}
              activeThreadId={activeThreadId}
              draft={draft}
              onSelectThread={setActiveThreadId}
              onClearDraft={() => setDraft(null)}
              onChanged={notifyComments}
              onClose={() => setCommentsOpen(false)}
            />
          )}
          {versionsOpen && (
            <VersionPanel
              pageId={page.id}
              ydoc={ydoc}
              versions={versions}
              loading={versionsLoading}
              canEdit={access.canEdit}
              onChanged={notifyVersions}
              onPreview={(version) => setPreview(version)}
              onClose={() => setVersionsOpen(false)}
            />
          )}
        </div>
      )}

      <ShareDialog
        pageId={page.id}
        pageTitle={title || 'Untitled'}
        open={shareOpen}
        onClose={() => setShareOpen(false)}
      />

      {access.canManage && (
        <Modal
          open={archiveOpen}
          onClose={closeArchiveDialog}
          title="Archive this document?"
          description={`Archive “${title || 'Untitled'}”? This removes it from the workspace, sidebar and dashboard.`}
          className="max-w-md"
          footer={
            <>
              <button
                type="button"
                id="btn-cancel-archive"
                onClick={closeArchiveDialog}
                disabled={deleting}
                className="rounded-md px-3 py-1.5 text-[13px] font-medium text-notion-600 transition hover:bg-notion-100 disabled:opacity-50 dark:text-notion-300 dark:hover:bg-notion-800"
              >
                Cancel
              </button>
              <button
                type="button"
                id="btn-confirm-archive"
                onClick={() => void archiveDocument()}
                disabled={deleting}
                className="inline-flex items-center gap-1.5 rounded-md bg-rose-600 px-3.5 py-1.5 text-[13px] font-semibold text-white transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {deleting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Archive className="h-3.5 w-3.5" />
                )}
                {deleting ? 'Archiving…' : 'Archive document'}
              </button>
            </>
          }
        >
          <div className="space-y-3 text-[13px] leading-5 text-notion-600 dark:text-notion-300">
            <p>
              The page will no longer be visible or editable for anyone with access. Archiving
              this page also archives all of its descendant (nested) pages, and none of them will
              appear in the page tree or dashboard.
            </p>
            <p className="text-notion-500 dark:text-notion-400">
              This is a soft archive: the data is hidden rather than permanently deleted from the
              database.
            </p>
            {deleteError && (
              <p
                id="archive-error"
                role="alert"
                className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] leading-5 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
              >
                {deleteError}
              </p>
            )}
          </div>
        </Modal>
      )}

      <VersionDiff
        open={Boolean(preview)}
        currentYdoc={ydoc}
        version={preview}
        canEdit={access.canEdit}
        onRestore={restoreVersion}
        onClose={() => setPreview(null)}
      />
    </div>
  );
}

interface CollaborativeCanvasProps {
  ydoc: Y.Doc;
  provider: WebsocketProvider;
  user: { id: string; name: string; email: string; avatarColor: string };
  canEdit: boolean;
  canComment: boolean;
  commentAnchors: CommentAnchor[];
  activeThreadId: string | null;
  onTyping: (typing: boolean) => void;
  onRequestComment: (anchor: { from: number; to: number; quote: string }) => void;
  onSelectThread: (threadId: string | null) => void;
}

function CollaborativeCanvas({
  ydoc,
  provider,
  canEdit,
  user,
  canComment,
  commentAnchors,
  activeThreadId,
  onTyping,
  onRequestComment,
  onSelectThread,
}: CollaborativeCanvasProps) {
  const editor = useEditor(
    {
      editable: canEdit,
      extensions: [
        StarterKit.configure({
          history: false,
          heading: { levels: [1, 2, 3] },
        }),
        Underline,
        Placeholder.configure({
          placeholder: canEdit
            ? 'Start writing, or press “/” for ideas…'
            : 'This page has no content yet.',
        }),
        Collaboration.configure({ document: ydoc }),
        CollaborationCursor.configure({
          provider,
          user: { name: user.name, color: user.avatarColor },
        }),
        CommentHighlight,
      ],
      editorProps: {
        attributes: {
          class: 'notion-prose focus:outline-none',
          spellcheck: 'true',
        },
      },
      onUpdate: () => onTyping(true),
    },
    [ydoc, provider, canEdit, user.name, user.avatarColor]
  );

  useEffect(() => {
    if (!editor) return;
    editor.setEditable(canEdit);
  }, [editor, canEdit]);

  useEffect(() => {
    if (!editor) return;
    updateCommentDecorations(editor, commentAnchors);
  }, [editor, commentAnchors]);

  useEffect(() => {
    if (!editor || !activeThreadId) return;
    const element = document.querySelector(
      `[data-thread-id="${activeThreadId.replace(/"/g, '\\"')}"]`
    );
    element?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [editor, activeThreadId]);

  const requestComment = () => {
    if (!editor || !canComment) return;
    const { from, to } = editor.state.selection;
    if (from === to) return;
    const quote = editor.state.doc.textBetween(from, to, ' ').trim().slice(0, 500);
    onRequestComment({ from, to, quote });
  };

  return (
    <>
      <div className="sticky top-0 z-10 -mx-2 mb-5 bg-white/90 py-2 backdrop-blur dark:bg-notion-950/90">
        <EditorToolbar
          editor={editor}
          canEdit={canEdit}
          canComment={canComment}
          onComment={requestComment}
          onCommentMouseDown={(event) => event.preventDefault()}
        />
      </div>

      <div
        className="notion-editor"
        onClick={(event) => {
          const target = (event.target as HTMLElement).closest('[data-thread-id]');
          if (target) {
            onSelectThread(target.getAttribute('data-thread-id'));
          }
        }}
      >
        <EditorContent editor={editor} />
      </div>
    </>
  );
}
