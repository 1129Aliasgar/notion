/** Roles a collaborator can hold on a single page. */
export type PageRole = 'VIEW' | 'COMMENT' | 'EDIT';

/** Roles a user can hold inside a workspace. */
export type WorkspaceRole = 'OWNER' | 'ADMIN' | 'MEMBER';

export const ROLE_WEIGHT: Record<PageRole, number> = {
  VIEW: 1,
  COMMENT: 2,
  EDIT: 3,
};

export const ROLE_LABEL: Record<PageRole, string> = {
  VIEW: 'Can view',
  COMMENT: 'Can comment',
  EDIT: 'Can edit',
};

export function roleAtLeast(role: PageRole | null | undefined, required: PageRole): boolean {
  if (!role) return false;
  return ROLE_WEIGHT[role] >= ROLE_WEIGHT[required];
}

export function isPageRole(value: unknown): value is PageRole {
  return value === 'VIEW' || value === 'COMMENT' || value === 'EDIT';
}

export interface AwarenessUser {
  id: string;
  name: string;
  color: string;
  avatar?: string | null;
}

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  avatarColor: string;
}

export interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  icon: string;
  role: WorkspaceRole;
  pageCount?: number;
}

export interface PageTreeNode {
  id: string;
  title: string;
  icon: string;
  parentId: string | null;
  position: number;
  updatedAt: string;
  children: PageTreeNode[];
}

export interface PageBreadcrumb {
  id: string;
  title: string;
  icon: string;
}

export interface PageAccess {
  role: PageRole | null;
  canView: boolean;
  canComment: boolean;
  canEdit: boolean;
  canManage: boolean;
  workspaceId: string;
  workspaceSlug: string;
  workspaceName: string;
  workspaceOwnerId: string;
  pageCreatedById: string;
}

export interface CommentAuthor {
  id: string;
  name: string;
  email: string;
  avatarColor: string;
}

export interface CommentRecord {
  id: string;
  threadId: string;
  userId: string;
  content: string;
  createdAt: string;
  user: CommentAuthor;
}

export interface CommentThreadRecord {
  id: string;
  pageId: string;
  anchor: string;
  quote: string | null;
  resolved: boolean;
  createdById: string;
  createdAt: string;
  comments: CommentRecord[];
}

export interface NamedVersionSummary {
  id: string;
  pageId: string;
  name: string;
  hash: string;
  createdAt: string;
  createdBy: { id: string; name: string; avatarColor: string };
}

export interface CollabTokenPayload {
  userId: string;
  pageId: string;
  role: PageRole;
  iat: number;
  exp: number;
}

export interface YDocEvent {
  type: 'comments' | 'versions' | 'title' | 'page-updated';
  at: number;
  title?: string;
  actorId?: string;
}
