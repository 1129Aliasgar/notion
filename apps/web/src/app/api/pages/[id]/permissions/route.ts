import { NextResponse } from 'next/server';
import { prisma, resolvePageAccess } from '@notion/shared';
import { getCurrentUser } from '@/lib/session';
import { jsonError, parseRole, readJson } from '@/lib/api';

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
    select: { workspaceId: true, createdById: true, workspace: { select: { ownerId: true } } },
  });
  if (!page) return jsonError('Page not found', 404);

  const [members, permissions] = await Promise.all([
    prisma.workspaceMember.findMany({
      where: { workspaceId: page.workspaceId },
      include: {
        user: { select: { id: true, name: true, email: true, avatarColor: true } },
      },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.pagePermission.findMany({
      where: { pageId: params.id },
      include: {
        user: { select: { id: true, name: true, email: true, avatarColor: true } },
      },
    }),
  ]);

  return NextResponse.json({
    access,
    canManage: access.canManage,
    workspaceOwnerId: page.workspace.ownerId,
    members: members.map((member) => ({
      userId: member.userId,
      role: member.role,
      user: member.user,
    })),
    permissions: permissions.map((permission) => ({
      userId: permission.userId,
      role: permission.role,
      user: permission.user,
    })),
  });
}

export async function POST(
  request: Request,
  { params }: { params: { id: string } }
) {
  const user = await getCurrentUser();
  if (!user) return jsonError('Unauthorized', 401);

  const access = await resolvePageAccess(user.id, params.id);
  if (!access) return jsonError('Page not found or access denied', 404);
  if (!access.canManage) return jsonError('Only page managers can share this page', 403);

  const body = await readJson<{ email?: string; role?: string }>(request);
  const email = body?.email?.trim().toLowerCase();
  const role = parseRole(body?.role);
  if (!email) return jsonError('Email is required');
  if (!role) return jsonError('Role must be VIEW, COMMENT or EDIT');

  const target = await prisma.user.findUnique({ where: { email } });
  if (!target) {
    return jsonError(
      'No account exists for that email yet. Ask them to register first, then share the page.',
      404
    );
  }

  const permission = await prisma.pagePermission.upsert({
    where: { pageId_userId: { pageId: params.id, userId: target.id } },
    update: { role },
    create: { pageId: params.id, userId: target.id, role },
    include: { user: { select: { id: true, name: true, email: true, avatarColor: true } } },
  });

  return NextResponse.json(permission, { status: 201 });
}

export async function PATCH(
  request: Request,
  { params }: { params: { id: string } }
) {
  const user = await getCurrentUser();
  if (!user) return jsonError('Unauthorized', 401);

  const access = await resolvePageAccess(user.id, params.id);
  if (!access) return jsonError('Page not found or access denied', 404);
  if (!access.canManage) return jsonError('Only page managers can change permissions', 403);

  const body = await readJson<{ userId?: string; role?: string }>(request);
  const role = parseRole(body?.role);
  if (!body?.userId || !role) return jsonError('userId and role are required');

  if (body.userId === access.workspaceOwnerId) {
    return jsonError('The workspace owner always has edit access', 400);
  }

  const target = await prisma.user.findUnique({
    where: { id: body.userId },
    select: { id: true },
  });
  if (!target) return jsonError('User not found', 404);

  const permission = await prisma.pagePermission.upsert({
    where: { pageId_userId: { pageId: params.id, userId: body.userId } },
    update: { role },
    create: { pageId: params.id, userId: body.userId, role },
  });

  return NextResponse.json(permission);
}

export async function DELETE(
  request: Request,
  { params }: { params: { id: string } }
) {
  const user = await getCurrentUser();
  if (!user) return jsonError('Unauthorized', 401);

  const access = await resolvePageAccess(user.id, params.id);
  if (!access) return jsonError('Page not found or access denied', 404);
  if (!access.canManage) return jsonError('Only page managers can change permissions', 403);

  const userId = new URL(request.url).searchParams.get('userId');
  if (!userId) return jsonError('userId is required');
  if (userId === access.workspaceOwnerId) {
    return jsonError('The workspace owner always has edit access', 400);
  }

  await prisma.pagePermission.deleteMany({ where: { pageId: params.id, userId } });
  return NextResponse.json({ ok: true });
}
