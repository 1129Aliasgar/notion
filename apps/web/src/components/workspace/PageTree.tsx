'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ChevronRight, FileText, Loader2, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface PageTreeNodeData {
  id: string;
  title: string;
  icon: string;
  parentId: string | null;
  position: number;
  updatedAt: string;
  children: PageTreeNodeData[];
}

interface PageTreeProps {
  workspaceId: string;
  workspaceSlug: string;
  pages: PageTreeNodeData[];
  canEdit: boolean;
}

function collectParentIds(nodes: PageTreeNodeData[], trail: string[] = []): string[] {
  return nodes.flatMap((node) => [
    ...trail,
    ...collectParentIds(node.children, [...trail, node.id]),
  ]);
}

function findAncestors(nodes: PageTreeNodeData[], targetId: string, trail: string[] = []): string[] | null {
  for (const node of nodes) {
    if (node.id === targetId) return trail;
    const found = findAncestors(node.children, targetId, [...trail, node.id]);
    if (found) return found;
  }
  return null;
}

export function PageTree({ workspaceId, workspaceSlug, pages, canEdit }: PageTreeProps) {
  const pathname = usePathname();
  const router = useRouter();
  const activeId = pathname.split('/p/')[1]?.split('/')[0] ?? null;
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(collectParentIds(pages)));
  const [creatingUnder, setCreatingUnder] = useState<string | null>(null);

  useEffect(() => {
    if (!activeId) return;
    const ancestors = findAncestors(pages, activeId);
    if (ancestors && ancestors.length > 0) {
      setExpanded((current) => new Set([...current, ...ancestors]));
    }
  }, [activeId, pages]);

  const toggle = (id: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const createChild = async (parentId: string) => {
    if (!canEdit || creatingUnder) return;
    setCreatingUnder(parentId);
    try {
      const response = await fetch(`/api/workspaces/${workspaceId}/pages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ parentId }),
      });
      if (!response.ok) return;
      const page = await response.json();
      setExpanded((current) => new Set([...current, parentId]));
      router.push(`/w/${workspaceSlug}/p/${page.id}`);
      router.refresh();
    } finally {
      setCreatingUnder(null);
    }
  };

  if (pages.length === 0) {
    return (
      <p className="px-2 py-4 text-[12px] leading-5 text-notion-400 dark:text-notion-500">
        No pages yet. Create one to start writing.
      </p>
    );
  }

  const renderNodes = (nodes: PageTreeNodeData[], depth: number) =>
    nodes.map((node) => {
      const isActive = activeId === node.id;
      const hasChildren = node.children.length > 0;
      const isOpen = expanded.has(node.id);

      return (
        <div key={node.id}>
          <div
            className={cn(
              'group relative flex items-center rounded-md pr-1 transition-colors',
              isActive
                ? 'bg-notion-200/80 text-notion-900 dark:bg-notion-800 dark:text-notion-50'
                : 'text-notion-600 hover:bg-notion-150 dark:text-notion-300 dark:hover:bg-notion-800/70'
            )}
            style={{ paddingLeft: `${depth * 14 + 2}px` }}
          >
            <button
              type="button"
              onClick={() => hasChildren && toggle(node.id)}
              className={cn(
                'flex h-6 w-5 shrink-0 items-center justify-center rounded text-notion-400 transition hover:bg-notion-200 dark:hover:bg-notion-700',
                !hasChildren && 'invisible'
              )}
              aria-label={isOpen ? 'Collapse page' : 'Expand page'}
            >
              <ChevronRight
                className={cn('h-3.5 w-3.5 transition-transform', isOpen && 'rotate-90')}
              />
            </button>

            <Link
              href={`/w/${workspaceSlug}/p/${node.id}`}
              className="flex min-w-0 flex-1 items-center gap-1.5 py-[5px] pr-1 text-[13px]"
            >
              <span className="w-4 shrink-0 text-center text-[13px] leading-none">
                {node.icon || '📄'}
              </span>
              <span className="truncate">{node.title || 'Untitled'}</span>
            </Link>

            {canEdit && (
              <button
                type="button"
                onClick={() => createChild(node.id)}
                className="hidden h-5 w-5 shrink-0 items-center justify-center rounded text-notion-400 hover:bg-notion-200 hover:text-notion-700 group-hover:flex dark:hover:bg-notion-700 dark:hover:text-notion-100"
                title="Add a page inside"
              >
                {creatingUnder === node.id ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Plus className="h-3 w-3" />
                )}
              </button>
            )}
          </div>

          {hasChildren && isOpen && renderNodes(node.children, depth + 1)}
        </div>
      );
    });

  return <div className="space-y-0.5">{renderNodes(pages, 0)}</div>;
}
