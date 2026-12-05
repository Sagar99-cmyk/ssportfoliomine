import type { Response } from 'express';

/**
 * In-process SSE hub used by the live Jarvis chat.
 *
 * Two channels exist:
 *  - per visitor session (visitor browser receives admin replies immediately)
 *  - the admin console (receives every visitor message in real time)
 *
 * The hub is intentionally dependency free so it works on a single Node instance
 * (local dev and the Render web service). Multi-instance deployments would need a
 * shared broker, which is documented in the deployment notes.
 */

export interface JarvisEvent {
  type: string;
  [key: string]: unknown;
}

interface Subscriber {
  id: number;
  res: Response;
}

const sessionSubscribers = new Map<string, Set<Subscriber>>();
const adminSubscribers = new Set<Subscriber>();

let subscriberSeq = 0;
let heartbeat: NodeJS.Timeout | null = null;

function ensureHeartbeat(): void {
  if (heartbeat) return;
  heartbeat = setInterval(() => {
    const payload = ': keep-alive\n\n';
    for (const set of sessionSubscribers.values()) {
      for (const subscriber of set) {
        try {
          subscriber.res.write(payload);
        } catch {
          // Broken pipe is cleaned up by the route's close handler.
        }
      }
    }
    for (const subscriber of adminSubscribers) {
      try {
        subscriber.res.write(payload);
      } catch {
        // Ignore.
      }
    }
  }, 25_000);
  heartbeat.unref?.();
}

export function openSse(res: Response, retryMs = 3000): void {
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  res.write(`retry: ${retryMs}\n\n`);
  ensureHeartbeat();
}

export function sendSse(res: Response, event: JarvisEvent): void {
  res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
}

export function subscribeSession(sessionKey: string, res: Response): () => void {
  ensureHeartbeat();
  const set = sessionSubscribers.get(sessionKey) || new Set<Subscriber>();
  const subscriber: Subscriber = { id: ++subscriberSeq, res };
  set.add(subscriber);
  sessionSubscribers.set(sessionKey, set);
  return () => {
    set.delete(subscriber);
    if (!set.size) sessionSubscribers.delete(sessionKey);
  };
}

export function subscribeAdmins(res: Response): () => void {
  ensureHeartbeat();
  const subscriber: Subscriber = { id: ++subscriberSeq, res };
  adminSubscribers.add(subscriber);
  return () => {
    adminSubscribers.delete(subscriber);
  };
}

export function publishToSession(sessionKey: string, event: JarvisEvent): void {
  const set = sessionSubscribers.get(sessionKey);
  if (!set) return;
  for (const subscriber of set) {
    try {
      sendSse(subscriber.res, event);
    } catch {
      set.delete(subscriber);
    }
  }
}

export function publishToAdmins(event: JarvisEvent): void {
  for (const subscriber of adminSubscribers) {
    try {
      sendSse(subscriber.res, event);
    } catch {
      adminSubscribers.delete(subscriber);
    }
  }
}

export function channelStats(): { sessions: number; sessionListeners: number; adminListeners: number } {
  let listeners = 0;
  for (const set of sessionSubscribers.values()) listeners += set.size;
  return {
    sessions: sessionSubscribers.size,
    sessionListeners: listeners,
    adminListeners: adminSubscribers.size,
  };
}
