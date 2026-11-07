import crypto from 'crypto';

/** SHA-256 content hash used to deduplicate identical Yjs snapshots. */
export function computeStateHash(state: Uint8Array): string {
  return crypto.createHash('sha256').update(Buffer.from(state)).digest('hex');
}

export function isDuplicateSnapshot(a: Uint8Array, b: Uint8Array): boolean {
  return computeStateHash(a) === computeStateHash(b);
}

/** URL-safe workspace slug. */
export function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

export function uniqueSlug(value: string): string {
  const base = slugify(value) || 'workspace';
  return `${base}-${crypto.randomBytes(3).toString('hex')}`;
}

export function avatarColorFor(seed: string): string {
  const palette = [
    '#6366f1',
    '#0ea5e9',
    '#10b981',
    '#f59e0b',
    '#ef4444',
    '#8b5cf6',
    '#ec4899',
    '#14b8a6',
  ];
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return palette[hash % palette.length];
}
