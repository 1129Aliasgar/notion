'use client';

import React, { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Upload } from 'lucide-react';
import { cn } from '@/lib/utils';
import { validateImportFile } from '@/lib/import-file';

interface ImportFileButtonProps {
  workspaceId: string;
  workspaceSlug: string;
  placement?: 'sidebar' | 'toolbar';
  className?: string;
}

export function ImportFileButton({
  workspaceId,
  workspaceSlug,
  placement = 'sidebar',
  className,
}: ImportFileButtonProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const prefix = placement === 'toolbar' ? 'home' : 'sidebar';
  const buttonId = `btn-import-file-${prefix}`;
  const inputId = `import-file-input-${prefix}`;

  const importFile = async (file: File) => {
    setError(null);

    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(await file.arrayBuffer());
    } catch {
      setError('Could not read the selected file. Please try again.');
      return;
    }

    const validation = validateImportFile({
      name: file.name,
      type: file.type,
      size: file.size,
      bytes,
    });
    if (!validation.ok) {
      setError(validation.error);
      return;
    }

    setLoading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const response = await fetch(`/api/workspaces/${workspaceId}/import`, {
        method: 'POST',
        body: form,
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(payload.error || 'Could not import the document. Please try again.');
        return;
      }
      router.push(`/w/${workspaceSlug}/p/${payload.id}`);
      router.refresh();
    } catch {
      setError('Could not reach the server. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) void importFile(file);
  };

  return (
    <div className={cn(placement === 'toolbar' && 'flex flex-col items-end gap-1', className)}>
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept=".txt,.md,text/plain,text/markdown"
        onChange={handleChange}
        className="sr-only"
        aria-label="Import a .txt or .md file"
      />
      <button
        type="button"
        id={buttonId}
        onClick={() => inputRef.current?.click()}
        disabled={loading}
        className={cn(
          placement === 'toolbar'
            ? 'inline-flex items-center gap-1.5 rounded-md border border-notion-200 bg-white px-3.5 py-2 text-[13px] font-semibold text-notion-700 transition hover:border-notion-300 hover:bg-notion-50 disabled:opacity-60 dark:border-notion-700 dark:bg-notion-900 dark:text-notion-200 dark:hover:border-notion-600 dark:hover:bg-notion-800'
            : 'flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-[12px] font-medium text-notion-500 transition hover:bg-notion-150 hover:text-notion-800 disabled:opacity-50 dark:text-notion-400 dark:hover:bg-notion-800 dark:hover:text-notion-100'
        )}
      >
        {loading ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <Upload className="h-3.5 w-3.5" />
        )}
        {placement === 'toolbar' ? 'Import file' : 'Import .txt / .md'}
      </button>
      {error && (
        <p
          id={`import-error-${prefix}`}
          data-testid={`import-error-${prefix}`}
          role="alert"
          className={cn(
            'rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] leading-4 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300',
            placement === 'toolbar' ? 'max-w-[280px]' : 'mt-1 w-full'
          )}
        >
          {error}
        </p>
      )}
    </div>
  );
}
