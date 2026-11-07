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
  if (!access?.canEdit) return jsonError('You do not have edit access to this page', 403);

  await prisma.page.update({
    where: { id: params.id },
    data: { archived: true },
  });

  return NextResponse.json({ ok: true });
}
