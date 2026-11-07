import { beforeAll, describe, expect, it } from 'vitest';
import { signCollabToken, verifyCollabToken } from './token';

beforeAll(() => {
  process.env.COLLAB_SECRET = 'test-collab-secret-with-enough-entropy';
});

describe('collaboration tokens', () => {
  it('round-trips a valid payload', () => {
    const token = signCollabToken({ userId: 'user-1', pageId: 'page-1', role: 'EDIT' });
    const payload = verifyCollabToken(token);
    expect(payload).toMatchObject({
      userId: 'user-1',
      pageId: 'page-1',
      role: 'EDIT',
    });
  });

  it('rejects tampered payloads', () => {
    const token = signCollabToken({ userId: 'user-1', pageId: 'page-1', role: 'VIEW' });
    const [payload, signature] = token.split('.');
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    decoded.role = 'EDIT';
    const tampered = `${Buffer.from(JSON.stringify(decoded)).toString('base64url')}.${signature}`;
    expect(verifyCollabToken(tampered)).toBeNull();
  });

  it('rejects expired tokens', () => {
    const token = signCollabToken(
      { userId: 'user-1', pageId: 'page-1', role: 'EDIT' },
      -1
    );
    expect(verifyCollabToken(token)).toBeNull();
  });

  it('rejects malformed tokens', () => {
    expect(verifyCollabToken(null)).toBeNull();
    expect(verifyCollabToken('')).toBeNull();
    expect(verifyCollabToken('only-one-part')).toBeNull();
  });
});
