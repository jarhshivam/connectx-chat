import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { getWsUrl } from '../lib/api';
import { useAuth } from './AuthContext';

type Listener = (payload: any) => void;

interface SocketContextValue {
  connected: boolean;
  sendEvent: (payload: Record<string, any>) => void;
  subscribe: (fn: Listener) => () => void;
}

const SocketContext = createContext<SocketContextValue | null>(null);

export const SocketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [connected, setConnected] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const listenersRef = useRef<Set<Listener>>(new Set());
  const retryRef = useRef(0);
  const timerRef = useRef<number | null>(null);

  const connect = useCallback(() => {
    const token = localStorage.getItem('connectx_access_token');
    if (!token || !user) return;

    const ws = new WebSocket(getWsUrl(token));
    wsRef.current = ws;

    ws.onopen = () => {
      setConnected(true);
      retryRef.current = 0;
    };

    ws.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data);
        listenersRef.current.forEach((fn) => fn(data));
      } catch {
        // ignore malformed frame
      }
    };

    ws.onclose = () => {
      setConnected(false);
      wsRef.current = null;
      if (user) {
        const delay = Math.min(15000, 1000 * Math.pow(2, retryRef.current));
        retryRef.current += 1;
        timerRef.current = window.setTimeout(connect, delay);
      }
    };

    ws.onerror = () => {
      ws.close();
    };
  }, [user]);

  useEffect(() => {
    if (user) {
      connect();
    }
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
      setConnected(false);
    };
  }, [user, connect]);

  // Keepalive ping every 25s
  useEffect(() => {
    const id = window.setInterval(() => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ event: 'ping' }));
      }
    }, 25000);
    return () => clearInterval(id);
  }, []);

  const sendEvent = useCallback((payload: Record<string, any>) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  const subscribe = useCallback((fn: Listener) => {
    listenersRef.current.add(fn);
    return () => {
      listenersRef.current.delete(fn);
    };
  }, []);

  return (
    <SocketContext.Provider value={{ connected, sendEvent, subscribe }}>
      {children}
    </SocketContext.Provider>
  );
};

export function useSocket(): SocketContextValue {
  const ctx = useContext(SocketContext);
  if (!ctx) throw new Error('useSocket must be used inside SocketProvider');
  return ctx;
}
