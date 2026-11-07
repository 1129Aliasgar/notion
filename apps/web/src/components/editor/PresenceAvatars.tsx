'use client';

import React, { useEffect, useMemo, useState } from 'react';
import type { WebsocketProvider } from 'y-websocket';
import { Avatar } from '@/components/ui/Avatar';
import { cn } from '@/lib/utils';

interface AwarenessUserState {
  id: string;
  name: string;
  color: string;
  avatar?: string | null;
}

interface PresenceAvatarsProps {
  provider: WebsocketProvider | null;
  currentUserId: string;
  max?: number;
  showTyping?: boolean;
}

interface PresenceEntry extends AwarenessUserState {
  clientId: number;
  typing: boolean;
}

export function PresenceAvatars({
  provider,
  currentUserId,
  max = 5,
  showTyping = true,
}: PresenceAvatarsProps) {
  const [entries, setEntries] = useState<PresenceEntry[]>([]);

  useEffect(() => {
    if (!provider) return;

    const sync = () => {
      const next: PresenceEntry[] = [];
      provider.awareness.getStates().forEach((state, clientId) => {
        const user = (state as { user?: AwarenessUserState }).user;
        if (!user?.id) return;
        next.push({
          ...user,
          clientId,
          typing: Boolean((state as { typing?: boolean }).typing),
        });
      });
      setEntries(next);
    };

    sync();
    provider.awareness.on('change', sync);
    provider.awareness.on('update', sync);
    return () => {
      provider.awareness.off('change', sync);
      provider.awareness.off('update', sync);
    };
  }, [provider]);

  const visible = useMemo(() => {
    const unique = new Map<string, PresenceEntry>();
    for (const entry of entries) {
      if (!unique.has(entry.id)) unique.set(entry.id, entry);
    }
    return Array.from(unique.values()).sort((a, b) => {
      if (a.id === currentUserId) return -1;
      if (b.id === currentUserId) return 1;
      return a.name.localeCompare(b.name);
    });
  }, [entries, currentUserId]);

  if (visible.length === 0) return null;

  const shown = visible.slice(0, max);
  const overflow = visible.length - shown.length;
  const typingNames = visible
    .filter((entry) => entry.typing && entry.id !== currentUserId)
    .map((entry) => entry.name.split(/\s+/)[0]);

  return (
    <div className="flex items-center gap-2">
      {showTyping && typingNames.length > 0 && (
        <span className="hidden items-center gap-1 text-[11px] text-notion-500 sm:flex dark:text-notion-400">
          <span className="flex gap-0.5">
            <span className="h-1 w-1 animate-bounce rounded-full bg-notion-400 [animation-delay:-0.2s]" />
            <span className="h-1 w-1 animate-bounce rounded-full bg-notion-400 [animation-delay:-0.1s]" />
            <span className="h-1 w-1 animate-bounce rounded-full bg-notion-400" />
          </span>
          {typingNames.slice(0, 2).join(', ')}
          {typingNames.length > 2 ? ` +${typingNames.length - 2}` : ''} typing
        </span>
      )}

      <div className="flex items-center -space-x-1.5">
        {shown.map((entry) => (
          <span key={entry.id} className="relative">
            <Avatar
              name={entry.name}
              color={entry.color}
              size="sm"
              ring
              className={cn(
                'transition-transform hover:z-10 hover:scale-110',
                entry.id === currentUserId && 'ring-2 ring-accent/60'
              )}
            />
            <span className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border border-white bg-emerald-500 dark:border-notion-900" />
          </span>
        ))}
        {overflow > 0 && (
          <span className="z-10 flex h-6 w-6 items-center justify-center rounded-full border border-notion-200 bg-notion-100 text-[9px] font-semibold text-notion-600 ring-2 ring-white dark:border-notion-700 dark:bg-notion-800 dark:text-notion-300 dark:ring-notion-900">
            +{overflow}
          </span>
        )}
      </div>
    </div>
  );
}
