import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { avatarColorFor, prisma, uniqueSlug } from '@notion/shared';
import { jsonError, readJson } from '@/lib/api';

const WELCOME_CONTENT = `# Welcome to Notion

This workspace is yours. Everything here is stored in PostgreSQL and synced in real time with Yjs CRDTs over y-websocket.

## Try this first

- Open this page in two browser windows and type in both at once
- Watch the coloured cursors and avatars update live
- Select text and add a comment, then resolve it
- Create a named version from the history panel
- Use the Share button to switch a collaborator between view, comment and edit

> Built with Next.js, Yjs, y-websocket, Prisma, PostgreSQL and Redis.`;

export async function POST(request: Request) {
  const body = await readJson<{ name?: string; email?: string; password?: string }>(request);
  if (!body) return jsonError('Invalid request body');

  const name = body.name?.trim();
  const email = body.email?.trim().toLowerCase();
  const password = body.password ?? '';

  if (!name || name.length < 2) return jsonError('Please enter your full name');
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return jsonError('Please enter a valid email address');
  }
  if (password.length < 8) return jsonError('Password must be at least 8 characters');

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) return jsonError('An account with that email already exists', 409);

  const passwordHash = await bcrypt.hash(password, 10);
  const firstName = name.split(/\s+/)[0];

  const user = await prisma.user.create({
    data: {
      name,
      email,
      passwordHash,
      avatarColor: avatarColorFor(email),
    },
  });

  const workspace = await prisma.workspace.create({
    data: {
      name: `${firstName}'s Workspace`,
      slug: uniqueSlug(firstName),
      icon: '🗂️',
      ownerId: user.id,
      members: { create: { userId: user.id, role: 'OWNER' } },
      pages: {
        create: {
          title: 'Welcome to Notion',
          icon: '👋',
          createdById: user.id,
          initialContent: WELCOME_CONTENT,
        },
      },
    },
  });

  return NextResponse.json(
    { user: { id: user.id, email: user.email, name: user.name }, workspace: { slug: workspace.slug } },
    { status: 201 }
  );
}
