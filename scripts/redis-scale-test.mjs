import 'dotenv/config';
import { spawn } from 'child_process';
import { setTimeout as delay } from 'timers/promises';
import { PrismaClient } from '@prisma/client';
import {
  createCollabClient,
  fetchJson,
  signCollabToken,
} from './lib/collabClient.mjs';

const PRIMARY = process.env.SCALE_PRIMARY_URL || 'ws://localhost:1234';
const SECONDARY = process.env.SCALE_SECONDARY_URL || 'ws://localhost:1235';
const PAGE_ID = process.env.SCALE_PAGE_ID || 'page-welcome';
const USER_ID = process.env.SCALE_USER_ID || 'user-alex';

async function waitForHealth(url, timeoutMs = 20_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const health = await fetchJson(url.replace('ws://', 'http://') + '/health');
      if (health.ok) return health;
    } catch {
      // server is still starting
    }
    await delay(250);
  }
  throw new Error(`Collaboration server at ${url} did not become healthy`);
}

async function main() {
  const prisma = new PrismaClient();
  let secondaryProcess = null;

  try {
    const page = await prisma.page.findUnique({
      where: { id: PAGE_ID },
      select: { id: true, title: true },
    });
    if (!page) throw new Error(`Seed page ${PAGE_ID} not found. Run npm run seed first.`);

    const primaryHealth = await waitForHealth(PRIMARY);
    console.log(`Primary   : ${PRIMARY} (${primaryHealth.instanceId})`);

    let secondaryHealth;
    try {
      secondaryHealth = await waitForHealth(SECONDARY, 1_500);
    } catch {
      console.log('Starting a second collab instance on port 1235…');
      secondaryProcess = spawn(
        process.execPath,
        ['apps/collab-server/dist/index.js'],
        {
          cwd: process.cwd(),
          env: {
            ...process.env,
            PORT: '1235',
            INSTANCE_ID: 'scale-test-secondary',
          },
          stdio: 'ignore',
        }
      );
      secondaryHealth = await waitForHealth(SECONDARY);
    }
    console.log(`Secondary : ${SECONDARY} (${secondaryHealth.instanceId})`);

    const token = signCollabToken({ userId: USER_ID, pageId: PAGE_ID, role: 'EDIT' });
    const clientA = createCollabClient({ url: PRIMARY, pageId: PAGE_ID, token });
    const clientB = createCollabClient({ url: SECONDARY, pageId: PAGE_ID, token });

    await Promise.all([clientA.waitForSync(), clientB.waitForSync()]);
    console.log('Both clients completed the Yjs sync handshake.');

    const key = 'scale-probe';
    const marker = `fanout-${Date.now()}`;
    const started = Date.now();
    clientA.write(key, marker);

    await clientB.waitFor(key, marker, 15_000);
    const latency = Date.now() - started;

    console.log(`✅ Redis fan-out verified: ${PRIMARY} -> ${SECONDARY}`);
    console.log(`   marker  : ${marker}`);
    console.log(`   latency : ${latency} ms`);
    console.log(`   updates : A=${clientA.updates} B=${clientB.updates}`);

    clientA.close();
    clientB.close();
  } finally {
    await prisma.$disconnect();
    if (secondaryProcess) {
      secondaryProcess.kill();
      await delay(300);
    }
  }
}

main().catch((error) => {
  console.error('❌ Scale test failed:', error.message);
  process.exit(1);
});
