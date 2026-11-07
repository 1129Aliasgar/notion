import * as Y from 'yjs';
import { IndexeddbPersistence } from 'y-indexeddb';

/**
 * Offline-first cache. Only enabled for users who can edit: read-only viewers
 * must never merge stale local edits into a document they cannot write to.
 */
export function setupIndexedDBPersistence(
  pageId: string,
  ydoc: Y.Doc,
  onSynced?: () => void
): IndexeddbPersistence | null {
  if (typeof window === 'undefined') return null;

  try {
    const persistence = new IndexeddbPersistence(`notion-page-${pageId}`, ydoc);
    persistence.once('synced', () => onSynced?.());
    return persistence;
  } catch (error) {
    console.warn('[offline] IndexedDB unavailable:', error);
    return null;
  }
}
