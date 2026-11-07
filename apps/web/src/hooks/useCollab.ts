'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import type { IndexeddbPersistence } from 'y-indexeddb';
import { setupIndexedDBPersistence } from '@/lib/offline';

export type ConnectionStatus = 'connecting' | 'connected' | 'disconnected';

interface CollabUser {
  id: string;
  name: string;
  avatarColor: string;
}

interface UseCollabOptions {
  pageId: string;
  user: CollabUser;
  canEdit: boolean;
}

export function useCollab({ pageId, user, canEdit }: UseCollabOptions) {
  const ydoc = useMemo(() => new Y.Doc(), []);
  const [provider, setProvider] = useState<WebsocketProvider | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [synced, setSynced] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let disposed = false;
    let instance: WebsocketProvider | null = null;
    let persistence: IndexeddbPersistence | null = null;

    setStatus('connecting');
    setSynced(false);
    setError(null);

    const start = async () => {
      if (canEdit) {
        persistence = setupIndexedDBPersistence(pageId, ydoc);
      }

      try {
        const response = await fetch(`/api/collab-token?pageId=${encodeURIComponent(pageId)}`, {
          cache: 'no-store',
        });

        if (!response.ok) {
          if (!disposed) {
            setStatus('disconnected');
            setError(
              response.status === 403
                ? 'You do not have access to this page'
                : 'Could not authorize the live session'
            );
          }
          return;
        }

        const data = (await response.json()) as { token: string };
        if (disposed) return;

        const wsUrl = process.env.NEXT_PUBLIC_COLLAB_WS_URL || 'ws://localhost:1234';
        instance = new WebsocketProvider(wsUrl, pageId, ydoc, {
          params: { token: data.token },
          connect: false,
        });

        instance.on('status', (event: { status: ConnectionStatus }) => {
          if (!disposed) setStatus(event.status);
        });
        instance.on('sync', (value: boolean) => {
          if (!disposed) setSynced(value);
        });
        instance.on('connection-close', () => {
          if (!disposed) setStatus('disconnected');
        });

        instance.awareness.setLocalStateField('user', {
          id: user.id,
          name: user.name,
          color: user.avatarColor,
        });
        instance.awareness.setLocalStateField('typing', false);

        instance.connect();
        setProvider(instance);
      } catch (cause) {
        if (!disposed) {
          console.warn('[collab] failed to start provider', cause);
          setStatus('disconnected');
          setError('Could not reach the collaboration server');
        }
      }
    };

    void start();

    return () => {
      disposed = true;
      if (typingTimer.current) clearTimeout(typingTimer.current);
      instance?.destroy();
      persistence?.destroy();
      ydoc.destroy();
    };
  }, [pageId, user.id, user.name, user.avatarColor, canEdit, ydoc]);

  const setTyping = useCallback(
    (isTyping: boolean) => {
      if (!provider) return;
      provider.awareness.setLocalStateField('typing', isTyping);
      if (typingTimer.current) clearTimeout(typingTimer.current);
      if (isTyping) {
        typingTimer.current = setTimeout(() => {
          provider.awareness.setLocalStateField('typing', false);
        }, 1500);
      }
    },
    [provider]
  );

  return { ydoc, provider, status, synced, error, setTyping };
}
