import { notFound, redirect } from 'next/navigation';
import { prisma, resolvePageAccess } from '@notion/shared';
import { getCurrentUser } from '@/lib/session';
import { PageEditor } from '@/components/editor/PageEditor';

export const dynamic = 'force-dynamic';

async function loadAncestors(pageId: string, parentId: string | null) {
  const ancestors: Array<{ id: string; title: string; icon: string }> = [];
  let cursor = parentId;
  let guard = 0;

  while (cursor && guard < 24) {
    guard += 1;
    const parent = await prisma.page.findUnique({
      where: { id: cursor },
      select: { id: true, title: true, icon: true, parentId: true, archived: true },
    });
    if (!parent || parent.archived) break;
    ancestors.unshift({ id: parent.id, title: parent.title, icon: parent.icon });
    cursor = parent.parentId;
  }

  return ancestors;
}

export default async function PageView({
  params,
}: {
  params: { slug: string; pageId: string };
}) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const access = await resolvePageAccess(user.id, params.pageId);
  if (!access) redirect('/workspaces');

  if (access.workspaceSlug !== params.slug) {
    redirect(`/w/${access.workspaceSlug}/p/${params.pageId}`);
  }

  const page = await prisma.page.findUnique({
    where: { id: params.pageId },
    include: {
      workspace: { select: { id: true, name: true, slug: true, icon: true } },
      createdBy: { select: { name: true, avatarColor: true } },
    },
  });

  if (!page || page.archived) notFound();

  const ancestors = await loadAncestors(page.id, page.parentId);

  return (
    <PageEditor
      key={page.id}
      page={{
        id: page.id,
        title: page.title,
        icon: page.icon,
        parentId: page.parentId,
        updatedAt: page.updatedAt.toISOString(),
        workspace: page.workspace,
        createdBy: page.createdBy,
      }}
      ancestors={ancestors}
      access={access}
      user={{
        id: user.id,
        name: user.name,
        email: user.email,
        avatarColor: user.avatarColor,
      }}
    />
  );
}
