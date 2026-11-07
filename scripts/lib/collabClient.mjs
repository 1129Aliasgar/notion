import crypto from 'crypto';
import WebSocket from 'ws';
import * as Y from 'yjs';
import * as syncProtocol from 'y-protocols/sync';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';

const MESSAGE_SYNC = 0;

/** Signs the same HMAC token format the Next.js API issues. */
export function signCollabToken({ userId, pageId, role = 'EDIT', ttlSeconds = 3600 }) {
  const secret =
    process.env.COLLAB_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    'notion-dev-collab-secret-change-me-32-chars';
  const now = Math.floor(Date.now() / 1000);
  const payload = { userId, pageId, role, iat: now, exp: now + ttlSeconds };
  const payloadPart = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto.createHmac('sha256', secret).update(payloadPart).digest('base64url');
  return `${payloadPart}.${signature}`;
}

/**
 * Minimal y-websocket protocol client used by the load and Redis fan-out
 * scripts. It performs the sync handshake and exposes helpers to write and
 * observe a probe Y.Text on the shared document.
 */
export function createCollabClient({ url, pageId, token }) {
  const doc = new Y.Doc();
  const ws = new WebSocket(
    `${url.replace(/\/$/, '')}/${encodeURIComponent(pageId)}?token=${encodeURIComponent(token)}`
  );

  const state = {
    doc,
    ws,
    synced: false,
    updates: 0,
    closed: false,
  };

  const send = (encoder) => {
    if (ws.readyState === WebSocket.OPEN) ws.send(encoding.toUint8Array(encoder));
  };

  ws.on('open', () => {
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MESSAGE_SYNC);
    syncProtocol.writeSyncStep1(encoder, doc);
    send(encoder);
  });

  ws.on('message', (data) => {
    try {
      const decoder = decoding.createDecoder(new Uint8Array(data));
      const messageType = decoding.readVarUint(decoder);
      if (process.env.DEBUG_COLLAB) {
        console.log('[collab-client] message type', messageType);
      }
      if (messageType !== MESSAGE_SYNC) return;

      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_SYNC);
      const syncType = syncProtocol.readSyncMessage(decoder, encoder, doc, 'remote');
      if (process.env.DEBUG_COLLAB) {
        console.log('[collab-client] sync type', syncType, 'reply length', encoding.length(encoder));
      }

      if (encoding.length(encoder) > 1) send(encoder);
      if (syncType === syncProtocol.messageYjsSyncStep2) state.synced = true;
      if (syncType === syncProtocol.messageYjsUpdate) state.updates += 1;
    } catch (error) {
      console.warn('[collab-client] malformed message:', error.message);
    }
  });

  ws.on('close', () => {
    state.closed = true;
  });
  ws.on('error', () => {
    state.closed = true;
  });

  return {
    ...state,
    get synced() {
      return state.synced;
    },
    get updates() {
      return state.updates;
    },
    get closed() {
      return state.closed;
    },
    write(key, value) {
      const text = doc.getText(key);
      doc.transact(() => {
        text.insert(text.length, value);
      });

      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_SYNC);
      syncProtocol.writeUpdate(encoder, Y.encodeStateAsUpdate(doc));
      send(encoder);
    },
    read(key) {
      return doc.getText(key).toString();
    },
    waitForSync(timeoutMs = 10_000) {
      return waitUntil(() => state.synced, timeoutMs, 'sync handshake');
    },
    waitFor(key, value, timeoutMs = 10_000) {
      return waitUntil(
        () => doc.getText(key).toString().includes(value),
        timeoutMs,
        `${key} to contain ${value}`
      );
    },
    close() {
      try {
        ws.close();
      } catch {
        // ignore
      }
      doc.destroy();
    },
  };
}

export function waitUntil(predicate, timeoutMs, label) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const timer = setInterval(() => {
      if (predicate()) {
        clearInterval(timer);
        resolve(Date.now() - started);
        return;
      }
      if (Date.now() - started > timeoutMs) {
        clearInterval(timer);
        reject(new Error(`Timed out after ${timeoutMs}ms waiting for ${label}`));
      }
    }, 25);
  });
}

export async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} returned ${response.status}`);
  return response.json();
}
