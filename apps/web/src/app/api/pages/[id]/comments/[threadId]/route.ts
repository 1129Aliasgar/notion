import { NextResponse } from 'next/server';
import { prisma, resolvePageAccess } from '@notion/shared';
import { getCurrentUser } from '@/lib/session';
import { jsonError, readJson } from '@/lib/api';

const COMMENT_SELECT = {
  id: true,
  threadId: true,
  userId: true,
  content: true,
  createdAt: true,
  user: { select: { id: true, name: true, email: true, avatarColor: true } },
} as const;

async function loadThread(pageId: string, threadId: string) {
  return prisma.commentThread.findFirst({
    where: { id: threadId, pageId },
    select: { id: true, createdById: true },
  });
}

export async function POST(
  request: Request,
  { params }: { params: { id: string; threadId: string } }
) {
  const user = await getCurrentUser();
  if (!user) return jsonError('Unauthorized', 401);

  const access = await resolvePageAccess(user.id, params.id);
  if (!access) return jsonError('Page not found or access denied', 404);
  if (!access.canComment) return jsonError('You have view-only access to this page', 403);

  const thread = await loadThread(params.id, params.threadId);
  if (!thread) return jsonError('Comment thread not found', 404);

  const body = await readJson<{ content?: string }>(request);
  const content = body?.content?.trim();
  if (!content) return jsonError('Reply text is required');

  const comment = await prisma.comment.create({
    data: { threadId: params.threadId, userId: user.id, content },
    select: COMMENT_SELECT,
  });

  return NextResponse.json(comment, { status: 201 });
}

export async function PATCH(
  request: Request,
  { params }: { params: { id: string; threadId: string } }
) {
  const user = await getCurrentUser();
  if (!user) return jsonError('Unauthorized', 401);

  const access = await resolvePageAccess(user.id, params.id);
  if (!access) return jsonError('Page not found or access denied', 404);
  if (!access.canComment) return jsonError('You have view-only access to this page', 403);

  const thread = await loadThread(params.id, params.threadId);
  if (!thread) return jsonError('Comment thread not found', 404);

  const body = await readJson<{ resolved?: boolean }>(request);
  if (typeof body?.resolved !== 'boolean') return jsonError('resolved must be a boolean');

  const updated = await prisma.commentThread.update({
    where: { id: params.threadId },
    data: { resolved: body.resolved },
  });

  return NextResponse.json(updated);
}

export async function DELETE(
  _request: Request,
  { params }: { params: { id: string; threadId: string } }
) {
  const user = await getCurrentUser();
  if (!user) return jsonError('Unauthorized', 401);

  const access = await resolvePageAccess(user.id, params.id);
  if (!access) return jsonError('Page not found or access denied', 404);

  const thread = await loadThread(params.id, params.threadId);
  if (!thread) return jsonError('Comment thread not found', 404);

  if (!access.canManage && thread.createdById !== user.id) {
    return jsonError('Only the thread author or a page manager can delete it', 403);
  }

  await prisma.commentThread.delete({ where: { id: params.threadId } });
  return NextResponse.json({ ok: true });
}
