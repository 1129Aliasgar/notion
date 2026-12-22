import { NextResponse } from 'next/server';
import { prisma, resolvePageAccess } from '@notion/shared';
import { getCurrentUser } from '@/lib/session';
import { jsonError, readJson } from '@/lib/api';

async function loadAncestors(pageId: string, parentId: string | null) {
  const ancestors: Array<{ id: string; title: string; icon: string }> = [];
  let cursor = parentId;
  let guard = 0;

  while (cursor && guard < 20) {
    guard += 1;
    const parent = await prisma.page.findUnique({
      where: { id: cursor },
      select: { id: true, title: true, icon: true, parentId: true },
    });
    if (!parent) break;
    ancestors.unshift({ id: parent.id, title: parent.title, icon: parent.icon });
    cursor = parent.parentId;
  }

  return ancestors;
}

export async function GET(
  _request: Request,
  { params }: { params: { id: string } }
) {
  const user = await getCurrentUser();
  if (!user) return jsonError('Unauthorized', 401);

  const access = await resolvePageAccess(user.id, params.id);
  if (!access) return jsonError('Page not found or access denied', 404);

  const page = await prisma.page.findUnique({
    where: { id: params.id },
    include: {
      workspace: { select: { id: true, name: true, slug: true, icon: true } },
      createdBy: { select: { id: true, name: true, avatarColor: true } },
    },
  });
  if (!page || page.archived) return jsonError('Page not found', 404);

  return NextResponse.json({
    page,
    access,
    ancestors: await loadAncestors(page.id, page.parentId),
  });
}

export async function PATCH(
  request: Request,
  { params }: { params: { id: string } }
) {
  const user = await getCurrentUser();
  if (!user) return jsonError('Unauthorized', 401);

  const access = await resolvePageAccess(user.id, params.id);
  if (!access?.canEdit) return jsonError('You do not have edit access to this page', 403);

  const body = await readJson<{
    title?: string;
    icon?: string;
    parentId?: string | null;
    position?: number;
  }>(request);
  if (!body) return jsonError('Invalid request body');

  if (body.parentId !== undefined && body.parentId !== null) {
    if (body.parentId === params.id) return jsonError('A page cannot be its own parent');
    const parent = await prisma.page.findUnique({
      where: { id: body.parentId },
      select: { workspaceId: true },
    });
    if (!parent || parent.workspaceId !== access.workspaceId) {
      return jsonError('Parent page is not in this workspace', 400);
    }
  }

  const page = await prisma.page.update({
    where: { id: params.id },
    data: {
      ...(body.title !== undefined ? { title: body.title.trim() || 'Untitled' } : {}),
      ...(body.icon !== undefined ? { icon: body.icon } : {}),
      ...(body.parentId !== undefined ? { parentId: body.parentId } : {}),
      ...(body.position !== undefined ? { position: body.position } : {}),
    },
  });

  return NextResponse.json(page);
}

export async function DELETE(
  _request: Request,
  { params }: { params: { id: string } }
) {
  const user = await getCurrentUser();
  if (!user) return jsonError('Unauthorized', 401);

  const access = await resolvePageAccess(user.id, params.id);
  if (!access) return jsonError('Page not found or access denied', 404);
  if (!access.canManage) {
    return jsonError('Only page managers and workspace owners can delete this page', 403);
  }

  // Archive the page together with all descendants so nested pages never
  // become orphaned-but-accessible after their parent is removed.
  const ids = [params.id];
  let frontier = [params.id];
  let guard = 0;
  while (frontier.length > 0 && guard < 50) {
    guard += 1;
    const children = await prisma.page.findMany({
      where: { parentId: { in: frontier } },
      select: { id: true },
    });
    const next = children.map((child) => child.id).filter((id) => !ids.includes(id));
    if (next.length === 0) break;
    ids.push(...next);
    frontier = next;
  }

  await prisma.$transaction(
    ids.map((id) =>
      prisma.page.update({
        where: { id },
        data: { archived: true },
      })
    )
  );

  return NextResponse.json({ ok: true });
}
