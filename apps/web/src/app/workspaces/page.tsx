import Link from 'next/link';
import { redirect } from 'next/navigation';
import { computePageAccess, partitionDocuments, prisma } from '@notion/shared';
import { ArrowUpRight, FileText, Layers, Users } from 'lucide-react';
import { getCurrentUser } from '@/lib/session';
import { Avatar } from '@/components/ui/Avatar';
import { ThemeToggle } from '@/components/ThemeToggle';
import { UserMenu } from '@/components/UserMenu';
import { CreateWorkspaceDialog } from '@/components/workspace/CreateWorkspaceDialog';
import { formatRelative, roleLabel } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export default async function WorkspacesPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const workspaceWhere = {
    OR: [{ ownerId: user.id }, { members: { some: { userId: user.id } } }],
  };

  const [workspaces, accessiblePages] = await Promise.all([
    prisma.workspace.findMany({
      where: workspaceWhere,
      orderBy: { updatedAt: 'desc' },
      include: {
        _count: { select: { pages: true, members: true } },
        members: { where: { userId: user.id }, select: { role: true } },
      },
    }),
    prisma.page.findMany({
      where: {
        archived: false,
        OR: [
          { workspace: workspaceWhere },
          { permissions: { some: { userId: user.id } } },
        ],
      },
      orderBy: { updatedAt: 'desc' },
      include: {
        workspace: {
          select: {
            id: true,
            name: true,
            slug: true,
            icon: true,
            ownerId: true,
            members: { where: { userId: user.id }, select: { userId: true, role: true } },
          },
        },
        createdBy: { select: { id: true, name: true, avatarColor: true } },
        permissions: { where: { userId: user.id }, select: { userId: true, role: true } },
      },
    }),
  ]);

  // Reuse the single access-control implementation instead of duplicating
  // ownership or role logic in the dashboard.
  const documents = accessiblePages.flatMap((page) => {
    const access = computePageAccess(user.id, page);
    if (!access) return [];
    return [{ ...page, access, workspaceOwnerId: page.workspace.ownerId }];
  });
  const { myDocuments, sharedDocuments } = partitionDocuments(user.id, documents);

  const firstName = user.name.split(/\s+/)[0];

  const renderDocuments = (
    items: typeof documents,
    emptyMessage: string,
    shared: boolean
  ) => {
    if (items.length === 0) {
      return (
        <p className="rounded-lg border border-notion-200 bg-white px-4 py-6 text-center text-[13px] text-notion-500 dark:border-notion-800 dark:bg-notion-900 dark:text-notion-400">
          {emptyMessage}
        </p>
      );
    }

    return (
      <div className="overflow-hidden rounded-xl border border-notion-200 bg-white dark:border-notion-800 dark:bg-notion-900">
        {items.map((page, index) => (
          <Link
            key={page.id}
            href={`/w/${page.workspace.slug}/p/${page.id}`}
            className={`flex items-center gap-3 px-4 py-3 transition hover:bg-notion-50 dark:hover:bg-notion-800/60 ${
              index > 0 ? 'border-t border-notion-100 dark:border-notion-800' : ''
            }`}
          >
            <span className="text-lg">{page.icon}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-medium text-notion-800 dark:text-notion-100">
                {page.title}
              </p>
              <p className="truncate text-[11px] text-notion-500 dark:text-notion-400">
                {page.workspace.icon} {page.workspace.name} ·{' '}
                {shared
                  ? `Owner: ${page.createdBy.name}`
                  : `Created by ${page.createdBy.name}`}
              </p>
            </div>
            <div className="hidden items-center gap-2 sm:flex">
              {shared && page.access.role ? (
                <span
                  data-role={page.access.role}
                  title={roleLabel(page.access.role)}
                  className="rounded bg-notion-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-notion-500 dark:bg-notion-800 dark:text-notion-400"
                >
                  {page.access.role}
                </span>
              ) : (
                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                  Owner
                </span>
              )}
              <Avatar name={page.createdBy.name} color={page.createdBy.avatarColor} size="xs" />
              <span className="text-[11px] text-notion-400">
                {formatRelative(page.updatedAt)}
              </span>
            </div>
          </Link>
        ))}
      </div>
    );
  };

  return (
    <main className="min-h-screen bg-notion-50 dark:bg-notion-950">
      <header className="sticky top-0 z-20 border-b border-notion-150 bg-notion-50/85 backdrop-blur-md dark:border-notion-800 dark:bg-notion-950/85">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-5">
          <Link href="/workspaces" className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-notion-900 text-[13px] font-black text-white dark:bg-white dark:text-notion-950">
              N
            </span>
            <span className="text-[15px] font-semibold tracking-tight text-notion-900 dark:text-notion-50">
              Notion
            </span>
          </Link>

          <div className="flex items-center gap-2">
            <ThemeToggle />
            <UserMenu user={user} compact />
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-5 py-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[12px] font-medium uppercase tracking-wider text-notion-400">
              {new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
            </p>
            <h1 className="mt-1 text-[32px] font-bold tracking-[-0.03em] text-notion-900 dark:text-notion-50">
              Welcome back, {firstName}
            </h1>
            <p className="mt-1.5 text-[13px] text-notion-500 dark:text-notion-400">
              Pick a workspace, open your documents, or catch up on pages shared with you.
            </p>
          </div>
          <CreateWorkspaceDialog />
        </div>

        <section className="mt-9">
          <div className="mb-3 flex items-center gap-2">
            <Layers className="h-4 w-4 text-notion-400" />
            <h2 className="text-[13px] font-semibold uppercase tracking-wider text-notion-500 dark:text-notion-400">
              Your workspaces
            </h2>
            <span className="rounded-full bg-notion-150 px-2 py-0.5 text-[10px] font-semibold text-notion-500 dark:bg-notion-800 dark:text-notion-400">
              {workspaces.length}
            </span>
          </div>

          {workspaces.length === 0 ? (
            <div className="rounded-xl border border-dashed border-notion-300 bg-white px-8 py-14 text-center dark:border-notion-700 dark:bg-notion-900">
              <span className="text-3xl">???</span>
              <h3 className="mt-3 text-[15px] font-semibold text-notion-800 dark:text-notion-100">
                No workspaces yet
              </h3>
              <p className="mx-auto mt-1 max-w-sm text-[13px] text-notion-500 dark:text-notion-400">
                Create your first workspace to start writing and collaborating in real time.
              </p>
              <div className="mt-4 flex justify-center">
                <CreateWorkspaceDialog label="Create your first workspace" />
              </div>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {workspaces.map((workspace) => {
                const role =
                  workspace.ownerId === user.id
                    ? 'OWNER'
                    : workspace.members[0]?.role || 'MEMBER';

                return (
                  <Link
                    key={workspace.id}
                    href={`/w/${workspace.slug}`}
                    className="group rounded-xl border border-notion-200 bg-white p-4 transition-all hover:-translate-y-0.5 hover:border-notion-300 hover:shadow-panel dark:border-notion-800 dark:bg-notion-900 dark:hover:border-notion-700"
                  >
                    <div className="flex items-start justify-between">
                      <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-notion-100 text-xl dark:bg-notion-800">
                        {workspace.icon}
                      </span>
                      <ArrowUpRight className="h-4 w-4 text-notion-300 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 dark:text-notion-600" />
                    </div>
                    <h3 className="mt-3 truncate text-[14px] font-semibold text-notion-900 dark:text-notion-50">
                      {workspace.name}
                    </h3>
                    <div className="mt-2 flex items-center gap-3 text-[11px] text-notion-500 dark:text-notion-400">
                      <span className="inline-flex items-center gap-1">
                        <FileText className="h-3 w-3" />
                        {workspace._count.pages} pages
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3 w-3" />
                        {workspace._count.members}
                      </span>
                      <span className="rounded bg-notion-100 px-1.5 py-0.5 font-medium uppercase tracking-wide dark:bg-notion-800">
                        {role}
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        <section id="my-documents" data-testid="my-documents" className="mt-10">
          <div className="mb-3 flex items-center gap-2">
            <FileText className="h-4 w-4 text-notion-400" />
            <h2 className="text-[13px] font-semibold uppercase tracking-wider text-notion-500 dark:text-notion-400">
              My Documents
            </h2>
            <span className="rounded-full bg-notion-150 px-2 py-0.5 text-[10px] font-semibold text-notion-500 dark:bg-notion-800 dark:text-notion-400">
              {myDocuments.length}
            </span>
          </div>
          {renderDocuments(
            myDocuments,
            'Documents you create appear here.',
            false
          )}
        </section>

        <section id="shared-with-me" data-testid="shared-with-me" className="mt-10">
          <div className="mb-3 flex items-center gap-2">
            <Users className="h-4 w-4 text-notion-400" />
            <h2 className="text-[13px] font-semibold uppercase tracking-wider text-notion-500 dark:text-notion-400">
              Shared With Me
            </h2>
            <span className="rounded-full bg-notion-150 px-2 py-0.5 text-[10px] font-semibold text-notion-500 dark:bg-notion-800 dark:text-notion-400">
              {sharedDocuments.length}
            </span>
          </div>
          {renderDocuments(
            sharedDocuments,
            'No documents have been shared with you yet.',
            true
          )}
        </section>

        <div className="mt-10 rounded-xl border border-indigo-100 bg-indigo-50/60 px-5 py-4 dark:border-indigo-950 dark:bg-indigo-950/30">
          <p className="text-[13px] font-semibold text-indigo-900 dark:text-indigo-200">
            Try real-time collaboration
          </p>
          <p className="mt-1 text-[12px] leading-5 text-indigo-700/80 dark:text-indigo-300/80">
            Open the same page in two browser windows (one incognito) and sign in as different demo
            users. Type in both at once to see Yjs merge edits without conflicts, then watch the
            cursors and avatars update.
          </p>
        </div>
      </div>
    </main>
  );
}
