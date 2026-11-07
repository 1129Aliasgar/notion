'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Plus } from 'lucide-react';

interface NewPageButtonProps {
  workspaceId: string;
  workspaceSlug: string;
  parentId?: string | null;
  label?: string;
  className?: string;
}

export function NewPageButton({
  workspaceId,
  workspaceSlug,
  parentId = null,
  label = 'New page',
  className,
}: NewPageButtonProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  const create = async () => {
    if (loading) return;
    setLoading(true);
    try {
      const response = await fetch(`/api/workspaces/${workspaceId}/pages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ parentId }),
      });
      if (!response.ok) return;
      const page = await response.json();
      router.push(`/w/${workspaceSlug}/p/${page.id}`);
      router.refresh();
    } finally {
      setLoading(false);
    }
  };

  return (
    <button
      type="button"
      onClick={create}
      disabled={loading}
      className={
        className ||
        'inline-flex items-center gap-1.5 rounded-md bg-notion-900 px-3.5 py-2 text-[13px] font-semibold text-white transition hover:bg-notion-800 disabled:opacity-60 dark:bg-white dark:text-notion-950 dark:hover:bg-notion-100'
      }
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
      {label}
    </button>
  );
}
