'use client';

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { signOut, useSession } from 'next-auth/react';
import { ChevronsUpDown, LogOut, LayoutGrid } from 'lucide-react';
import { Avatar } from '@/components/ui/Avatar';
import { ThemeToggle } from '@/components/ThemeToggle';
import { computePopoverPosition, type PopoverPosition } from '@/lib/popover-position';

interface UserMenuProps {
  user: { id: string; name: string; email: string; avatarColor: string };
  compact?: boolean;
}

const MENU_WIDTH = 256;

export function UserMenu({ user, compact }: UserMenuProps) {
  const { data: session } = useSession();
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<PopoverPosition | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const shouldFocusMenuRef = useRef(false);

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const next = computePopoverPosition({
      trigger: {
        top: rect.top,
        bottom: rect.bottom,
        left: rect.left,
        right: rect.right,
      },
      viewport: { width: window.innerWidth, height: window.innerHeight },
      menu: {
        preferredWidth: MENU_WIDTH,
        // scrollHeight is the intrinsic content height and is not reduced by
        // the maxHeight we apply, so it remains stable during repositioning.
        naturalHeight: menuRef.current?.scrollHeight ?? 260,
      },
      align: compact ? 'end' : 'start',
    });
    setPosition((current) => {
      if (
        current &&
        current.top === next.top &&
        current.left === next.left &&
        current.width === next.width &&
        current.maxHeight === next.maxHeight &&
        current.placement === next.placement
      ) {
        return current;
      }
      return next;
    });
  }, [compact]);

  useLayoutEffect(() => {
    if (!open) {
      setPosition(null);
      return;
    }
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onResize = () => updatePosition();
    const onScroll = () => updatePosition();
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onScroll, true);
    window.visualViewport?.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onScroll, true);
      window.visualViewport?.removeEventListener('resize', onResize);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (containerRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open || !position || !shouldFocusMenuRef.current) return;
    shouldFocusMenuRef.current = false;
    const firstItem = menuRef.current?.querySelector<HTMLElement>(
      'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
    );
    firstItem?.focus();
  }, [open, position]);

  const email = session?.user?.email || user.email;

  const closeAndRestoreFocus = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const onMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
      ) ?? []
    );
    if (items.length === 0) return;
    event.preventDefault();
    const activeIndex = items.indexOf(document.activeElement as HTMLElement);
    let nextIndex = activeIndex;
    if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = items.length - 1;
    else if (event.key === 'ArrowDown') nextIndex = (activeIndex + 1) % items.length;
    else nextIndex = (activeIndex - 1 + items.length) % items.length;
    items[nextIndex]?.focus();
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        ref={triggerRef}
        type="button"
        id={compact ? 'btn-user-menu-compact' : 'btn-user-menu'}
        onClick={() => {
          shouldFocusMenuRef.current = !open;
          setOpen((value) => !value);
        }}
        className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-notion-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 dark:hover:bg-notion-800"
        aria-label="Open user menu"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls="user-menu"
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

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            id="user-menu"
            data-testid="user-menu"
            role="menu"
            aria-label="User menu"
            onKeyDown={onMenuKeyDown}
            style={
              position
                ? {
                    position: 'fixed',
                    top: position.top,
                    left: position.left,
                    width: position.width,
                    maxHeight: position.maxHeight,
                  }
                : {
                    position: 'fixed',
                    top: 0,
                    left: 0,
                    width: Math.min(MENU_WIDTH, window.innerWidth - 16),
                    visibility: 'hidden',
                  }
            }
            className="z-[100] overflow-y-auto overscroll-contain rounded-lg border border-notion-200 bg-white py-1 shadow-pop animate-fade-in dark:border-notion-700 dark:bg-notion-850"
          >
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
              role="menuitem"
              onClick={closeAndRestoreFocus}
              className="flex items-center gap-2 px-3 py-2 text-[13px] text-notion-600 transition-colors hover:bg-notion-100 focus-visible:bg-notion-100 focus-visible:outline-none dark:text-notion-300 dark:hover:bg-notion-800 dark:focus-visible:bg-notion-800"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              All workspaces
            </Link>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                void signOut({ callbackUrl: '/login' });
              }}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] text-notion-600 transition-colors hover:bg-notion-100 focus-visible:bg-notion-100 focus-visible:outline-none dark:text-notion-300 dark:hover:bg-notion-800 dark:focus-visible:bg-notion-800"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>,
          document.body
        )}
    </div>
  );
}
