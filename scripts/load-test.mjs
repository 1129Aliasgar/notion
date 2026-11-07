import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { createCollabClient, fetchJson, signCollabToken } from './lib/collabClient.mjs';

const URL = process.env.LOAD_URL || 'ws://localhost:1234';
const PAGE_ID = process.env.LOAD_PAGE_ID || 'page-welcome';
const USER_ID = process.env.LOAD_USER_ID || 'user-alex';
const CLIENTS = Number(process.env.LOAD_CLIENTS || 8);
const MESSAGES_PER_CLIENT = Number(process.env.LOAD_MESSAGES || 3);

async function main() {
  const prisma = new PrismaClient();
  const clients = [];

  try {
    const page = await prisma.page.findUnique({ where: { id: PAGE_ID }, select: { id: true } });
    if (!page) throw new Error(`Seed page ${PAGE_ID} not found. Run npm run seed first.`);

    const health = await fetchJson(URL.replace('ws://', 'http://') + '/health');
    console.log(`Target: ${URL} (${health.instanceId})`);
    console.log(`Opening ${CLIENTS} concurrent Yjs clients…`);

    const token = signCollabToken({ userId: USER_ID, pageId: PAGE_ID, role: 'EDIT' });
    const started = Date.now();

    for (let index = 0; index < CLIENTS; index += 1) {
      clients.push(createCollabClient({ url: URL, pageId: PAGE_ID, token }));
    }

    await Promise.all(clients.map((client) => client.waitForSync(20_000)));
    const syncMs = Date.now() - started;
    console.log(`All clients synced in ${syncMs} ms.`);

    const runId = Date.now();
    const expected = new Map();

    for (let index = 0; index < CLIENTS; index += 1) {
      const key = `load-${index}`;
      for (let message = 0; message < MESSAGES_PER_CLIENT; message += 1) {
        const marker = `c${index}-m${message}-${runId}`;
        expected.set(`${key}:${marker}`, { key, marker });
        clients[index].write(key, `${marker};`);
      }
    }

    const propagationStarted = Date.now();
    await Promise.all(
      clients.map((client) =>
        Promise.all(
          Array.from(expected.values()).map(({ key, marker }) =>
            client.waitFor(key, marker, 30_000)
          )
        )
      )
    );
    const propagationMs = Date.now() - propagationStarted;

    const totalMessages = expected.size;
    const stats = await fetchJson(URL.replace('ws://', 'http://') + '/stats');

    console.log('\n✅ Load test complete');
    console.log(`   clients          : ${CLIENTS}`);
    console.log(`   messages         : ${totalMessages}`);
    console.log(`   sync time        : ${syncMs} ms`);
    console.log(`   full propagation : ${propagationMs} ms`);
    console.log(`   server updates   : ${stats.updates}`);
    console.log(`   server rooms     : ${stats.rooms}`);
    console.log(`   connections      : ${stats.connections}`);
  } finally {
    clients.forEach((client) => client.close());
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error('❌ Load test failed:', error.message);
  process.exit(1);
});
