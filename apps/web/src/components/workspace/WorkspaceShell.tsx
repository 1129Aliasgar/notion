'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  ChevronsUpDown,
  LayoutGrid,
  Loader2,
  Menu,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { PageTree, type PageTreeNodeData } from './PageTree';
import { CreateWorkspaceDialog } from './CreateWorkspaceDialog';
import { ImportFileButton } from './ImportFileButton';
import { UserMenu } from '@/components/UserMenu';
import { cn, formatRelative } from '@/lib/utils';

interface WorkspaceShellProps {
  workspace: { id: string; name: string; slug: string; icon: string };
  workspaces: Array<{ id: string; name: string; slug: string; icon: string; role: string }>;
  pages: PageTreeNodeData[];
  user: { id: string; name: string; email: string; avatarColor: string };
  canCreate: boolean;
  children: React.ReactNode;
}

interface SearchResult {
  id: string;
  title: string;
  icon: string;
  workspaceName: string;
  workspaceIcon: string;
  href: string;
  updatedAt: string;
}

export function WorkspaceShell({
  workspace,
  workspaces,
  pages,
  user,
  canCreate,
  children,
}: WorkspaceShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [creatingPage, setCreatingPage] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);
  const switcherRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (!switcherRef.current?.contains(event.target as Node)) setSwitcherOpen(false);
      if (!searchRef.current?.contains(event.target as Node)) setResults([]);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setSearching(false);
      return;
    }

    const controller = new AbortController();
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}`, {
          signal: controller.signal,
        });
        if (response.ok) setResults(await response.json());
      } catch {
        // aborted or offline
      } finally {
        setSearching(false);
      }
    }, 180);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const createPage = async (parentId: string | null = null) => {
    if (!canCreate || creatingPage) return;
    setCreatingPage(true);
    try {
      const response = await fetch(`/api/workspaces/${workspace.id}/pages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ parentId }),
      });
      if (!response.ok) return;
      const page = await response.json();
      router.push(`/w/${workspace.slug}/p/${page.id}`);
      router.refresh();
    } finally {
      setCreatingPage(false);
    }
  };

  return (
    <div className="flex h-screen overflow-hidden bg-notion-50 dark:bg-notion-950">
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/30 md:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex w-[262px] flex-col border-r border-notion-200 bg-notion-100 transition-transform duration-200 dark:border-notion-800 dark:bg-notion-900 md:static md:translate-x-0',
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <div className="p-2.5">
          {/* Workspace switcher */}
          <div className="relative" ref={switcherRef}>
            <button
              type="button"
              onClick={() => setSwitcherOpen((value) => !value)}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition hover:bg-notion-150 dark:hover:bg-notion-800"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-white text-[13px] shadow-sm dark:bg-notion-800">
                {workspace.icon}
              </span>
              <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-notion-800 dark:text-notion-100">
                {workspace.name}
              </span>
              <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-notion-400" />
            </button>

            {switcherOpen && (
              <div className="absolute left-0 right-0 top-full z-50 mt-1 overflow-hidden rounded-lg border border-notion-200 bg-white py-1 shadow-pop animate-fade-in dark:border-notion-700 dark:bg-notion-850">
                <p className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-notion-400">
                  Workspaces
                </p>
                {workspaces.map((item) => (
                  <Link
                    key={item.id}
                    href={`/w/${item.slug}`}
                    onClick={() => setSwitcherOpen(false)}
                    className={cn(
                      'flex items-center gap-2 px-3 py-1.5 text-[13px] transition hover:bg-notion-100 dark:hover:bg-notion-800',
                      item.id === workspace.id
                        ? 'font-semibold text-notion-900 dark:text-notion-50'
                        : 'text-notion-600 dark:text-notion-300'
                    )}
                  >
                    <span>{item.icon}</span>
                    <span className="truncate">{item.name}</span>
                  </Link>
                ))}
                <div className="my-1 h-px bg-notion-150 dark:bg-notion-800" />
                <Link
                  href="/workspaces"
                  onClick={() => setSwitcherOpen(false)}
                  className="flex items-center gap-2 px-3 py-1.5 text-[13px] text-notion-600 transition hover:bg-notion-100 dark:text-notion-300 dark:hover:bg-notion-800"
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  All workspaces
                </Link>
                <div className="px-2 pt-1">
                  <CreateWorkspaceDialog compact label="Create workspace" />
                </div>
              </div>
            )}
          </div>

          {/* Search */}
          <div className="relative mt-2" ref={searchRef}>
            <div className="flex items-center gap-1.5 rounded-md border border-notion-200/80 bg-white/70 px-2 py-1.5 dark:border-notion-800 dark:bg-notion-850/70">
              <Search className="h-3.5 w-3.5 shrink-0 text-notion-400" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search pages"
                className="min-w-0 flex-1 bg-transparent text-[12px] text-notion-800 outline-none placeholder:text-notion-400 dark:text-notion-100"
              />
              {searching && <Loader2 className="h-3 w-3 animate-spin text-notion-400" />}
              {query && !searching && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="text-notion-400 hover:text-notion-700 dark:hover:text-notion-200"
                  aria-label="Clear search"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            {query.trim() && (
              <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-80 overflow-y-auto rounded-lg border border-notion-200 bg-white py-1 shadow-pop animate-fade-in dark:border-notion-700 dark:bg-notion-850">
                {results.length === 0 ? (
                  <p className="px-3 py-3 text-[12px] text-notion-400">
                    {searching ? 'Searching…' : 'No pages found'}
                  </p>
                ) : (
                  results.map((result) => (
                    <Link
                      key={result.id}
                      href={result.href}
                      onClick={() => {
                        setQuery('');
                        setResults([]);
                      }}
                      className="flex items-start gap-2 px-3 py-2 transition hover:bg-notion-100 dark:hover:bg-notion-800"
                    >
                      <span className="mt-0.5 text-[13px]">{result.icon}</span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12px] font-medium text-notion-800 dark:text-notion-100">
                          {result.title}
                        </p>
                        <p className="truncate text-[10px] text-notion-400">
                          {result.workspaceIcon} {result.workspaceName} · {formatRelative(result.updatedAt)}
                        </p>
                      </div>
                    </Link>
                  ))
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => createPage(null)}
            disabled={!canCreate || creatingPage}
            className="mt-2 flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-[12px] font-medium text-notion-500 transition hover:bg-notion-150 hover:text-notion-800 disabled:opacity-50 dark:text-notion-400 dark:hover:bg-notion-800 dark:hover:text-notion-100"
          >
            {creatingPage ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
            New page
          </button>

          {canCreate && (
            <ImportFileButton
              workspaceId={workspace.id}
              workspaceSlug={workspace.slug}
              placement="sidebar"
            />
          )}
        </div>

        {/* Page tree */}
        <div className="flex-1 overflow-y-auto px-2 pb-4">
          <div className="flex items-center justify-between px-2 py-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-notion-400">
              Pages
            </span>
          </div>
          <PageTree
            workspaceId={workspace.id}
            workspaceSlug={workspace.slug}
            pages={pages}
            canEdit={canCreate}
          />
        </div>

        <div className="border-t border-notion-200 p-2 dark:border-notion-800">
          <UserMenu user={user} />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-12 shrink-0 items-center gap-2 border-b border-notion-200 bg-notion-100 px-3 dark:border-notion-800 dark:bg-notion-900 md:hidden">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="rounded-md p-1.5 text-notion-500 hover:bg-notion-150 dark:text-notion-300 dark:hover:bg-notion-800"
            aria-label="Open sidebar"
          >
            <Menu className="h-4 w-4" />
          </button>
          <span className="text-[13px] font-semibold text-notion-800 dark:text-notion-100">
            {workspace.icon} {workspace.name}
          </span>
        </div>

        <main className="min-h-0 flex-1 overflow-hidden">{children}</main>
      </div>
    </div>
  );
}
