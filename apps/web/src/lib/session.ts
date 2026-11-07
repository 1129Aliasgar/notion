import { getServerSession } from 'next-auth';
import { prisma } from '@notion/shared';
import { authOptions } from './auth';

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  avatarColor: string;
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  const session = await getServerSession(authOptions);
  const id = (session?.user as any)?.id;
  if (!id) return null;

  const user = await prisma.user.findUnique({
    where: { id },
    select: { id: true, name: true, email: true, avatarColor: true },
  });

  return user;
}

export async function requireUser(): Promise<SessionUser | null> {
  return getCurrentUser();
}
