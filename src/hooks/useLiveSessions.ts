import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  PublicTrackerSession,
  StartSessionResponse,
  WsClientMessage,
  WsServerMessage,
} from '../types/tracking';

interface EndedNotification {
  sessionId: string;
  name: string;
  endedAt: number;
}

interface PendingWsRequest {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: number;
}

export function useLiveSessions() {
  const [sessions, setSessions] = useState<PublicTrackerSession[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [endedNotice, setEndedNotice] = useState<EndedNotification | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const heartbeatTimerRef = useRef<number | null>(null);
  const pendingRequestsRef = useRef<Map<string, PendingWsRequest>>(new Map());
  const unmountedRef = useRef(false);

  const fetchSnapshot = useCallback(async () => {
    try {
      const res = await fetch('/api/sessions');
      if (!res.ok) return;
      const raw = await res.text();
      if (!raw) return;
      const data = JSON.parse(raw) as { sessions?: PublicTrackerSession[] };
      if (Array.isArray(data.sessions)) {
        setSessions(data.sessions);
      }
    } catch {
      // Initial snapshot failure will recover via WebSocket reconnect
    } finally {
      setIsLoading(false);
    }
  }, []);

  const connect = useCallback(() => {
    if (unmountedRef.current) return;
    if (
      wsRef.current &&
      (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
    wsRef.current = ws;

    ws.onopen = () => {
      if (unmountedRef.current) return;
      setIsConnected(true);
      setIsLoading(false);

      if (heartbeatTimerRef.current !== null) {
        window.clearInterval(heartbeatTimerRef.current);
      }
      heartbeatTimerRef.current = window.setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ping' } satisfies WsClientMessage));
        }
      }, 25_000);
    };

    ws.onmessage = (event) => {
      if (unmountedRef.current) return;
      try {
        const msg = JSON.parse(event.data as string) as WsServerMessage;
        if (msg.type === 'sessions:init') {
          setSessions(msg.sessions);
          setIsLoading(false);
        } else if (msg.type === 'session:upsert') {
          setSessions((prev) => {
            const exists = prev.some((s) => s.id === msg.session.id);
            if (!exists) {
              return [msg.session, ...prev];
            }
            return prev.map((s) => (s.id === msg.session.id ? msg.session : s));
          });
        } else if (msg.type === 'session:ended') {
          setSessions((prev) => prev.filter((s) => s.id !== msg.sessionId));
          setEndedNotice({
            sessionId: msg.sessionId,
            name: msg.name,
            endedAt: Date.now(),
          });
        } else if (msg.type === 'session:started') {
          const pending = pendingRequestsRef.current.get(msg.requestId);
          if (pending) {
            window.clearTimeout(pending.timer);
            pendingRequestsRef.current.delete(msg.requestId);
            pending.resolve({ session: msg.session, ownerToken: msg.ownerToken } satisfies StartSessionResponse);
          }
        } else if (msg.type === 'session:stopped') {
          const pending = pendingRequestsRef.current.get(msg.requestId);
          if (pending) {
            window.clearTimeout(pending.timer);
            pendingRequestsRef.current.delete(msg.requestId);
            pending.resolve({ ok: true });
          }
        } else if (msg.type === 'session:error') {
          const pending = pendingRequestsRef.current.get(msg.requestId);
          if (pending) {
            window.clearTimeout(pending.timer);
            pendingRequestsRef.current.delete(msg.requestId);
            pending.reject(new Error(msg.error || 'Tracking request failed.'));
          }
        }
      } catch {
        // Ignore non-JSON messages
      }
    };

    ws.onclose = () => {
      if (unmountedRef.current) return;
      setIsConnected(false);
      if (heartbeatTimerRef.current !== null) {
        window.clearInterval(heartbeatTimerRef.current);
        heartbeatTimerRef.current = null;
      }
      for (const [id, pending] of pendingRequestsRef.current.entries()) {
        window.clearTimeout(pending.timer);
        pending.reject(new Error('Live connection closed. Please try again.'));
        pendingRequestsRef.current.delete(id);
      }
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      reconnectTimerRef.current = window.setTimeout(() => {
        connect();
      }, 2000);
    };

    ws.onerror = () => {
      ws.close();
    };
  }, []);

  useEffect(() => {
    unmountedRef.current = false;
    void fetchSnapshot();
    connect();

    return () => {
      unmountedRef.current = true;
      if (reconnectTimerRef.current !== null) window.clearTimeout(reconnectTimerRef.current);
      if (heartbeatTimerRef.current !== null) window.clearInterval(heartbeatTimerRef.current);
      for (const pending of pendingRequestsRef.current.values()) {
        window.clearTimeout(pending.timer);
      }
      pendingRequestsRef.current.clear();
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [connect, fetchSnapshot]);

  const sendLocationViaWs = useCallback(
    (payload: Omit<Extract<WsClientMessage, { type: 'location:update' }>, 'type'>): boolean => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return false;
      ws.send(JSON.stringify({ type: 'location:update', ...payload } satisfies WsClientMessage));
      return true;
    },
    []
  );

  const startSessionViaWs = useCallback(
    (payload: Omit<Extract<WsClientMessage, { type: 'session:start' }>, 'type' | 'requestId'>): Promise<StartSessionResponse> => {
      return new Promise((resolve, reject) => {
        const ws = wsRef.current;
        if (!ws || ws.readyState !== WebSocket.OPEN) {
          reject(new Error('WebSocket connection is not open.'));
          return;
        }
        const requestId = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
        const timer = window.setTimeout(() => {
          pendingRequestsRef.current.delete(requestId);
          reject(new Error('Timed out waiting for tracking server response.'));
        }, 8000);

        pendingRequestsRef.current.set(requestId, {
          resolve: (val) => resolve(val as StartSessionResponse),
          reject,
          timer,
        });

        ws.send(JSON.stringify({ type: 'session:start', requestId, ...payload } satisfies WsClientMessage));
      });
    },
    []
  );

  const stopSessionViaWs = useCallback((sessionId: string, ownerToken: string): Promise<void> => {
    return new Promise((resolve, reject) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        reject(new Error('WebSocket connection is not open.'));
        return;
      }
      const requestId = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const timer = window.setTimeout(() => {
        pendingRequestsRef.current.delete(requestId);
        reject(new Error('Timed out stopping tracking session.'));
      }, 6000);

      pendingRequestsRef.current.set(requestId, {
        resolve: () => resolve(),
        reject,
        timer,
      });

      ws.send(
        JSON.stringify({
          type: 'session:stop',
          requestId,
          sessionId,
          ownerToken,
        } satisfies WsClientMessage)
      );
    });
  }, []);

  const clearEndedNotice = useCallback(() => {
    setEndedNotice(null);
  }, []);

  return {
    sessions,
    isConnected,
    isLoading,
    endedNotice,
    clearEndedNotice,
    sendLocationViaWs,
    startSessionViaWs,
    stopSessionViaWs,
    refreshSessions: fetchSnapshot,
  };
}
