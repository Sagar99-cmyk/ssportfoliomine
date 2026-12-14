import { useEffect, useRef, useState } from 'react';
import type { SyncMonitorSnapshot } from '../services/contentSyncService';

export function useContentSync(onContentUpdated?: (version: number) => void) {
  const [publishedVersion, setPublishedVersion] = useState<number>(1);
  const [connected, setConnected] = useState<boolean>(false);
  const onUpdateRef = useRef(onContentUpdated);

  useEffect(() => {
    onUpdateRef.current = onContentUpdated;
  }, [onContentUpdated]);

  useEffect(() => {
    let es: EventSource | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let closed = false;

    const connect = () => {
      if (closed || typeof EventSource === 'undefined') return;
      try {
        es = new EventSource('/api/sync/events');
        es.onopen = () => setConnected(true);
        es.onmessage = (msg) => {
          try {
            const data = JSON.parse(msg.data) as {
              type?: string;
              snapshot?: SyncMonitorSnapshot;
            };
            if (data.snapshot?.publishedVersion) {
              setPublishedVersion((prev) => {
                if (data.snapshot!.publishedVersion > prev) {
                  onUpdateRef.current?.(data.snapshot!.publishedVersion);
                }
                return data.snapshot!.publishedVersion;
              });
            }
          } catch {
            // ignore malformed SSE frame
          }
        };
        es.onerror = () => {
          setConnected(false);
          es?.close();
          if (!closed) {
            retryTimer = setTimeout(connect, 4000);
          }
        };
      } catch {
        setConnected(false);
      }
    };

    connect();
    return () => {
      closed = true;
      if (retryTimer) clearTimeout(retryTimer);
      es?.close();
    };
  }, []);

  return { publishedVersion, connected };
}
