import { NextResponse } from 'next/server';
import { resolvePageAccess, signCollabToken } from '@notion/shared';
import { getCurrentUser } from '@/lib/session';
import { jsonError } from '@/lib/api';

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return jsonError('Unauthorized', 401);

  const pageId = new URL(request.url).searchParams.get('pageId');
  if (!pageId) return jsonError('pageId is required');

  const access = await resolvePageAccess(user.id, pageId);
  if (!access?.role) return jsonError('Page not found or access denied', 404);

  const token = signCollabToken({ userId: user.id, pageId, role: access.role });

  return NextResponse.json({
    token,
    role: access.role,
    wsUrl: process.env.NEXT_PUBLIC_COLLAB_WS_URL || 'ws://localhost:1234',
    expiresIn: 60 * 60 * 12,
  });
}
