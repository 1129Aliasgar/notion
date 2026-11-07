import { describe, expect, it } from 'vitest';
import { computePageAccess } from './access';

const basePage = {
  id: 'page-1',
  createdById: 'creator',
  workspaceId: 'ws-1',
  archived: false,
  workspace: {
    ownerId: 'owner',
    slug: 'notion-hq',
    name: 'Notion HQ',
    members: [
      { userId: 'member', role: 'MEMBER' },
      { userId: 'admin', role: 'ADMIN' },
      { userId: 'creator', role: 'MEMBER' },
    ],
  },
  permissions: [
    { userId: 'viewer', role: 'VIEW' },
    { userId: 'commenter', role: 'COMMENT' },
    { userId: 'member', role: 'VIEW' },
  ],
};

describe('computePageAccess', () => {
  it('gives the workspace owner edit access and management rights', () => {
    const access = computePageAccess('owner', basePage);
    expect(access?.role).toBe('EDIT');
    expect(access?.canEdit).toBe(true);
    expect(access?.canComment).toBe(true);
    expect(access?.canManage).toBe(true);
  });

  it('lets an explicit permission restrict a workspace member', () => {
    const access = computePageAccess('member', basePage);
    expect(access?.role).toBe('VIEW');
    expect(access?.canEdit).toBe(false);
    expect(access?.canComment).toBe(false);
  });

  it('gives workspace members edit access by default', () => {
    const access = computePageAccess('admin', basePage);
    expect(access?.role).toBe('EDIT');
    expect(access?.canManage).toBe(true);
  });

  it('gives the page creator management rights even without admin role', () => {
    const access = computePageAccess('creator', basePage);
    expect(access?.role).toBe('EDIT');
    expect(access?.canManage).toBe(true);
  });

  it('supports comment-only and view-only external collaborators', () => {
    expect(computePageAccess('commenter', basePage)?.canComment).toBe(true);
    expect(computePageAccess('commenter', basePage)?.canEdit).toBe(false);
    expect(computePageAccess('viewer', basePage)?.canComment).toBe(false);
  });

  it('denies access to outsiders and archived pages', () => {
    expect(computePageAccess('stranger', basePage)).toBeNull();
    expect(
      computePageAccess('owner', { ...basePage, archived: true })
    ).toBeNull();
  });
});
