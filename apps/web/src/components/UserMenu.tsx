'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { signOut, useSession } from 'next-auth/react';
import { ChevronsUpDown, LogOut, LayoutGrid } from 'lucide-react';
import { Avatar } from '@/components/ui/Avatar';
import { ThemeToggle } from '@/components/ThemeToggle';

interface UserMenuProps {
  user: { id: string; name: string; email: string; avatarColor: string };
  compact?: boolean;
}

export function UserMenu({ user, compact }: UserMenuProps) {
  const { data: session } = useSession();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [open]);

  const email = session?.user?.email || user.email;

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-notion-150 dark:hover:bg-notion-800"
        aria-label="Open user menu"
      >
        <Avatar name={user.name} color={user.avatarColor} size={compact ? 'sm' : 'md'} />
        {!compact && (
          <>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-medium text-notion-800 dark:text-notion-100">
                {user.name}
              </p>
              <p className="truncate text-[11px] text-notion-500 dark:text-notion-400">{email}</p>
            </div>
            <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-notion-400" />
          </>
        )}
      </button>

      {open && (
        <div className="absolute bottom-full left-0 z-50 mb-2 w-64 overflow-hidden rounded-lg border border-notion-200 bg-white py-1 shadow-pop animate-fade-in dark:border-notion-700 dark:bg-notion-850">
          <div className="flex items-center gap-2.5 px-3 py-2.5">
            <Avatar name={user.name} color={user.avatarColor} />
            <div className="min-w-0">
              <p className="truncate text-[13px] font-semibold text-notion-900 dark:text-notion-50">
                {user.name}
              </p>
              <p className="truncate text-[11px] text-notion-500 dark:text-notion-400">{email}</p>
            </div>
          </div>
          <div className="my-1 h-px bg-notion-150 dark:bg-notion-800" />
          <div className="flex items-center justify-between px-3 py-1.5">
            <span className="text-[13px] text-notion-600 dark:text-notion-300">Appearance</span>
            <ThemeToggle size="sm" />
          </div>
          <Link
            href="/workspaces"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 px-3 py-2 text-[13px] text-notion-600 transition-colors hover:bg-notion-100 dark:text-notion-300 dark:hover:bg-notion-800"
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            All workspaces
          </Link>
          <button
            type="button"
            onClick={() => signOut({ callbackUrl: '/login' })}
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] text-notion-600 transition-colors hover:bg-notion-100 dark:text-notion-300 dark:hover:bg-notion-800"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}
