import { describe, expect, it } from 'vitest';
import { avatarColorFor, computeStateHash, isDuplicateSnapshot, slugify } from './utils';

describe('shared utilities', () => {
  it('slugifies workspace names', () => {
    expect(slugify('Notion HQ')).toBe('notion-hq');
    expect(slugify('  Héllo, Wörld!  ')).toBe('hello-world');
    expect(slugify('***')).toBe('');
  });

  it('assigns deterministic avatar colours', () => {
    expect(avatarColorFor('alex@notion.dev')).toBe(avatarColorFor('alex@notion.dev'));
    expect(avatarColorFor('alex@notion.dev')).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('deduplicates identical Yjs states by SHA-256', () => {
    const a = new Uint8Array([1, 2, 3, 4]);
    const b = new Uint8Array([1, 2, 3, 4]);
    const c = new Uint8Array([1, 2, 3, 5]);

    expect(computeStateHash(a)).toBe(computeStateHash(b));
    expect(isDuplicateSnapshot(a, b)).toBe(true);
    expect(isDuplicateSnapshot(a, c)).toBe(false);
  });
});
