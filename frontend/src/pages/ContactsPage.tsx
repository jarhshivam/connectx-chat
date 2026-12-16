import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MessageSquare, Phone, Search, ShieldBan, Video } from 'lucide-react';
import { api } from '../lib/api';
import { Avatar } from '../components/Avatar';
import { User } from '../types';
import { ActiveCallState } from '../components/CallOverlay';

interface ContactsPageProps {
  onStartCall: (call: ActiveCallState) => void;
}

export const ContactsPage: React.FC<ContactsPageProps> = ({ onStartCall }) => {
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState<User[]>([]);
  const navigate = useNavigate();

  const fetchUsers = async (q: string) => {
    try {
      const res = await api.get('/api/users/search', { params: { q } });
      setUsers(res.data.users);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    fetchUsers(query);
  }, [query]);

  const startDirectChat = async (targetUserId: number) => {
    try {
      const res = await api.post('/api/chats/direct', { target_user_id: targetUserId });
      navigate(`/chat/${res.data.id}`);
    } catch (err: any) {
      alert(err?.response?.data?.detail || 'Cannot start chat.');
    }
  };

  const toggleBlock = async (u: User) => {
    if (u.is_blocked) {
      await api.delete(`/api/users/${u.id}/block`);
    } else {
      await api.post(`/api/users/${u.id}/block`);
    }
    fetchUsers(query);
  };

  return (
    <div className="flex flex-col h-full">
      <header className="px-4 py-3.5 border-b border-zinc-200 dark:border-zinc-800">
        <h1 className="text-lg font-bold">Contacts</h1>
        <p className="text-xs text-zinc-500">Find people on ConnectX</p>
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

      <div className="flex-1 overflow-y-auto px-3 pb-20 space-y-1.5">
        {users.map((u) => (
          <div
            key={u.id}
            className="flex items-center justify-between p-3 rounded-2xl bg-white dark:bg-zinc-900/70 border border-zinc-200/70 dark:border-zinc-800/70"
          >
            <div className="flex items-center gap-3 min-w-0">
              <Avatar name={u.profile.display_name} src={u.profile.avatar_url} online={u.is_online} />
              <div className="min-w-0">
                <p className="font-semibold text-sm truncate">{u.profile.display_name}</p>
                <p className="text-xs text-zinc-500 truncate">@{u.username} • {u.profile.status_text}</p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={() => startDirectChat(u.id)}
                className="p-2 rounded-xl bg-brand-600/10 text-brand-500 hover:bg-brand-600/20"
                title="Message"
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
                title="Voice Call"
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
                title="Video Call"
              >
                <Video className="w-4 h-4" />
              </button>
              <button
                onClick={() => toggleBlock(u)}
                className={`p-2 rounded-xl ${
                  u.is_blocked ? 'text-rose-500 bg-rose-500/10' : 'text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                }`}
                title={u.is_blocked ? 'Unblock' : 'Block'}
              >
                <ShieldBan className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
