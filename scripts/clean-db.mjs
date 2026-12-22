#!/usr/bin/env node
/**
 * Resets the local Notion demo database to a pristine seeded state.
 *
 * Safety: only runs against localhost/127.0.0.1/::1 databases. Set
 * ALLOW_NON_LOCAL_DB_CLEAN=1 only if you intentionally want to wipe a remote DB.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

function loadDatabaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const envPath = path.join(root, '.env');
  if (!existsSync(envPath)) return null;
  const match = readFileSync(envPath, 'utf8').match(
    /^\s*DATABASE_URL\s*=\s*"?([^"\r\n]+)"?\s*$/m
  );
  return match?.[1] ?? null;
}

const databaseUrl = loadDatabaseUrl();
if (!databaseUrl) {
  console.error('DATABASE_URL is not set. Copy .env.example to .env first.');
  process.exit(1);
}
process.env.DATABASE_URL = databaseUrl;

let parsedUrl;
try {
  parsedUrl = new URL(databaseUrl);
} catch {
  console.error('DATABASE_URL is not a valid URL.');
  process.exit(1);
}

const localHosts = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
if (!localHosts.has(parsedUrl.hostname) && process.env.ALLOW_NON_LOCAL_DB_CLEAN !== '1') {
  console.error(
    `Refusing to clean non-local database host "${parsedUrl.hostname}". ` +
      'Set ALLOW_NON_LOCAL_DB_CLEAN=1 to override intentionally.'
  );
  process.exit(1);
}

const prisma = new PrismaClient();

try {
  const tables = await prisma.$queryRawUnsafe(
    `SELECT table_name
       FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_type = 'BASE TABLE'
        AND table_name <> '_prisma_migrations'
      ORDER BY table_name`
  );

  if (tables.length === 0) {
    console.error('No public tables found. Run "npm run prisma:push" first.');
    process.exitCode = 1;
  } else {
    const quoted = tables.map(({ table_name: name }) => {
      const escaped = String(name).replace(/"/g, '""');
      return `"${escaped}"`;
    });
    console.log(`Cleaning ${tables.length} tables in ${parsedUrl.pathname.replace(/^\//, '')}...`);
    await prisma.$executeRawUnsafe(
      `TRUNCATE TABLE ${quoted.join(', ')} RESTART IDENTITY CASCADE`
    );
    await prisma.$disconnect();

    const seed = spawnSync(process.execPath, [path.join(root, 'prisma', 'seed.js')], {
      cwd: root,
      stdio: 'inherit',
      env: process.env,
    });
    if (seed.status !== 0) {
      console.error('Database cleaned, but seeding failed.');
      process.exit(seed.status ?? 1);
    }

    const verify = new PrismaClient();
    const [users, workspaces, members, pages, archived, permissions, threads, comments, versions, snapshots] =
      await Promise.all([
        verify.user.count(),
        verify.workspace.count(),
        verify.workspaceMember.count(),
        verify.page.count(),
        verify.page.count({ where: { archived: true } }),
        verify.pagePermission.count(),
        verify.commentThread.count(),
        verify.comment.count(),
        verify.namedVersion.count(),
        verify.documentSnapshot.count(),
      ]);
    await verify.$disconnect();

    console.log('Clean database summary:');
    console.log(
      JSON.stringify(
        { users, workspaces, members, pages, archived, permissions, threads, comments, versions, snapshots },
        null,
        2
      )
    );

    if (archived !== 0) {
      console.error('Expected no archived pages after cleanup.');
      process.exitCode = 1;
    }
  }
} finally {
  await prisma.$disconnect().catch(() => {});
}
