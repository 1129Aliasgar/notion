import { NextResponse } from 'next/server';
import { prisma, uniqueSlug } from '@notion/shared';
import { getCurrentUser } from '@/lib/session';
import { jsonError, readJson } from '@/lib/api';

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return jsonError('Unauthorized', 401);

  const workspaces = await prisma.workspace.findMany({
    where: {
      OR: [{ ownerId: user.id }, { members: { some: { userId: user.id } } }],
    },
    orderBy: { updatedAt: 'desc' },
    include: {
      _count: { select: { pages: true, members: true } },
      members: { where: { userId: user.id }, select: { role: true } },
    },
  });

  return NextResponse.json(
    workspaces.map((workspace) => ({
      id: workspace.id,
      name: workspace.name,
      slug: workspace.slug,
      icon: workspace.icon,
      role: workspace.ownerId === user.id ? 'OWNER' : workspace.members[0]?.role ?? 'MEMBER',
      pageCount: workspace._count.pages,
      memberCount: workspace._count.members,
      updatedAt: workspace.updatedAt,
    }))
  );
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return jsonError('Unauthorized', 401);

  const body = await readJson<{ name?: string; icon?: string }>(request);
  const name = body?.name?.trim();
  if (!name) return jsonError('Workspace name is required');

  const workspace = await prisma.workspace.create({
    data: {
      name,
      slug: uniqueSlug(name),
      icon: body?.icon || '🗂️',
      ownerId: user.id,
      members: { create: { userId: user.id, role: 'OWNER' } },
      pages: {
        create: {
          title: 'Getting started',
          icon: '👋',
          createdById: user.id,
          initialContent: `# ${name}\n\nThis is the first page in your new workspace.\n\n- Invite collaborators with the Share button\n- Create nested pages from the sidebar\n- Every edit is synced live and saved to PostgreSQL`,
        },
      },
    },
    include: { pages: { select: { id: true } } },
  });

  return NextResponse.json(
    {
      id: workspace.id,
      name: workspace.name,
      slug: workspace.slug,
      icon: workspace.icon,
      firstPageId: workspace.pages[0]?.id,
    },
    { status: 201 }
  );
}
