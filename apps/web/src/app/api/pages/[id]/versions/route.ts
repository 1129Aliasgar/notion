import { NextResponse } from 'next/server';
import { computeStateHash, prisma, resolvePageAccess } from '@notion/shared';
import { getCurrentUser } from '@/lib/session';
import { jsonError, readJson } from '@/lib/api';

const MAX_STATE_BYTES = 8 * 1024 * 1024;

function serializeVersion(version: {
  id: string;
  pageId: string;
  name: string;
  hash: string;
  createdAt: Date;
  createdBy: { id: string; name: string; avatarColor: string };
}) {
  return {
    id: version.id,
    pageId: version.pageId,
    name: version.name,
    hash: version.hash,
    createdAt: version.createdAt,
    createdBy: version.createdBy,
  };
}

export async function GET(
  _request: Request,
  { params }: { params: { id: string } }
) {
  const user = await getCurrentUser();
  if (!user) return jsonError('Unauthorized', 401);

  const access = await resolvePageAccess(user.id, params.id);
  if (!access?.canView) return jsonError('Page not found or access denied', 404);

  const versions = await prisma.namedVersion.findMany({
    where: { pageId: params.id },
    orderBy: { createdAt: 'desc' },
    include: { createdBy: { select: { id: true, name: true, avatarColor: true } } },
  });

  return NextResponse.json(versions.map(serializeVersion));
}

export async function POST(
  request: Request,
  { params }: { params: { id: string } }
) {
  const user = await getCurrentUser();
  if (!user) return jsonError('Unauthorized', 401);

  const access = await resolvePageAccess(user.id, params.id);
  if (!access) return jsonError('Page not found or access denied', 404);
  if (!access.canEdit) return jsonError('Only editors can create versions', 403);

  const body = await readJson<{ name?: string; state?: string }>(request);
  const name = body?.name?.trim();
  if (!name) return jsonError('Version name is required');
  if (!body?.state) return jsonError('Document state is required');

  const state = Buffer.from(body.state, 'base64');
  if (state.length === 0) return jsonError('Document state is empty');
  if (state.length > MAX_STATE_BYTES) return jsonError('Document state is too large', 413);

  const hash = computeStateHash(new Uint8Array(state));

  const version = await prisma.namedVersion.create({
    data: {
      pageId: params.id,
      name: name.slice(0, 120),
      hash,
      ydocState: state,
      createdById: user.id,
    },
    include: { createdBy: { select: { id: true, name: true, avatarColor: true } } },
  });

  return NextResponse.json(serializeVersion(version), { status: 201 });
}
