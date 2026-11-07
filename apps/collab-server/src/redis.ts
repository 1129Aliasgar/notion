import Redis from 'ioredis';

export interface RedisHandlers {
  onUpdate: (docName: string, update: Uint8Array) => void;
  onAwareness: (docName: string, update: Uint8Array) => void;
}

export interface RedisBridge {
  enabled: boolean;
  publishUpdate: (docName: string, update: Uint8Array) => void;
  publishAwareness: (docName: string, update: Uint8Array) => void;
  close: () => Promise<void>;
}

const UPDATE_PATTERN = 'notion:doc:*:u';
const AWARENESS_PATTERN = 'notion:doc:*:a';

function channelFor(docName: string, kind: 'u' | 'a'): string {
  return `notion:doc:${encodeURIComponent(docName)}:${kind}`;
}

function parseChannel(channel: string): { docName: string; kind: 'u' | 'a' } | null {
  const match = /^notion:doc:(.+):(u|a)$/.exec(channel);
  if (!match) return null;
  try {
    return { docName: decodeURIComponent(match[1]), kind: match[2] as 'u' | 'a' };
  } catch {
    return null;
  }
}

function toBase64(update: Uint8Array): string {
  return Buffer.from(update).toString('base64');
}

function fromBase64(value: string): Uint8Array {
  return new Uint8Array(Buffer.from(value, 'base64'));
}

/**
 * Redis fan-out for horizontal scaling. Every collaboration instance publishes
 * Yjs updates and awareness deltas; every other instance applies them to its
 * local copy of the document and forwards them to its own sockets.
 */
export function createRedisBridge(
  instanceId: string,
  handlers: RedisHandlers
): RedisBridge {
  const enabled = Boolean(process.env.REDIS_URL || process.env.REDIS_HOST);
  if (!enabled) {
    console.log('[redis] REDIS_HOST not set - running in single-instance mode');
    return {
      enabled: false,
      publishUpdate: () => {},
      publishAwareness: () => {},
      close: async () => {},
    };
  }

  const options = process.env.REDIS_URL
    ? process.env.REDIS_URL
    : {
        host: process.env.REDIS_HOST || 'localhost',
        port: Number(process.env.REDIS_PORT || 6379),
      };

  const pub = new Redis(options as any, { maxRetriesPerRequest: 2 });
  const sub = new Redis(options as any, { maxRetriesPerRequest: 2 });

  let loggedError = false;
  const onError = (scope: string) => (error: Error) => {
    if (!loggedError) {
      console.warn(`[redis:${scope}] ${error.message} (will retry)`);
      loggedError = true;
    }
  };
  pub.on('error', onError('pub'));
  sub.on('error', onError('sub'));
  pub.on('ready', () => console.log('[redis] publisher connected'));
  sub.on('ready', () => console.log('[redis] subscriber connected'));

  sub.psubscribe(UPDATE_PATTERN, AWARENESS_PATTERN).catch((error) => {
    console.warn('[redis] psubscribe failed:', error.message);
  });

  sub.on('pmessage', (_pattern, channel, message) => {
    const parsed = parseChannel(channel);
    if (!parsed) return;

    try {
      const payload = JSON.parse(message) as { origin: string; update: string };
      if (!payload.update || payload.origin === instanceId) return;
      const update = fromBase64(payload.update);
      if (parsed.kind === 'u') handlers.onUpdate(parsed.docName, update);
      else handlers.onAwareness(parsed.docName, update);
    } catch {
      // ignore malformed cross-instance messages
    }
  });

  const publish = (channel: string, update: Uint8Array) => {
    if (pub.status !== 'ready') return;
    pub
      .publish(
        channel,
        JSON.stringify({ origin: instanceId, update: toBase64(update) })
      )
      .catch(() => {});
  };

  return {
    enabled: true,
    publishUpdate: (docName, update) => publish(channelFor(docName, 'u'), update),
    publishAwareness: (docName, update) => publish(channelFor(docName, 'a'), update),
    close: async () => {
      await Promise.allSettled([pub.quit(), sub.quit()]);
    },
  };
}
