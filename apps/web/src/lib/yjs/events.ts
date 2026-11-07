import * as Y from 'yjs';
import type { YDocEvent } from '@notion/shared';

export const Y_EVENTS_FIELD = 'events';
const MAX_EVENTS = 40;

export function pushYEvent(ydoc: Y.Doc, event: Omit<YDocEvent, 'at'>): void {
  const events = ydoc.getArray<YDocEvent>(Y_EVENTS_FIELD);
  ydoc.transact(() => {
    events.push([{ ...event, at: Date.now() }]);
    if (events.length > MAX_EVENTS) events.delete(0, events.length - MAX_EVENTS);
  }, 'local-event');
}

export function observeYEvents(
  ydoc: Y.Doc,
  onEvent: (event: YDocEvent) => void
): () => void {
  const events = ydoc.getArray<YDocEvent>(Y_EVENTS_FIELD);
  const handler = () => {
    const length = events.length;
    if (length === 0) return;
    const last = events.get(length - 1);
    if (last) onEvent(last);
  };
  events.observe(handler);
  return () => events.unobserve(handler);
}
