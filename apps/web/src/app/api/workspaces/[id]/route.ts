import { NextResponse } from 'next/server';
import { prisma, resolveWorkspaceRole } from '@notion/shared';
import { getCurrentUser } from '@/lib/session';
import { jsonError, readJson } from '@/lib/api';

export async function PATCH(
  request: Request,
  { params }: { params: { id: string } }
) {
  const user = await getCurrentUser();
  if (!user) return jsonError('Unauthorized', 401);

  const role = await resolveWorkspaceRole(user.id, params.id);
  if (role !== 'OWNER' && role !== 'ADMIN') {
    return jsonError('Only workspace admins can update this workspace', 403);
  }

  const body = await readJson<{ name?: string; icon?: string }>(request);
  if (!body) return jsonError('Invalid request body');

  const workspace = await prisma.workspace.update({
    where: { id: params.id },
    data: {
      ...(body.name?.trim() ? { name: body.name.trim() } : {}),
      ...(body.icon ? { icon: body.icon } : {}),
    },
  });

  return NextResponse.json(workspace);
}

export async function DELETE(
  _request: Request,
  { params }: { params: { id: string } }
) {
  const user = await getCurrentUser();
  if (!user) return jsonError('Unauthorized', 401);

  const workspace = await prisma.workspace.findUnique({
    where: { id: params.id },
    select: { ownerId: true },
  });
  if (!workspace) return jsonError('Workspace not found', 404);
  if (workspace.ownerId !== user.id) {
    return jsonError('Only the workspace owner can delete it', 403);
  }

  await prisma.workspace.delete({ where: { id: params.id } });
  return NextResponse.json({ ok: true });
}
