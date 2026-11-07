'use client';

import React, { useEffect, useMemo } from 'react';
import * as Y from 'yjs';
import {
  computeWordDiff,
  createYDocFromState,
  extractTextFromYDoc,
  generateDiffHtml,
} from '@/lib/yjs/diff';
import { formatDateTime } from '@/lib/utils';
import { GitCompare, RotateCcw, X } from 'lucide-react';
import type { VersionPreview } from './VersionPanel';

interface VersionDiffProps {
  open: boolean;
  currentYdoc: Y.Doc;
  version: VersionPreview | null;
  canEdit: boolean;
  onRestore: (version: VersionPreview) => void;
  onClose: () => void;
}

export default function VersionDiff({
  open,
  currentYdoc,
  version,
  canEdit,
  onRestore,
  onClose,
}: VersionDiffProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const { diffHtml, added, removed } = useMemo(() => {
    if (!version) return { diffHtml: '', added: 0, removed: 0 };

    const pastDoc = createYDocFromState(version.state);
    try {
      const pastText = extractTextFromYDoc(pastDoc);
      const currentText = extractTextFromYDoc(currentYdoc);
      const segments = computeWordDiff(pastText, currentText);

      let addedCount = 0;
      let removedCount = 0;
      segments.forEach((segment) => {
        if (segment.type === 'added' && segment.value.trim()) addedCount += 1;
        if (segment.type === 'removed' && segment.value.trim()) removedCount += 1;
      });

      return {
        diffHtml: generateDiffHtml(pastText, currentText),
        added: addedCount,
        removed: removedCount,
      };
    } finally {
      pastDoc.destroy();
    }
  }, [version, currentYdoc]);

  if (!open || !version) return null;

  return (
    <div
      id="version-diff-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px] animate-fade-in sm:p-6"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-notion-200 bg-white shadow-pop dark:border-notion-800 dark:bg-notion-900">
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-notion-200 bg-notion-50 px-4 py-3 dark:border-notion-800 dark:bg-notion-850">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <GitCompare className="h-4 w-4 text-accent dark:text-accent-dark" />
              <h2 className="truncate text-[14px] font-semibold text-notion-900 dark:text-notion-50">
                {version.name}
              </h2>
            </div>
            <p className="mt-0.5 text-[11px] text-notion-500 dark:text-notion-400">
              Saved {formatDateTime(version.createdAt)} · comparing with the live document
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span className="rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
              +{added} added
            </span>
            <span className="rounded border border-rose-300 bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
              −{removed} removed
            </span>
            {canEdit && (
              <button
                id="btn-restore-version"
                type="button"
                onClick={() => onRestore(version)}
                className="flex items-center gap-1.5 rounded-md bg-accent px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-accent/90"
              >
                <RotateCcw className="h-3 w-3" />
                Restore
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1.5 text-notion-400 transition hover:bg-notion-150 hover:text-notion-700 dark:hover:bg-notion-800 dark:hover:text-notion-200"
              aria-label="Close diff"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto bg-white p-6 dark:bg-notion-900">
          <div className="mx-auto max-w-2xl rounded-lg border border-notion-150 bg-notion-50/60 p-5 shadow-inner dark:border-notion-800 dark:bg-notion-950/60">
            <div id="diff-rendered-content" dangerouslySetInnerHTML={{ __html: diffHtml }} />
          </div>
        </div>

        <footer className="flex shrink-0 items-center justify-between border-t border-notion-200 bg-notion-50 px-4 py-2.5 text-[10px] text-notion-400 dark:border-notion-800 dark:bg-notion-850">
          <span>Restoring is non-destructive: it writes a new collaborative update.</span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-notion-200 px-2.5 py-1 text-[11px] font-medium text-notion-600 transition hover:bg-notion-100 dark:border-notion-700 dark:text-notion-300 dark:hover:bg-notion-800"
          >
            Close
          </button>
        </footer>
      </div>
    </div>
  );
}
