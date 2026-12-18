import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MessageSquare, Phone, RefreshCw, Search, ShieldBan, Video } from 'lucide-react';
import { formatApiError, supabase } from '../lib/supabase';
import { profileToUser } from '../lib/chatService';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { Avatar } from '../components/Avatar';
import { User, UserProfile } from '../types';
import { ActiveCallState } from '../components/CallOverlay';

interface ContactsPageProps {
  onStartCall: (call: ActiveCallState) => void;
}

export const ContactsPage: React.FC<ContactsPageProps> = ({ onStartCall }) => {
  const { user } = useAuth();
  const { subscribe, isUserOnline } = useSocket();
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState<User[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const navigate = useNavigate();

  const fetchUsers = useCallback(
    async (q: string) => {
      if (!user) return;
      let req = supabase
        .from('profiles')
        .select('*')
        .neq('id', user.id)
        .eq('is_active', true)
        .order('created_at', { ascending: false })
        .limit(100);

      if (q.trim()) {
        const term = q.trim().replace(/^@/, '');
        req = req.or(`username.ilike.%${term}%,display_name.ilike.%${term}%`);
      }
      const [{ data: list }, { data: blocks }] = await Promise.all([
        req,
        supabase.from('blocked_users').select('blocked_id').eq('blocker_id', user.id),
      ]);
      const blockedSet = new Set((blocks || []).map((b: any) => b.blocked_id));
      if (list) {
        setUsers(list.map((p: any) => profileToUser(p as UserProfile, undefined, blockedSet.has(p.id))));
      }
    },
    [user]
  );

  useEffect(() => {
    fetchUsers(query);
  }, [query, fetchUsers]);

  // Auto-refresh contacts whenever a new profile is created or status changes
  useEffect(() => {
    return subscribe((ev) => {
      if (ev.event === 'presence:update') {
        fetchUsers(query);
      }
    });
  }, [subscribe, fetchUsers, query]);

  const startDirectChat = async (targetUserId: string) => {
    try {
      const { data, error } = await supabase.rpc('create_direct_conversation', {
        target_uid: targetUserId,
      });
      if (error) throw error;
      navigate(`/chat/${data}`);
    } catch (err: any) {
      alert(formatApiError(err, 'Cannot start chat.'));
    }
  };

  const toggleBlock = async (u: User) => {
    if (!user) return;
    if (u.is_blocked) {
      await supabase.from('blocked_users').delete().eq('blocker_id', user.id).eq('blocked_id', u.id);
    } else {
      await supabase.from('blocked_users').insert({ blocker_id: user.id, blocked_id: u.id });
    }
    fetchUsers(query);
  };

  return (
    <div className="flex flex-col h-full">
      <header className="mx-3 mt-2 px-4 py-3 rounded-3xl border border-zinc-200/80 dark:border-white/10 bg-white/85 dark:bg-obsidian-900/85 backdrop-blur-2xl shadow-lg flex items-center justify-between">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight bg-gradient-to-r from-brand-500 to-accent-400 bg-clip-text text-transparent">Contacts</h1>
          <p className="text-[11px] text-zinc-500">Find people on ConnectX</p>
        </div>
        <button
          onClick={async () => {
            setRefreshing(true);
            await fetchUsers(query);
            setRefreshing(false);
          }}
          className="p-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-900 text-zinc-500"
          title="Refresh Contacts"
        >
          <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
        </button>
      </header>

      <div className="px-4 py-2.5">
        <div className="relative">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-3" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name or @username..."
            className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-zinc-100 dark:bg-zinc-900 text-sm outline-none"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 pb-24 space-y-2">
        {users.length === 0 ? (
          <p className="text-center text-xs text-zinc-500 py-12">No other users found yet.</p>
        ) : (
          users.map((u) => {
            const onlineNow = isUserOnline(u.id, u.is_online, u.profile.last_seen);
            return (
            <div
              key={u.id}
              className="flex items-center justify-between p-3.5 rounded-3xl bg-white/85 dark:bg-white/[0.04] border border-zinc-200/70 dark:border-white/[0.07] shadow-sm"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Avatar name={u.profile.display_name} src={u.profile.avatar_url} online={onlineNow} />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="font-semibold text-sm truncate">{u.profile.display_name}</p>
                    <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${
                      onlineNow ? 'bg-emerald-500/15 text-emerald-500' : 'bg-zinc-200/70 dark:bg-zinc-800 text-zinc-400'
                    }`}>
                      {onlineNow ? 'Online' : 'Offline'}
                    </span>
                  </div>
                  <p className="text-xs font-medium text-brand-500 truncate">@{u.username}</p>
                  <p className="text-[11px] text-zinc-500 truncate">{u.profile.status_text}</p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  onClick={() => startDirectChat(u.id)}
                  className="p-2 rounded-xl bg-brand-600/10 text-brand-500 hover:bg-brand-600/20"
                >
                  <MessageSquare className="w-4 h-4" />
                </button>
                <button
                  onClick={() =>
                    onStartCall({
                      mode: 'outgoing',
                      callId: null,
                      callType: 'voice',
                      peer: {
                        id: u.id,
                        username: u.username,
                        display_name: u.profile.display_name,
                        avatar_url: u.profile.avatar_url,
                      },
                    })
                  }
                  className="p-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500"
                >
                  <Phone className="w-4 h-4" />
                </button>
                <button
                  onClick={() =>
                    onStartCall({
                      mode: 'outgoing',
                      callId: null,
                      callType: 'video',
                      peer: {
                        id: u.id,
                        username: u.username,
                        display_name: u.profile.display_name,
                        avatar_url: u.profile.avatar_url,
                      },
                    })
                  }
                  className="p-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500"
                >
                  <Video className="w-4 h-4" />
                </button>
                <button
                  onClick={() => toggleBlock(u)}
                  className={`p-2 rounded-xl ${
                    u.is_blocked ? 'text-rose-500 bg-rose-500/10' : 'text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  <ShieldBan className="w-4 h-4" />
                </button>
              </div>
            </div>
            );
          })
        )}
      </div>
    </div>
  );
};
