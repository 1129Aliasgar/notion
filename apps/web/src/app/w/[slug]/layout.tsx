import React from 'react';
import { redirect } from 'next/navigation';
import { prisma } from '@notion/shared';
import { getCurrentUser } from '@/lib/session';
import { WorkspaceShell } from '@/components/workspace/WorkspaceShell';
import type { PageTreeNodeData } from '@/components/workspace/PageTree';

export const dynamic = 'force-dynamic';

const PAGE_SELECT = {
  id: true,
  title: true,
  icon: true,
  parentId: true,
  position: true,
  updatedAt: true,
} as const;

type PageRow = {
  id: string;
  title: string;
  icon: string;
  parentId: string | null;
  position: number;
  updatedAt: Date;
};

function buildTree(pages: PageRow[]): PageTreeNodeData[] {
  const nodes = new Map<string, PageTreeNodeData>();
  pages.forEach((page) => {
    nodes.set(page.id, {
      id: page.id,
      title: page.title,
      icon: page.icon,
      parentId: page.parentId,
      position: page.position,
      updatedAt: page.updatedAt.toISOString(),
      children: [],
    });
  });

  const roots: PageTreeNodeData[] = [];
  pages.forEach((page) => {
    const node = nodes.get(page.id)!;
    if (page.parentId && nodes.has(page.parentId)) {
      nodes.get(page.parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  });

  const sortNodes = (list: PageTreeNodeData[]) => {
    list.sort((a, b) => a.position - b.position || a.title.localeCompare(b.title));
    list.forEach((node) => sortNodes(node.children));
  };
  sortNodes(roots);

  return roots;
}

export default async function WorkspaceLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: { slug: string };
}) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const workspace = await prisma.workspace.findUnique({
    where: { slug: params.slug },
    include: {
      members: { where: { userId: user.id }, select: { role: true } },
      pages: {
        where: { archived: false },
        orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
        select: PAGE_SELECT,
      },
    },
  });

  if (!workspace) redirect('/workspaces');

  const isMember = workspace.ownerId === user.id || workspace.members.length > 0;
  let pageRows: PageRow[] = workspace.pages;

  if (!isMember) {
    const permitted = await prisma.pagePermission.findMany({
      where: {
        userId: user.id,
        page: { workspaceId: workspace.id, archived: false },
      },
      select: { page: { select: PAGE_SELECT } },
    });
    pageRows = permitted.map((entry) => entry.page);
    if (pageRows.length === 0) redirect('/workspaces');
  }

  const workspaceRows = await prisma.workspace.findMany({
    where: { OR: [{ ownerId: user.id }, { members: { some: { userId: user.id } } }] },
    orderBy: { updatedAt: 'desc' },
    include: { members: { where: { userId: user.id }, select: { role: true } } },
  });

  const switcherWorkspaces = workspaceRows.map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    icon: row.icon,
    role: row.ownerId === user.id ? 'OWNER' : row.members[0]?.role ?? 'MEMBER',
  }));

  // Users who only have explicit page permissions are not workspace members,
  // but the shared workspace must still be reachable from the navigation.
  if (!switcherWorkspaces.some((item) => item.id === workspace.id)) {
    switcherWorkspaces.unshift({
      id: workspace.id,
      name: workspace.name,
      slug: workspace.slug,
      icon: workspace.icon,
      role: isMember
        ? workspace.ownerId === user.id
          ? 'OWNER'
          : workspace.members[0]?.role ?? 'MEMBER'
        : 'SHARED',
    });
  }

  return (
    <WorkspaceShell
      workspace={{
        id: workspace.id,
        name: workspace.name,
        slug: workspace.slug,
        icon: workspace.icon,
      }}
      workspaces={switcherWorkspaces}
      pages={buildTree(pageRows)}
      user={user}
      canCreate={isMember}
    >
      {children}
    </WorkspaceShell>
  );
}
