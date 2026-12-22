import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  resolvePageAccess: vi.fn(),
}));

vi.mock('@notion/shared', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@notion/shared')>();
  return { ...actual, resolvePageAccess: mocks.resolvePageAccess };
});

import { signCollabToken } from '@notion/shared';
import { authorizeConnection } from './auth';

describe('collaboration authorization', () => {
  beforeEach(() => {
    mocks.resolvePageAccess.mockReset();
  });

  it('rejects missing, malformed and page-mismatched tokens', async () => {
    mockAccess('VIEW');

    await expect(authorizeConnection(null, 'page-1')).resolves.toBeNull();
    await expect(authorizeConnection('not-a-token', 'page-1')).resolves.toBeNull();

    const token = signCollabToken({ userId: 'user-1', pageId: 'page-2', role: 'EDIT' });
    await expect(authorizeConnection(token, 'page-1')).resolves.toBeNull();
    expect(mocks.resolvePageAccess).not.toHaveBeenCalled();
  });

  it('rejects a valid token when the database no longer grants access', async () => {
    mocks.resolvePageAccess.mockResolvedValue(null);
    const token = signCollabToken({ userId: 'user-1', pageId: 'page-1', role: 'EDIT' });

    await expect(authorizeConnection(token, 'page-1')).resolves.toBeNull();
    expect(mocks.resolvePageAccess).toHaveBeenCalledWith('user-1', 'page-1');
  });

  it('uses the database role instead of trusting the token role', async () => {
    mockAccess('VIEW');
    const token = signCollabToken({ userId: 'user-1', pageId: 'page-1', role: 'EDIT' });

    await expect(authorizeConnection(token, 'page-1')).resolves.toEqual({
      userId: 'user-1',
      role: 'VIEW',
    });
  });

  it('authorizes comment and edit collaborators with their current role', async () => {
    mockAccess('COMMENT');
    const commentToken = signCollabToken({
      userId: 'user-2',
      pageId: 'page-1',
      role: 'COMMENT',
    });
    await expect(authorizeConnection(commentToken, 'page-1')).resolves.toEqual({
      userId: 'user-2',
      role: 'COMMENT',
    });

    mockAccess('EDIT');
    const editToken = signCollabToken({ userId: 'user-3', pageId: 'page-1', role: 'EDIT' });
    await expect(authorizeConnection(editToken, 'page-1')).resolves.toEqual({
      userId: 'user-3',
      role: 'EDIT',
    });
  });
});

function mockAccess(role: 'VIEW' | 'COMMENT' | 'EDIT') {
  mocks.resolvePageAccess.mockResolvedValue({ role });
}
