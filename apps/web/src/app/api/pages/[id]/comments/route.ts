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

export async function GET(
  _request: Request,
  { params }: { params: { id: string } }
) {
  const user = await getCurrentUser();
  if (!user) return jsonError('Unauthorized', 401);

  const access = await resolvePageAccess(user.id, params.id);
  if (!access?.canView) return jsonError('Page not found or access denied', 404);

  const threads = await prisma.commentThread.findMany({
    where: { pageId: params.id },
    include: {
      comments: { select: COMMENT_SELECT, orderBy: { createdAt: 'asc' } },
    },
    orderBy: { createdAt: 'desc' },
  });

  return NextResponse.json(threads);
}

export async function POST(
  request: Request,
  { params }: { params: { id: string } }
) {
  const user = await getCurrentUser();
  if (!user) return jsonError('Unauthorized', 401);

  const access = await resolvePageAccess(user.id, params.id);
  if (!access) return jsonError('Page not found or access denied', 404);
  if (!access.canComment) return jsonError('You have view-only access to this page', 403);

  const body = await readJson<{ anchor?: unknown; quote?: string; content?: string }>(
    request
  );
  const content = body?.content?.trim();
  if (!content) return jsonError('Comment text is required');

  const anchor =
    typeof body?.anchor === 'string' ? body.anchor : JSON.stringify(body?.anchor ?? {});

  const thread = await prisma.commentThread.create({
    data: {
      pageId: params.id,
      anchor,
      quote: body?.quote?.slice(0, 500) ?? null,
      createdById: user.id,
      comments: { create: { userId: user.id, content } },
    },
    include: {
      comments: { select: COMMENT_SELECT, orderBy: { createdAt: 'asc' } },
    },
  });

  return NextResponse.json(thread, { status: 201 });
}
