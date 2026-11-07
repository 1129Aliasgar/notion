import 'dotenv/config';
import http from 'http';
import { WebSocketServer } from 'ws';
import { prisma } from '@notion/shared';
import { createCollabServer, type CollabServer } from './server';
import { createRedisBridge, type RedisBridge } from './redis';

const PORT = Number(process.env.PORT || 1234);
const INSTANCE_ID =
  process.env.INSTANCE_ID ||
  `collab-${process.pid}-${Math.random().toString(36).slice(2, 7)}`;

let redis: RedisBridge | null = null;

const collab: CollabServer = createCollabServer({
  instanceId: INSTANCE_ID,
  publishUpdate: (docName, update) => redis?.publishUpdate(docName, update),
  publishAwareness: (docName, update) => redis?.publishAwareness(docName, update),
});

redis = createRedisBridge(INSTANCE_ID, {
  onUpdate: collab.applyRemoteUpdate,
  onAwareness: collab.applyRemoteAwareness,
});

const httpServer = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  if (url.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        ok: true,
        service: 'notion-collab-server',
        instanceId: INSTANCE_ID,
        redis: redis?.enabled ?? false,
        uptimeSeconds: Math.round(process.uptime()),
      })
    );
    return;
  }

  if (url.pathname === '/stats') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(collab.getStats()));
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not found' }));
});

const wss = new WebSocketServer({ server: httpServer });

wss.on('connection', (ws, req) => {
  void collab.handleConnection(ws, req);
});

wss.on('error', (error) => {
  console.error('[collab] websocket server error:', error);
});

const autosaveInterval = setInterval(() => {
  void collab.saveAll();
}, 30_000);

httpServer.listen(PORT, () => {
  console.log('\n============================================================');
  console.log('  NOTION - y-websocket collaboration server');
  console.log(`  instance : ${INSTANCE_ID}`);
  console.log(`  websocket: ws://localhost:${PORT}/<pageId>?token=<token>`);
  console.log(`  health   : http://localhost:${PORT}/health`);
  console.log(`  redis    : ${redis?.enabled ? 'enabled (multi-instance fan-out)' : 'disabled (single instance)'}`);
  console.log('============================================================\n');
});

let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n[collab] ${signal} received - flushing documents...`);

  clearInterval(autosaveInterval);

  try {
    await collab.saveAll();
    await collab.destroyAll();
  } catch (error) {
    console.warn('[collab] shutdown save failed:', error);
  }

  await new Promise<void>((resolve) => wss.close(() => resolve()));
  await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  await redis?.close();
  await prisma.$disconnect();

  console.log('[collab] shutdown complete');
  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => {
  console.error('[collab] unhandled rejection:', reason);
});
