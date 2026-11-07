import { prisma } from './prisma/client';
import type { PageAccess, PageRole, WorkspaceRole } from './types';

interface PageAccessRow {
  id: string;
  createdById: string;
  workspaceId: string;
  archived: boolean;
  workspace: {
    ownerId: string;
    slug: string;
    name: string;
    members: Array<{ userId: string; role: string }>;
  };
  permissions: Array<{ userId: string; role: string }>;
}

function toPageRole(value: string): PageRole {
  if (value === 'EDIT' || value === 'COMMENT' || value === 'VIEW') return value;
  return 'VIEW';
}

/**
 * Single source of truth for page access. Used by both the Next.js API routes
 * and the y-websocket server so HTTP and WebSocket permissions never diverge.
 *
 * Resolution order:
 *   1. Workspace owner           -> EDIT
 *   2. Explicit page permission  -> that role (can restrict a workspace member)
 *   3. Workspace member          -> EDIT
 *   4. Otherwise                 -> no access
 */
export function computePageAccess(userId: string, page: PageAccessRow): PageAccess | null {
  if (page.archived) return null;

  const isWorkspaceOwner = page.workspace.ownerId === userId;
  const membership = page.workspace.members.find((m) => m.userId === userId);
  const explicit = page.permissions.find((p) => p.userId === userId);

  let role: PageRole | null = null;
  if (isWorkspaceOwner) role = 'EDIT';
  else if (explicit) role = toPageRole(explicit.role);
  else if (membership) role = 'EDIT';

  if (!role) return null;

  const workspaceRole: WorkspaceRole | null = isWorkspaceOwner
    ? 'OWNER'
    : membership
      ? (membership.role as WorkspaceRole)
      : null;

  const canManage =
    isWorkspaceOwner || workspaceRole === 'ADMIN' || page.createdById === userId;

  return {
    role,
    canView: true,
    canComment: role === 'COMMENT' || role === 'EDIT',
    canEdit: role === 'EDIT',
    canManage,
    workspaceId: page.workspaceId,
    workspaceSlug: page.workspace.slug,
    workspaceName: page.workspace.name,
    workspaceOwnerId: page.workspace.ownerId,
    pageCreatedById: page.createdById,
  };
}

export async function resolvePageAccess(
  userId: string,
  pageId: string
): Promise<PageAccess | null> {
  const page = await prisma.page.findUnique({
    where: { id: pageId },
    select: {
      id: true,
      createdById: true,
      workspaceId: true,
      archived: true,
      workspace: {
        select: {
          ownerId: true,
          slug: true,
          name: true,
          members: { where: { userId }, select: { userId: true, role: true } },
        },
      },
      permissions: { where: { userId }, select: { userId: true, role: true } },
    },
  });

  if (!page) return null;
  return computePageAccess(userId, page);
}

export async function resolveWorkspaceRole(
  userId: string,
  workspaceId: string
): Promise<WorkspaceRole | null> {
  const workspace = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    select: {
      ownerId: true,
      members: { where: { userId }, select: { role: true } },
    },
  });

  if (!workspace) return null;
  if (workspace.ownerId === userId) return 'OWNER';
  const member = workspace.members[0];
  return member ? (member.role as WorkspaceRole) : null;
}
