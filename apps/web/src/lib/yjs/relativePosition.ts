import * as Y from 'yjs';

export const YJS_FRAGMENT_FIELD = 'default';

/**
 * Creates a serialized Y.RelativePosition from an index in a Y.Text or
 * Y.XmlFragment. Relative positions reference CRDT items instead of raw
 * character offsets, so they survive concurrent insertions and deletions.
 */
export function createRelativeAnchor(
  type: Y.XmlFragment | Y.Text,
  index: number
): string {
  const relPos = Y.createRelativePositionFromTypeIndex(type as any, index);
  return JSON.stringify(Array.from(Y.encodeRelativePosition(relPos)));
}

export function resolveRelativeAnchor(ydoc: Y.Doc, serializedAnchor: string): number | null {
  try {
    const raw = JSON.parse(serializedAnchor) as number[];
    const relPos = Y.decodeRelativePosition(new Uint8Array(raw));
    const absolute = Y.createAbsolutePositionFromRelativePosition(relPos, ydoc);
    return absolute ? absolute.index : null;
  } catch {
    return null;
  }
}

export interface AnchoredRange {
  start: string;
  end: string;
}

export function createAnchoredRange(
  type: Y.XmlFragment | Y.Text,
  from: number,
  to: number
): AnchoredRange {
  return {
    start: createRelativeAnchor(type, from),
    end: createRelativeAnchor(type, to),
  };
}

export function resolveAnchoredRange(
  ydoc: Y.Doc,
  range: AnchoredRange
): { from: number; to: number } | null {
  const from = resolveRelativeAnchor(ydoc, range.start);
  const to = resolveRelativeAnchor(ydoc, range.end);
  if (from === null) return null;
  return { from, to: to !== null ? Math.max(from, to) : from };
}
