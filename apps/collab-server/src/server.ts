import type { IncomingMessage } from 'http';
import { WebSocket, WebSocketServer } from 'ws';
import * as Y from 'yjs';
import * as syncProtocol from 'y-protocols/sync';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import type { PageRole } from '@notion/shared';
import { authorizeConnection } from './auth';
import { loadPageSeed, loadPageSnapshot, pruneSnapshots, savePageSnapshot, seedDocumentFromText } from './persistence';

const MESSAGE_SYNC = 0;
const MESSAGE_AWARENESS = 1;
const MAX_EDITORS_PER_PAGE = 20;
const SAVE_DEBOUNCE_MS = 1_500;
const ROOM_IDLE_TTL_MS = 10_000;

interface ConnectionMeta {
  userId: string;
  role: PageRole;
}

interface DocRoom {
  name: string;
  doc: Y.Doc;
  awareness: awarenessProtocol.Awareness;
  conns: Map<WebSocket, ConnectionMeta>;
  controlledIds: Map<WebSocket, Set<number>>;
  saveTimer: NodeJS.Timeout | null;
  cleanupTimer: NodeJS.Timeout | null;
  updates: number;
  loadedAt: number;
}

export interface CollabServerOptions {
  instanceId: string;
  publishUpdate: (docName: string, update: Uint8Array) => void;
  publishAwareness: (docName: string, update: Uint8Array) => void;
}

export interface CollabServer {
  handleConnection: (ws: WebSocket, req: IncomingMessage) => Promise<void>;
  applyRemoteUpdate: (docName: string, update: Uint8Array) => void;
  applyRemoteAwareness: (docName: string, update: Uint8Array) => void;
  saveAll: () => Promise<void>;
  destroyAll: () => Promise<void>;
  getStats: () => {
    instanceId: string;
    rooms: number;
    connections: number;
    updates: number;
    documents: Array<{
      pageId: string;
      connections: number;
      awarenessStates: number;
      updates: number;
      ageSeconds: number;
    }>;
  };
}

function send(ws: WebSocket, message: Uint8Array): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(message);
  }
}

function syncMessage(write: (encoder: encoding.Encoder) => void): Uint8Array {
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, MESSAGE_SYNC);
  write(encoder);
  return encoding.toUint8Array(encoder);
}

