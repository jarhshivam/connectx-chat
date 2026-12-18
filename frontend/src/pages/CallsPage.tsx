import React, { useEffect, useState } from 'react';
import { Phone, PhoneIncoming, PhoneMissed, PhoneOutgoing, Users, Video, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { profileToUser } from '../lib/chatService';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { Avatar } from '../components/Avatar';
import { CallRecord, User, UserProfile } from '../types';
import { ActiveCallState } from '../components/CallOverlay';
import { GroupCallState } from '../components/GroupCallOverlay';
import { MeteredFrame } from '../components/MeteredFrame';

interface CallsPageProps {
  onStartCall: (call: ActiveCallState) => void;
  onStartGroupCall: (call: GroupCallState) => void;
}

export const CallsPage: React.FC<CallsPageProps> = ({ onStartCall, onStartGroupCall }) => {
  const { user } = useAuth();
  const { sendEvent } = useSocket();
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [showConfModal, setShowConfModal] = useState(false);
  const [confTitle, setConfTitle] = useState('Team Conference');
  const [confType, setConfType] = useState<'video' | 'voice'>('video');
  const [contacts, setContacts] = useState<User[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [meteredRoomUrl, setMeteredRoomUrl] = useState<string | null>(null);
  const [showMeteredModal, setShowMeteredModal] = useState(false);
  const [roomInput, setRoomInput] = useState('connectox.metered.live/connectx-room');

  useEffect(() => {
    if (!user) return;
    (async () => {
      const { data } = await supabase
        .from('calls')
        .select('*, caller:profiles!calls_caller_id_fkey(*), callee:profiles!calls_callee_id_fkey(*)')
        .or(`caller_id.eq.${user.id},callee_id.eq.${user.id}`)
        .order('started_at', { ascending: false })
        .limit(50);
      if (data) {
        setCalls(
          data.map((c: any) => {
            const isOut = c.caller_id === user.id;
            const peerProf = isOut ? c.callee : c.caller;
            return {
              id: c.id,
              caller_id: c.caller_id,
              callee_id: c.callee_id,
              direction: isOut ? 'outgoing' : 'incoming',
              call_type: c.call_type,
              status: c.status,
              started_at: c.started_at,
              ended_at: c.ended_at,
              duration_seconds: c.duration_seconds,
              peer: peerProf ? profileToUser(peerProf as UserProfile) : null,
            };
          })
        );
      }
    })();
  }, [user?.id]);

  const openConfModal = async () => {
    setShowConfModal(true);
    if (!user) return;
    const { data } = await supabase.from('profiles').select('*').neq('id', user.id).eq('is_active', true).limit(50);
    if (data) setContacts(data.map((p: any) => profileToUser(p as UserProfile)));
  };

  const launchConference = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const roomId = `conf-${Date.now()}`;
    sendEvent({
      event: 'group-call:invite',
      roomId,
      title: confTitle.trim() || 'ConnectX Conference',
      callType: confType,
      hostName: user.profile.display_name,
      memberIds: selectedIds,
    });
    setShowConfModal(false);
    onStartGroupCall({ roomId, title: confTitle.trim() || 'ConnectX Conference', callType: confType });
  };

  return (
    <div className="flex flex-col h-full">
      <header className="px-4 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight bg-gradient-to-r from-brand-500 to-accent-400 bg-clip-text text-transparent">Calls</h1>
          <p className="text-[11px] text-zinc-500">1-to-1, Conference & Video Rooms</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowMeteredModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-emerald-600 text-white text-xs font-semibold shadow-glow"
          >
            <Video className="w-4 h-4" />
            Room
          </button>
          <button
            onClick={openConfModal}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-gradient-to-r from-brand-600 to-accent-500 text-white text-xs font-semibold shadow-glow"
          >
            <Users className="w-4 h-4" />
            Conference
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-3 py-3 pb-24 space-y-2">
        {calls.length === 0 ? (
          <div className="text-center py-16 text-zinc-500">
            <Phone className="w-10 h-10 mx-auto mb-3 opacity-40" />
            <p className="text-sm font-medium">No recent calls</p>
            <p className="text-xs mt-1">Start a 1-to-1 call, Conference, or Metered Video Room.</p>
          </div>
        ) : (
          calls.map((c) => (
            <div
              key={c.id}
              className="flex items-center justify-between p-3.5 rounded-3xl bg-white/85 dark:bg-white/[0.04] border border-zinc-200/70 dark:border-white/[0.07] shadow-sm"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Avatar name={c.peer?.profile.display_name || 'User'} src={c.peer?.profile.avatar_url} />
                <div className="min-w-0">
                  <p className="font-semibold text-sm truncate">{c.peer?.profile.display_name || 'Unknown'}</p>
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

      {showConfModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-5 w-full max-w-md max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-bold text-base">Start Conference Call</h3>
              <button onClick={() => setShowConfModal(false)}><X className="w-5 h-5 text-zinc-400" /></button>
            </div>
            <form onSubmit={launchConference} className="space-y-3 flex-1 overflow-y-auto">
              <input
                type="text"
                value={confTitle}
                onChange={(e) => setConfTitle(e.target.value)}
                placeholder="Conference title"
                className="w-full px-3.5 py-2.5 rounded-2xl bg-zinc-100 dark:bg-zinc-800 text-sm outline-none"
              />
              <div className="flex gap-2">
                {(['video', 'voice'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setConfType(t)}
                    className={`flex-1 py-2 rounded-xl text-xs font-semibold capitalize ${
                      confType === t ? 'bg-brand-600 text-white' : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-500'
                    }`}
                  >
                    {t} Conference
                  </button>
                ))}
              </div>
              <p className="text-xs font-semibold text-zinc-500">Invite Participants</p>
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {contacts.map((c) => {
                  const checked = selectedIds.includes(c.id);
                  return (
                    <label key={c.id} className="flex items-center gap-3 p-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedIds((prev) =>
                            checked ? prev.filter((id) => id !== c.id) : [...prev, c.id]
                          )
                        }
                      />
                      <Avatar name={c.profile.display_name} src={c.profile.avatar_url} size="sm" />
                      <span className="text-sm font-medium">{c.profile.display_name}</span>
                    </label>
                  );
                })}
              </div>
              <button type="submit" className="w-full py-3 rounded-2xl bg-brand-600 text-white font-semibold text-sm">
                Start Conference
              </button>
            </form>
          </div>
        </div>
      )}

      {showMeteredModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-5 w-full max-w-md space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">Join Metered Video Room</h3>
              <button onClick={() => setShowMeteredModal(false)}><X className="w-5 h-5 text-zinc-400" /></button>
            </div>
            <p className="text-xs text-zinc-500">
              Enter your Metered room URL (e.g. connectox.metered.live/room-name).
            </p>
            <input
              type="text"
              value={roomInput}
              onChange={(e) => setRoomInput(e.target.value)}
              placeholder="connectox.metered.live/connectx-room"
              className="w-full px-3.5 py-2.5 rounded-2xl bg-zinc-100 dark:bg-zinc-800 text-sm outline-none"
            />
            <button
              type="button"
              onClick={() => {
                setShowMeteredModal(false);
                setMeteredRoomUrl(roomInput.trim() || 'connectox.metered.live/connectx-room');
              }}
              className="w-full py-3 rounded-2xl bg-emerald-600 text-white font-semibold text-sm"
            >
              Auto-Join Room
            </button>
          </div>
        </div>
      )}

      {meteredRoomUrl && (
        <MeteredFrame roomURL={meteredRoomUrl} onClose={() => setMeteredRoomUrl(null)} />
      )}
    </div>
  );
};
