import { NextResponse } from 'next/server';
import { prisma, resolveWorkspaceRole } from '@notion/shared';
import { getCurrentUser } from '@/lib/session';
import { jsonError, readJson } from '@/lib/api';

const PAGE_TEMPLATE = `Start writing here.

Use the toolbar to add headings, lists and quotes. Everything you type is synced through Yjs and saved to PostgreSQL.`;

export async function POST(
  request: Request,
  { params }: { params: { id: string } }
) {
  const user = await getCurrentUser();
  if (!user) return jsonError('Unauthorized', 401);

  const role = await resolveWorkspaceRole(user.id, params.id);
  if (!role) return jsonError('You do not have access to this workspace', 403);

  const body = await readJson<{ title?: string; parentId?: string | null; icon?: string }>(
    request
  );

  if (body?.parentId) {
    const parent = await prisma.page.findUnique({
      where: { id: body.parentId },
      select: { workspaceId: true },
    });
    if (!parent || parent.workspaceId !== params.id) {
      return jsonError('Parent page is not in this workspace', 400);
    }
  }

  const siblingCount = await prisma.page.count({
    where: { workspaceId: params.id, parentId: body?.parentId ?? null, archived: false },
  });

  const page = await prisma.page.create({
    data: {
      workspaceId: params.id,
      parentId: body?.parentId ?? null,
      title: body?.title?.trim() || 'Untitled',
      icon: body?.icon || '📄',
      position: siblingCount,
      createdById: user.id,
      initialContent: PAGE_TEMPLATE,
    },
  });

  return NextResponse.json(page, { status: 201 });
}
