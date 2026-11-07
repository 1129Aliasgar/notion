'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Plus } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/utils';

const ICONS = ['🗂️', '🚀', '🧠', '📚', '🎨', '🛠️', '🌱', '🏔️', '💡', '🔭'];

interface CreateWorkspaceDialogProps {
  compact?: boolean;
  label?: string;
}

export function CreateWorkspaceDialog({ compact, label = 'New workspace' }: CreateWorkspaceDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('🗂️');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    setLoading(true);
    setError(null);

    const response = await fetch('/api/workspaces', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: name.trim(), icon }),
    });

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      setError(data.error || 'Could not create workspace');
      setLoading(false);
      return;
    }

    const workspace = await response.json();
    setOpen(false);
    setName('');
    setLoading(false);
    router.push(`/w/${workspace.slug}`);
    router.refresh();
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          'inline-flex items-center gap-1.5 rounded-md bg-notion-900 font-semibold text-white transition hover:bg-notion-800 dark:bg-white dark:text-notion-950 dark:hover:bg-notion-100',
          compact ? 'px-2 py-1 text-[12px]' : 'px-3.5 py-2 text-[13px]'
        )}
      >
        <Plus className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
        {label}
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Create a workspace"
        description="Workspaces group pages, members and permissions together."
        footer={
          <>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-md px-3 py-1.5 text-[13px] font-medium text-notion-600 transition hover:bg-notion-100 dark:text-notion-300 dark:hover:bg-notion-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="create-workspace-form"
              disabled={loading || !name.trim()}
              className="inline-flex items-center gap-1.5 rounded-md bg-notion-900 px-3.5 py-1.5 text-[13px] font-semibold text-white transition hover:bg-notion-800 disabled:opacity-50 dark:bg-white dark:text-notion-950"
            >
              {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Create
            </button>
          </>
        }
      >
        <form id="create-workspace-form" onSubmit={submit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-[12px] font-medium text-notion-600 dark:text-notion-300">
              Workspace name
            </label>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Product Studio"
              autoFocus
              className="w-full rounded-lg border border-notion-200 bg-white px-3 py-2 text-[13px] outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 dark:border-notion-800 dark:bg-notion-900 dark:text-notion-50 dark:focus:ring-indigo-950"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-[12px] font-medium text-notion-600 dark:text-notion-300">
              Icon
            </label>
            <div className="flex flex-wrap gap-1.5">
              {ICONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setIcon(option)}
                  className={cn(
                    'flex h-9 w-9 items-center justify-center rounded-lg border text-lg transition',
                    icon === option
                      ? 'border-indigo-400 bg-indigo-50 dark:border-indigo-500 dark:bg-indigo-950/50'
                      : 'border-notion-200 hover:bg-notion-100 dark:border-notion-800 dark:hover:bg-notion-800'
                  )}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <p className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
              {error}
            </p>
          )}
        </form>
      </Modal>
    </>
  );
}
