import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { prisma } from '@notion/shared';
import { ArrowRight, Clock, FileText, ShieldCheck, Users } from 'lucide-react';
import { getCurrentUser } from '@/lib/session';
import { Avatar } from '@/components/ui/Avatar';
import { NewPageButton } from '@/components/workspace/NewPageButton';
import { ImportFileButton } from '@/components/workspace/ImportFileButton';
import { formatRelative } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export default async function WorkspaceHomePage({ params }: { params: { slug: string } }) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const workspace = await prisma.workspace.findUnique({
    where: { slug: params.slug },
    include: {
      owner: { select: { id: true, name: true, email: true, avatarColor: true } },
      members: {
        include: { user: { select: { id: true, name: true, email: true, avatarColor: true } } },
        orderBy: { createdAt: 'asc' },
      },
    },
  });
  if (!workspace) notFound();

  const isMember = workspace.ownerId === user.id || workspace.members.some((m) => m.userId === user.id);
  const permittedIds = isMember
    ? null
    : (
        await prisma.pagePermission.findMany({
          where: { userId: user.id, page: { workspaceId: workspace.id, archived: false } },
          select: { pageId: true },
        })
      ).map((entry) => entry.pageId);

  if (permittedIds && permittedIds.length === 0) redirect('/workspaces');

  const pages = await prisma.page.findMany({
    where: {
      workspaceId: workspace.id,
      archived: false,
      ...(permittedIds ? { id: { in: permittedIds } } : {}),
    },
    orderBy: { updatedAt: 'desc' },
    include: {
      createdBy: { select: { name: true, avatarColor: true } },
      _count: { select: { threads: true, versions: true } },
    },
    take: 8,
  });

  const role = workspace.ownerId === user.id ? 'OWNER' : workspace.members.find((m) => m.userId === user.id)?.role ?? 'GUEST';
  const totalPages = await prisma.page.count({
    where: {
      workspaceId: workspace.id,
      archived: false,
      ...(permittedIds ? { id: { in: permittedIds } } : {}),
    },
  });

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-4xl px-6 py-10">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-notion-100 text-4xl dark:bg-notion-800">
              {workspace.icon}
            </span>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-notion-400">
                Workspace
              </p>
              <h1 className="mt-0.5 text-[34px] font-bold leading-tight tracking-[-0.03em] text-notion-900 dark:text-notion-50">
                {workspace.name}
              </h1>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-[12px] text-notion-500 dark:text-notion-400">
                <span className="inline-flex items-center gap-1">
                  <FileText className="h-3.5 w-3.5" /> {totalPages} pages
                </span>
                <span className="inline-flex items-center gap-1">
                  <Users className="h-3.5 w-3.5" /> {workspace.members.length} members
                </span>
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5" /> {role}
                </span>
              </div>
            </div>
          </div>

          {isMember && (
            <div className="flex flex-wrap items-start justify-end gap-2">
              <ImportFileButton
                workspaceId={workspace.id}
                workspaceSlug={workspace.slug}
                placement="toolbar"
              />
              <NewPageButton workspaceId={workspace.id} workspaceSlug={workspace.slug} />
            </div>
          )}
        </div>

        <div className="mt-9 grid gap-6 lg:grid-cols-[1.6fr_1fr]">
          <section>
            <div className="mb-2 flex items-center gap-2">
              <Clock className="h-4 w-4 text-notion-400" />
              <h2 className="text-[12px] font-semibold uppercase tracking-[0.12em] text-notion-500 dark:text-notion-400">
                Recently edited
              </h2>
            </div>

            {pages.length === 0 ? (
              <div className="rounded-xl border border-dashed border-notion-300 bg-white px-6 py-12 text-center dark:border-notion-700 dark:bg-notion-900">
                <span className="text-2xl">📄</span>
                <p className="mt-2 text-[13px] font-medium text-notion-700 dark:text-notion-200">
                  This workspace is empty
                </p>
                <p className="mt-1 text-[12px] text-notion-500 dark:text-notion-400">
                  Create the first page to start collaborating.
                </p>
                {isMember && (
                  <div className="mt-4 flex justify-center">
                    <NewPageButton
                      workspaceId={workspace.id}
                      workspaceSlug={workspace.slug}
                      label="Create first page"
                    />
                  </div>
                )}
              </div>
            ) : (
              <div className="overflow-hidden rounded-xl border border-notion-200 bg-white dark:border-notion-800 dark:bg-notion-900">
                {pages.map((page, index) => (
                  <Link
                    key={page.id}
                    href={`/w/${workspace.slug}/p/${page.id}`}
                    className={`group flex items-center gap-3 px-4 py-3.5 transition hover:bg-notion-50 dark:hover:bg-notion-800/60 ${
                      index > 0 ? 'border-t border-notion-100 dark:border-notion-800' : ''
                    }`}
                  >
                    <span className="text-xl">{page.icon}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-medium text-notion-800 dark:text-notion-100">
                        {page.title}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-notion-400">
                        Edited {formatRelative(page.updatedAt)} · {page._count.threads} comments ·{' '}
                        {page._count.versions} versions
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Avatar name={page.createdBy.name} color={page.createdBy.avatarColor} size="xs" />
                      <ArrowRight className="h-3.5 w-3.5 text-notion-300 transition-transform group-hover:translate-x-0.5 dark:text-notion-600" />
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>

          <section>
            <div className="mb-2 flex items-center gap-2">
              <Users className="h-4 w-4 text-notion-400" />
              <h2 className="text-[12px] font-semibold uppercase tracking-[0.12em] text-notion-500 dark:text-notion-400">
                Members
              </h2>
            </div>

            <div className="overflow-hidden rounded-xl border border-notion-200 bg-white dark:border-notion-800 dark:bg-notion-900">
              <div className="flex items-center gap-2.5 border-b border-notion-100 px-3.5 py-3 dark:border-notion-800">
                <Avatar name={workspace.owner.name} color={workspace.owner.avatarColor} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12px] font-medium text-notion-800 dark:text-notion-100">
                    {workspace.owner.name}
                  </p>
                  <p className="truncate text-[10px] text-notion-400">{workspace.owner.email}</p>
                </div>
                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                  Owner
                </span>
              </div>

              {workspace.members
                .filter((member) => member.userId !== workspace.ownerId)
                .map((member) => (
                  <div
                    key={member.userId}
                    className="flex items-center gap-2.5 border-b border-notion-100 px-3.5 py-3 last:border-0 dark:border-notion-800"
                  >
                    <Avatar name={member.user.name} color={member.user.avatarColor} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12px] font-medium text-notion-800 dark:text-notion-100">
                        {member.user.name}
                      </p>
                      <p className="truncate text-[10px] text-notion-400">{member.user.email}</p>
                    </div>
                    <span className="rounded bg-notion-100 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-notion-500 dark:bg-notion-800 dark:text-notion-400">
                      {member.role}
                    </span>
                  </div>
                ))}

              {workspace.members.length <= 1 && (
                <p className="px-3.5 py-4 text-[11px] leading-5 text-notion-400">
                  Share a page with a teammate to collaborate. They can be a viewer, commenter or
                  editor.
                </p>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
