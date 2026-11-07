import { NextResponse } from 'next/server';
import { prisma, resolvePageAccess } from '@notion/shared';
import { getCurrentUser } from '@/lib/session';
import { jsonError } from '@/lib/api';

export async function GET(
  _request: Request,
  { params }: { params: { id: string; versionId: string } }
) {
  const user = await getCurrentUser();
  if (!user) return jsonError('Unauthorized', 401);

  const access = await resolvePageAccess(user.id, params.id);
  if (!access?.canView) return jsonError('Page not found or access denied', 404);

  const version = await prisma.namedVersion.findFirst({
    where: { id: params.versionId, pageId: params.id },
    include: { createdBy: { select: { id: true, name: true, avatarColor: true } } },
  });
  if (!version) return jsonError('Version not found', 404);

  return NextResponse.json({
    id: version.id,
    pageId: version.pageId,
    name: version.name,
    hash: version.hash,
    createdAt: version.createdAt,
    createdBy: version.createdBy,
    state: Buffer.from(version.ydocState).toString('base64'),
  });
}
