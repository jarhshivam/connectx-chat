import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { useAuth } from './AuthContext';

type Listener = (payload: any) => void;

interface SocketContextValue {
  connected: boolean;
  onlineUserIds: Set<string>;
  isUserOnline: (userId?: string | null, dbIsOnline?: boolean, lastSeen?: string | null) => boolean;
  sendEvent: (payload: Record<string, any>) => void;
  subscribe: (fn: Listener) => () => void;
}

const SocketContext = createContext<SocketContextValue | null>(null);

export const SocketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [connected, setConnected] = useState(false);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const channelRef = useRef<RealtimeChannel | null>(null);
  const listenersRef = useRef<Set<Listener>>(new Set());

  useEffect(() => {
    if (!user) {
      setConnected(false);
      setOnlineUserIds(new Set());
      return;
    }

    const channel = supabase
      .channel('connectx-realtime', {
        config: { broadcast: { self: false }, presence: { key: user.id } },
      })
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState();
        setOnlineUserIds(new Set(Object.keys(state)));
      })
      .on('presence', { event: 'join' }, ({ key }) => {
        if (!key) return;
        setOnlineUserIds((prev) => {
          const next = new Set(prev);
          next.add(key);
          return next;
        });
      })
      .on('presence', { event: 'leave' }, ({ key }) => {
        if (!key) return;
        setOnlineUserIds((prev) => {
          const next = new Set(prev);
          next.delete(key);
          return next;
        });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, (payload) => {
        const eventName =
          payload.eventType === 'INSERT'
            ? 'message:new'
            : payload.eventType === 'UPDATE'
            ? 'message:edited'
            : 'message:deleted';
        const row: any = payload.new || payload.old;
        listenersRef.current.forEach((fn) =>
          fn({ event: eventName, conversation_id: row?.conversation_id, message: row })
        );
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'message_reactions' }, () => {
        listenersRef.current.forEach((fn) => fn({ event: 'message:reaction' }));
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'message_receipts' }, () => {
        listenersRef.current.forEach((fn) => fn({ event: 'message:read' }));
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, (payload) => {
        const row: any = payload.new;
        if (row) {
          listenersRef.current.forEach((fn) =>
            fn({ event: 'presence:update', user_id: row.id, is_online: row.is_online, last_seen: row.last_seen })
          );
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'calls' }, async (payload) => {
        const row: any = payload.new;
        if (!row) return;
        if (payload.eventType === 'INSERT' && row.callee_id === user.id && row.status === 'ringing' && row.offer_sdp) {
          const { data: callerProf } = await supabase
            .from('profiles')
            .select('id, username, display_name, avatar_url')
            .eq('id', row.caller_id)
            .single();
          if (callerProf) {
            listenersRef.current.forEach((fn) =>
              fn({
                event: 'call:incoming',
                call_id: row.id,
                call_type: row.call_type,
                caller: callerProf,
                sdp: row.offer_sdp,
              })
            );
          }
        } else if (payload.eventType === 'UPDATE' && row.caller_id === user.id && row.status === 'active' && row.answer_sdp) {
          listenersRef.current.forEach((fn) =>
            fn({ event: 'call:answer', call_id: row.id, sdp: row.answer_sdp })
          );
        } else if (payload.eventType === 'UPDATE' && (row.status === 'rejected' || row.status === 'ended' || row.status === 'missed')) {
          if (row.caller_id === user.id || row.callee_id === user.id) {
            listenersRef.current.forEach((fn) => fn({ event: 'call:end', call_id: row.id }));
          }
        }
      })
      .on('broadcast', { event: 'signal' }, ({ payload }) => {
        if (!payload) return;
        if (payload.target_user_id && payload.target_user_id !== user.id) return;
        listenersRef.current.forEach((fn) => fn(payload));
      })
      .subscribe(async (status) => {
        const isSub = status === 'SUBSCRIBED';
        setConnected(isSub);
        if (isSub && document.visibilityState === 'visible') {
          await channel.track({ user_id: user.id, online_at: new Date().toISOString() });
        }
      });

    const syncOwnPresence = async (active: boolean) => {
      if (!channelRef.current) return;
      if (active) {
        await channelRef.current.track({ user_id: user.id, online_at: new Date().toISOString() }).catch(() => {});
      } else {
        await channelRef.current.untrack().catch(() => {});
      }
    };

    const onVis = () => syncOwnPresence(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', onVis);

    const capListener = Capacitor.isNativePlatform()
      ? CapApp.addListener('appStateChange', ({ isActive }) => {
          syncOwnPresence(isActive);
        })
      : null;

    channelRef.current = channel;
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      capListener?.then((h) => h.remove()).catch(() => {});
      channel.untrack().catch(() => {});
      supabase.removeChannel(channel);
      channelRef.current = null;
      setConnected(false);
      setOnlineUserIds(new Set());
    };
  }, [user?.id]);

  const isUserOnline = useCallback(
    (userId?: string | null, dbIsOnline?: boolean, lastSeen?: string | null) => {
      if (!userId) return false;
      if (onlineUserIds.has(userId)) return true;
      if (dbIsOnline && lastSeen) {
        const ageMs = Date.now() - new Date(lastSeen).getTime();
        return ageMs >= 0 && ageMs < 60_000;
      }
      return false;
    },
    [onlineUserIds]
  );

  const sendEvent = useCallback(
    (payload: Record<string, any>) => {
      if (!channelRef.current || !user) return;
      channelRef.current.send({
        type: 'broadcast',
        event: 'signal',
        payload: { ...payload, from_user_id: user.id },
      });
    },
    [user]
  );

  const subscribe = useCallback((fn: Listener) => {
    listenersRef.current.add(fn);
    return () => {
      listenersRef.current.delete(fn);
    };
  }, []);

  return (
    <SocketContext.Provider value={{ connected, onlineUserIds, isUserOnline, sendEvent, subscribe }}>
      {children}
    </SocketContext.Provider>
  );
};

export function useSocket(): SocketContextValue {
  const ctx = useContext(SocketContext);
  if (!ctx) throw new Error('useSocket must be used inside SocketProvider');
  return ctx;
}
