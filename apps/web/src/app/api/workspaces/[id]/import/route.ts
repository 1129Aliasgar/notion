import { NextResponse } from 'next/server';
import {
  computeStateHash,
  createYDocStateFromContent,
  prisma,
  resolveWorkspaceRole,
} from '@notion/shared';
import { getCurrentUser } from '@/lib/session';
import { jsonError } from '@/lib/api';
import { validateImportFile } from '@/lib/import-file';

export const runtime = 'nodejs';

export async function POST(request: Request, { params }: { params: { id: string } }) {
  const user = await getCurrentUser();
  if (!user) return jsonError('Unauthorized', 401);

  const role = await resolveWorkspaceRole(user.id, params.id);
  if (!role) return jsonError('You do not have access to this workspace', 403);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError('Invalid upload request. Please choose a file and try again.');
  }

  const file = form.get('file');
  if (!file || typeof file === 'string') {
    return jsonError('Please choose a .txt or .md file to import.');
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const validation = validateImportFile({
    name: file.name ?? '',
    type: file.type ?? '',
    size: file.size ?? bytes.byteLength,
    bytes,
  });

  if (!validation.ok) {
    return jsonError(validation.error, validation.status);
  }

  try {
    const state = createYDocStateFromContent(validation.content, validation.format);
    const hash = computeStateHash(state);
    const siblingCount = await prisma.page.count({
      where: { workspaceId: params.id, parentId: null, archived: false },
    });

    const page = await prisma.$transaction(async (tx) => {
      const created = await tx.page.create({
        data: {
          workspaceId: params.id,
          parentId: null,
          title: validation.title,
          icon: '📄',
          position: siblingCount,
          createdById: user.id,
          initialContent: validation.content,
        },
      });

      // Store the initial Yjs snapshot immediately so imported content is
      // durable even before anyone opens the page or the collab server restarts.
      await tx.documentSnapshot.create({
        data: {
          pageId: created.id,
          hash,
          ydocState: Buffer.from(state),
        },
      });

      return created;
    });

    return NextResponse.json(page, { status: 201 });
  } catch (error) {
    console.error('[import] failed to create imported page:', error);
    return jsonError('Could not import the document. Please try again.', 500);
  }
}
