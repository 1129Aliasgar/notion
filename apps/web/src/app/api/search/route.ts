import { NextResponse } from 'next/server';
import { prisma } from '@notion/shared';
import { getCurrentUser } from '@/lib/session';
import { jsonError } from '@/lib/api';

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return jsonError('Unauthorized', 401);

  const query = new URL(request.url).searchParams.get('q')?.trim();
  if (!query) return NextResponse.json([]);

  const pages = await prisma.page.findMany({
    where: {
      archived: false,
      title: { contains: query, mode: 'insensitive' },
      OR: [
        {
          workspace: {
            OR: [{ ownerId: user.id }, { members: { some: { userId: user.id } } }],
          },
        },
        { permissions: { some: { userId: user.id } } },
      ],
    },
    orderBy: { updatedAt: 'desc' },
    take: 12,
    select: {
      id: true,
      title: true,
      icon: true,
      updatedAt: true,
      workspace: { select: { slug: true, name: true, icon: true } },
    },
  });

  return NextResponse.json(
    pages.map((page) => ({
      id: page.id,
      title: page.title,
      icon: page.icon,
      updatedAt: page.updatedAt,
      workspaceSlug: page.workspace.slug,
      workspaceName: page.workspace.name,
      workspaceIcon: page.workspace.icon,
      href: `/w/${page.workspace.slug}/p/${page.id}`,
    }))
  );
}