export function createCollabServer(options: CollabServerOptions): CollabServer {
  const rooms = new Map<string, DocRoom>();
  const loading = new Map<string, Promise<DocRoom>>();
  const counters = { connections: 0, updates: 0 };

  function scheduleSave(room: DocRoom): void {
    if (room.saveTimer) clearTimeout(room.saveTimer);
    room.saveTimer = setTimeout(() => {
      room.saveTimer = null;
      void saveRoom(room);
    }, SAVE_DEBOUNCE_MS);
  }

  async function saveRoom(room: DocRoom): Promise<void> {
    if (room.saveTimer) {
      clearTimeout(room.saveTimer);
      room.saveTimer = null;
    }
    const state = Y.encodeStateAsUpdate(room.doc);
    await savePageSnapshot(room.name, state);
  }

  async function destroyRoom(name: string): Promise<void> {
    const room = rooms.get(name);
    if (!room || room.conns.size > 0) return;

    await saveRoom(room);
    await pruneSnapshots(name);
    room.awareness.destroy();
    room.doc.destroy();
    rooms.delete(name);
    console.log(`[collab] room closed page=${name}`);
  }

  async function createRoom(name: string): Promise<DocRoom> {
    const doc = new Y.Doc();
    const awareness = new awarenessProtocol.Awareness(doc);

    const room: DocRoom = {
      name,
      doc,
      awareness,
      conns: new Map(),
      controlledIds: new Map(),
      saveTimer: null,
      cleanupTimer: null,
      updates: 0,
      loadedAt: Date.now(),
    };

    const snapshot = await loadPageSnapshot(name);
    if (snapshot) {
      Y.applyUpdate(doc, snapshot, 'load');
      console.log(`[collab] hydrated page=${name} from PostgreSQL`);
    } else {
      const seed = await loadPageSeed(name);
      if (seed) {
        seedDocumentFromText(doc, seed);
        console.log(`[collab] seeded page=${name} from starter content`);
      }
    }

    doc.on('update', (update: Uint8Array, origin: unknown) => {
      room.updates += 1;
      counters.updates += 1;

      const message = syncMessage((encoder) => syncProtocol.writeUpdate(encoder, update));
      room.conns.forEach((_meta, conn) => {
        if (origin !== conn) send(conn, message);
      });

      if (origin !== 'redis' && origin !== 'load') {
        options.publishUpdate(name, update);
      }
      if (origin !== 'load') {
        scheduleSave(room);
      }
    });

    awareness.on(
      'update',
      (
        changes: { added: number[]; updated: number[]; removed: number[] },
        origin: unknown
      ) => {
        if (origin instanceof WebSocket) {
          let ids = room.controlledIds.get(origin);
          if (!ids) {
            ids = new Set();
            room.controlledIds.set(origin, ids);
          }
          changes.added.forEach((id) => ids!.add(id));
          changes.updated.forEach((id) => ids!.add(id));
          changes.removed.forEach((id) => ids!.delete(id));
        }

        const changed = [...changes.added, ...changes.updated, ...changes.removed];
        if (changed.length === 0) return;

        const update = awarenessProtocol.encodeAwarenessUpdate(awareness, changed);
        const encoder = encoding.createEncoder();
        encoding.writeVarUint(encoder, MESSAGE_AWARENESS);
        encoding.writeVarUint8Array(encoder, update);
        const message = encoding.toUint8Array(encoder);

        room.conns.forEach((_meta, conn) => {
          if (origin !== conn) send(conn, message);
        });

        if (origin !== 'redis') {
          options.publishAwareness(name, update);
        }
      }
    );

    rooms.set(name, room);
    return room;
  }

  function ensureRoom(name: string): Promise<DocRoom> {
    const existing = rooms.get(name);
    if (existing) return Promise.resolve(existing);

    const pending = loading.get(name);
    if (pending) return pending;

    const promise = createRoom(name).finally(() => loading.delete(name));
    loading.set(name, promise);
    return promise;
  }

  function handleMessage(room: DocRoom, ws: WebSocket, data: Uint8Array): void {
    const meta = room.conns.get(ws);
    if (!meta) return;

    try {
      const decoder = decoding.createDecoder(data);
      const messageType = decoding.readVarUint(decoder);

      if (messageType === MESSAGE_SYNC) {
        const syncType = decoding.readVarUint(decoder);

        if (syncType === syncProtocol.messageYjsSyncStep1) {
          // Read-only collaborators are allowed to pull the document state.
          const stateVector = decoding.readVarUint8Array(decoder);
          const response = syncMessage((encoder) =>
            syncProtocol.writeSyncStep2(encoder, room.doc, stateVector)
          );
          send(ws, response);
          return;
        }

        if (
          syncType === syncProtocol.messageYjsSyncStep2 ||
          syncType === syncProtocol.messageYjsUpdate
        ) {
          // Permission enforcement: VIEW and COMMENT sockets cannot mutate.
          if (meta.role !== 'EDIT') return;
          syncProtocol.readUpdate(decoder, room.doc, ws);
        }
        return;
      }

      if (messageType === MESSAGE_AWARENESS) {
        const update = decoding.readVarUint8Array(decoder);
        awarenessProtocol.applyAwarenessUpdate(room.awareness, update, ws);
      }
    } catch (error) {
      console.warn('[collab] malformed message ignored:', error);
    }
  }

  function handleClose(room: DocRoom, ws: WebSocket): void {
    if (!room.conns.has(ws)) return;

    room.conns.delete(ws);
    counters.connections = Math.max(0, counters.connections - 1);

    const controlled = room.controlledIds.get(ws);
    room.controlledIds.delete(ws);
    if (controlled && controlled.size > 0) {
      awarenessProtocol.removeAwarenessStates(room.awareness, Array.from(controlled), null);
    }

    if (room.conns.size === 0) {
      void saveRoom(room);
      room.cleanupTimer = setTimeout(() => {
        if (room.conns.size === 0) void destroyRoom(room.name);
      }, ROOM_IDLE_TTL_MS);
    }
  }

  async function handleConnection(ws: WebSocket, req: IncomingMessage): Promise<void> {
    const url = new URL(req.url || '/', 'http://localhost');
    let pageId = '';
    try {
      pageId = decodeURIComponent(url.pathname.replace(/^\/+/, ''));
    } catch {
      pageId = '';
    }

    // Attach the message listener before any await. Authorization and room
    // loading touch PostgreSQL, and a fast client can send its sync step 1
    // while that work is still in flight. Buffering guarantees the handshake
    // is never lost.
    const pending: Buffer[] = [];
    let activeRoom: DocRoom | null = null;

    const toBuffer = (data: unknown): Buffer =>
      Array.isArray(data)
        ? Buffer.concat(data as Buffer[])
        : Buffer.isBuffer(data)
          ? data
          : Buffer.from(data as ArrayBuffer);

    ws.on('message', (data) => {
      const buffer = toBuffer(data);
      if (!activeRoom) {
        pending.push(buffer);
        return;
      }
      handleMessage(activeRoom, ws, new Uint8Array(buffer));
    });

    if (!pageId) {
      ws.close(4000, 'Missing page id');
      return;
    }

    const auth = await authorizeConnection(url.searchParams.get('token'), pageId).catch(
      () => null
    );
    if (!auth) {
      ws.close(4001, 'Unauthorized');
      return;
    }

    let room: DocRoom;
    try {
      room = await ensureRoom(pageId);
    } catch (error) {
      console.error('[collab] failed to load room:', error);
      ws.close(1011, 'Document unavailable');
      return;
    }

    if (room.conns.size >= MAX_EDITORS_PER_PAGE) {
      ws.close(4004, `Maximum ${MAX_EDITORS_PER_PAGE} editors per page`);
      return;
    }

    if (room.cleanupTimer) {
      clearTimeout(room.cleanupTimer);
      room.cleanupTimer = null;
    }

    room.conns.set(ws, { userId: auth.userId, role: auth.role });
    counters.connections += 1;
    activeRoom = room;

    send(ws, syncMessage((encoder) => syncProtocol.writeSyncStep1(encoder, room.doc)));

    if (room.awareness.getStates().size > 0) {
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_AWARENESS);
      encoding.writeVarUint8Array(
        encoder,
        awarenessProtocol.encodeAwarenessUpdate(
          room.awareness,
          Array.from(room.awareness.getStates().keys())
        )
      );
      send(ws, encoding.toUint8Array(encoder));
    }

    // Replay any messages that arrived while the room was loading.
    pending.splice(0).forEach((buffer) => handleMessage(room, ws, new Uint8Array(buffer)));

    console.log(
      `[collab] connect page=${pageId} user=${auth.userId} role=${auth.role} ` +
        `(${room.conns.size}/${MAX_EDITORS_PER_PAGE})`
    );

    ws.on('close', () => handleClose(room, ws));
    ws.on('error', () => handleClose(room, ws));
  }

  function applyRemoteUpdate(docName: string, update: Uint8Array): void {
    const room = rooms.get(docName);
    if (!room) return;
    Y.applyUpdate(room.doc, update, 'redis');
  }

  function applyRemoteAwareness(docName: string, update: Uint8Array): void {
    const room = rooms.get(docName);
    if (!room) return;
    awarenessProtocol.applyAwarenessUpdate(room.awareness, update, 'redis');
  }

  async function saveAll(): Promise<void> {
    await Promise.allSettled(Array.from(rooms.values()).map((room) => saveRoom(room)));
  }

  async function destroyAll(): Promise<void> {
    for (const room of rooms.values()) {
      if (room.saveTimer) clearTimeout(room.saveTimer);
      if (room.cleanupTimer) clearTimeout(room.cleanupTimer);
      room.awareness.destroy();
      room.doc.destroy();
    }
    rooms.clear();
  }

  function getStats() {
    const documents = Array.from(rooms.values()).map((room) => ({
      pageId: room.name,
      connections: room.conns.size,
      awarenessStates: room.awareness.getStates().size,
      updates: room.updates,
      ageSeconds: Math.round((Date.now() - room.loadedAt) / 1000),
    }));

    return {
      instanceId: options.instanceId,
      rooms: rooms.size,
      connections: counters.connections,
      updates: counters.updates,
      documents,
    };
  }

  return {
    handleConnection,
    applyRemoteUpdate,
    applyRemoteAwareness,
    saveAll,
    destroyAll,
    getStats,
  };
}

export { WebSocketServer };
