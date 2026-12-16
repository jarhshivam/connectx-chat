import React, { useEffect, useState } from 'react';
import { Phone, PhoneIncoming, PhoneMissed, PhoneOutgoing, Video } from 'lucide-react';
import { api } from '../lib/api';
import { Avatar } from '../components/Avatar';
import { CallRecord } from '../types';
import { ActiveCallState } from '../components/CallOverlay';

interface CallsPageProps {
  onStartCall: (call: ActiveCallState) => void;
}

export const CallsPage: React.FC<CallsPageProps> = ({ onStartCall }) => {
  const [calls, setCalls] = useState<CallRecord[]>([]);

  useEffect(() => {
    api.get('/api/calls/history').then((res) => setCalls(res.data.calls)).catch(() => {});
  }, []);

  return (
    <div className="flex flex-col h-full">
      <header className="px-4 py-3.5 border-b border-zinc-200 dark:border-zinc-800">
        <h1 className="text-lg font-bold">Calls</h1>
        <p className="text-xs text-zinc-500">Voice & Video call history</p>
      </header>

      <div className="flex-1 overflow-y-auto px-3 py-3 pb-20 space-y-2">
        {calls.length === 0 ? (
          <div className="text-center py-16 text-zinc-500">
            <Phone className="w-10 h-10 mx-auto mb-3 opacity-40" />
            <p className="text-sm font-medium">No recent calls</p>
            <p className="text-xs mt-1">Start a voice or video call from any chat or contact.</p>
          </div>
        ) : (
          calls.map((c) => (
            <div
              key={c.id}
              className="flex items-center justify-between p-3 rounded-2xl bg-white dark:bg-zinc-900/70 border border-zinc-200/70 dark:border-zinc-800/70"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Avatar
                  name={c.peer?.profile.display_name || 'User'}
                  src={c.peer?.profile.avatar_url}
                />
                <div className="min-w-0">
                  <p className="font-semibold text-sm truncate">
                    {c.peer?.profile.display_name || 'Unknown'}
                  </p>
                  <div className="flex items-center gap-1.5 text-xs text-zinc-500 mt-0.5">
                    {c.status === 'missed' || c.status === 'rejected' ? (
                      <PhoneMissed className="w-3.5 h-3.5 text-rose-500" />
                    ) : c.direction === 'outgoing' ? (
                      <PhoneOutgoing className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <PhoneIncoming className="w-3.5 h-3.5 text-brand-500" />
                    )}
                    <span className="capitalize">{c.status}</span>
                    {c.duration_seconds > 0 && <span>• {c.duration_seconds}s</span>}
                    <span>• {new Date(c.started_at).toLocaleDateString()}</span>
                  </div>
                </div>
              </div>
              {c.peer && (
                <button
                  onClick={() =>
                    onStartCall({
                      mode: 'outgoing',
                      callId: null,
                      callType: c.call_type,
                      peer: {
                        id: c.peer!.id,
                        username: c.peer!.username,
                        display_name: c.peer!.profile.display_name,
                        avatar_url: c.peer!.profile.avatar_url,
                      },
                    })
                  }
                  className="p-2.5 rounded-xl bg-brand-600/10 text-brand-500"
                >
                  {c.call_type === 'video' ? <Video className="w-4 h-4" /> : <Phone className="w-4 h-4" />}
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
