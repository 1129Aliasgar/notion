'use client';

import React, { useState } from 'react';
import * as Y from 'yjs';
import type { NamedVersionSummary } from '@notion/shared';
import { Clock3, Eye, GitCompare, History, Loader2, Save, X } from 'lucide-react';
import { Avatar } from '@/components/ui/Avatar';
import { encodeBase64 } from '@/lib/yjs/base64';
import { formatDateTime } from '@/lib/utils';

export interface VersionPreview {
  id: string;
  name: string;
  createdAt: string;
  state: string;
}

interface VersionPanelProps {
  pageId: string;
  ydoc: Y.Doc;
  versions: NamedVersionSummary[];
  loading: boolean;
  canEdit: boolean;
  onChanged: () => void;
  onPreview: (version: VersionPreview) => void;
  onClose: () => void;
}

export function VersionPanel({
  pageId,
  ydoc,
  versions,
  loading,
  canEdit,
  onChanged,
  onPreview,
  onClose,
}: VersionPanelProps) {
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [previewing, setPreviewing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const saveVersion = async () => {
    const trimmed = name.trim();
    if (!trimmed || saving) return;

    setSaving(true);
    setError(null);
    try {
      const state = encodeBase64(Y.encodeStateAsUpdate(ydoc));
      const response = await fetch(`/api/pages/${pageId}/versions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmed, state }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        setError(data.error || 'Could not save this version');
        return;
      }

      setName('');
      onChanged();
    } finally {
      setSaving(false);
    }
  };

  const preview = async (version: NamedVersionSummary) => {
    setPreviewing(version.id);
    setError(null);
    try {
      const response = await fetch(`/api/pages/${pageId}/versions/${version.id}`);
      if (!response.ok) {
        setError('Could not load that version');
        return;
      }
      const data = (await response.json()) as VersionPreview;
      onPreview(data);
    } finally {
      setPreviewing(null);
    }
  };

  return (
    <aside
      id="version-history-sidebar"
      className="flex h-full w-[300px] shrink-0 flex-col border-l border-notion-200 bg-notion-50 dark:border-notion-800 dark:bg-notion-900"
    >
      <header className="flex h-11 shrink-0 items-center justify-between border-b border-notion-200 px-3 dark:border-notion-800">
        <div className="flex items-center gap-1.5">
          <History className="h-4 w-4 text-notion-500 dark:text-notion-400" />
          <h2 className="text-[12px] font-semibold text-notion-800 dark:text-notion-100">
            Version history
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md p-1 text-notion-400 transition hover:bg-notion-150 hover:text-notion-700 dark:hover:bg-notion-800 dark:hover:text-notion-200"
          aria-label="Close version history"
        >
          <X className="h-4 w-4" />
        </button>
      </header>

      {canEdit && (
        <div className="border-b border-notion-200 p-2.5 dark:border-notion-800">
          <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-notion-400">
            Name current version
          </label>
          <div className="flex gap-1.5">
            <input
              id="named-version-input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  void saveVersion();
                }
              }}
              placeholder="e.g. Draft 1"
              maxLength={120}
              className="min-w-0 flex-1 rounded-md border border-notion-200 bg-white px-2 py-1.5 text-[12px] text-notion-800 outline-none transition focus:border-accent/50 focus:ring-2 focus:ring-accent/10 dark:border-notion-700 dark:bg-notion-900 dark:text-notion-100"
            />
            <button
              id="btn-save-version"
              type="button"
              onClick={() => void saveVersion()}
              disabled={!name.trim() || saving}
              className="flex h-8 w-8 items-center justify-center rounded-md bg-accent text-white transition hover:bg-accent/90 disabled:opacity-40"
              title="Save version"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            </button>
          </div>
          <p className="mt-1 text-[10px] leading-4 text-notion-400">
            Snapshots are stored in PostgreSQL and deduplicated by SHA-256.
          </p>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto p-2.5">
        {error && (
          <p className="mb-2 rounded-md bg-rose-50 px-2 py-1.5 text-[11px] text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
            {error}
          </p>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-8 text-notion-400">
            <Loader2 className="h-4 w-4 animate-spin" />
          </div>
        ) : versions.length === 0 ? (
          <div className="px-2 py-8 text-center">
            <span className="text-xl">🕘</span>
            <p className="mt-2 text-[12px] font-medium text-notion-600 dark:text-notion-300">
              No named versions yet
            </p>
            <p className="mt-1 text-[11px] leading-4 text-notion-400">
              {canEdit
                ? 'Save a named checkpoint before a big edit so you can compare or restore it later.'
                : 'Editors can save checkpoints of this page.'}
            </p>
          </div>
        ) : (
          <div className="space-y-1.5">
            {versions.map((version) => (
              <div
                key={version.id}
                className="rounded-lg border border-notion-200 bg-white p-2.5 transition hover:border-notion-300 dark:border-notion-800 dark:bg-notion-850 dark:hover:border-notion-700"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[12px] font-semibold text-notion-800 dark:text-notion-100">
                      {version.name}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1 text-[10px] text-notion-400">
                      <Clock3 className="h-2.5 w-2.5" />
                      {formatDateTime(version.createdAt)}
                    </p>
                  </div>
                  <Avatar
                    name={version.createdBy.name}
                    color={version.createdBy.avatarColor}
                    size="xs"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => void preview(version)}
                  disabled={previewing === version.id}
                  className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-md border border-notion-200 px-2 py-1 text-[10px] font-medium text-notion-600 transition hover:bg-notion-100 hover:text-notion-900 disabled:opacity-50 dark:border-notion-700 dark:text-notion-300 dark:hover:bg-notion-800 dark:hover:text-notion-50"
                >
                  {previewing === version.id ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <GitCompare className="h-3 w-3" />
                  )}
                  Compare with current
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <footer className="border-t border-notion-200 px-3 py-2 text-[10px] leading-4 text-notion-400 dark:border-notion-800">
        <span className="flex items-center gap-1">
          <Eye className="h-2.5 w-2.5" /> Comparing is read-only. Restoring records a new snapshot.
        </span>
      </footer>
    </aside>
  );
}
