import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Archive,
  Bell,
  BellOff,
  Pin,
  Plus,
  Search,
  Users,
  X,
  Check,
  CheckCheck,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { Avatar } from '../components/Avatar';
import { BrandLogo } from '../components/BrandLogo';
import { AppNotification, Conversation, User } from '../types';

export const ChatsPage: React.FC = () => {
  const { user } = useAuth();
  const { subscribe, connected } = useSocket();
  const navigate = useNavigate();

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [search, setSearch] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [typingMap, setTypingMap] = useState<Record<number, boolean>>({});
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [contacts, setContacts] = useState<User[]>([]);
  const [selectedMembers, setSelectedMembers] = useState<number[]>([]);
  const [showNotifs, setShowNotifs] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  const loadNotifications = useCallback(async () => {
    try {
      const res = await api.get('/api/notifications');
      setNotifications(res.data.notifications);
    } catch {
      // ignore
    }
  }, []);

  const playChime = useCallback(() => {
    if (!user?.profile?.notifications_enabled || user?.profile?.notification_sound === 'silent') return;
    try {
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, ctx.currentTime);
      gain.gain.setValueAtTime(0.06, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.18);
    } catch {
      // ignore audio context block
    }
  }, [user?.profile?.notifications_enabled, user?.profile?.notification_sound]);

  const loadConversations = useCallback(async () => {
    try {
      const res = await api.get('/api/chats', {
        params: { q: search, include_archived: showArchived },
      });
      setConversations(res.data.conversations);
    } catch {
      // ignore transient
    }
  }, [search, showArchived]);

  useEffect(() => {
    loadConversations();
    loadNotifications();
  }, [loadConversations, loadNotifications]);

  useEffect(() => {
    return subscribe((ev) => {
      if (ev.event === 'message:new' && ev.message?.sender_id !== user?.id) {
        playChime();
        loadNotifications();
      }
      if (
        ev.event === 'message:new' ||
        ev.event === 'message:edited' ||
        ev.event === 'message:deleted' ||
        ev.event === 'message:read' ||
        ev.event === 'conversation:updated' ||
        ev.event === 'presence:update'
      ) {
        loadConversations();
      } else if (ev.event === 'typing:start') {
        setTypingMap((p) => ({ ...p, [ev.conversation_id]: true }));
      } else if (ev.event === 'typing:stop') {
        setTypingMap((p) => ({ ...p, [ev.conversation_id]: false }));
      }
    });
  }, [subscribe, loadConversations, loadNotifications, playChime, user?.id]);

  const openGroupModal = async () => {
    setShowGroupModal(true);
    try {
      const res = await api.get('/api/users/search');
      setContacts(res.data.users);
    } catch {
      // ignore
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim()) return;
    try {
      const res = await api.post('/api/chats/groups', {
        name: groupName,
        description: groupDesc,
        member_ids: selectedMembers,
      });
      setShowGroupModal(false);
      setGroupName('');
      setGroupDesc('');
      setSelectedMembers([]);
      navigate(`/chat/${res.data.id}`);
    } catch {
      // ignore
    }
  };

  const togglePref = async (
    e: React.MouseEvent,
    conv: Conversation,
    key: 'is_pinned' | 'is_archived' | 'is_muted'
  ) => {
    e.stopPropagation();
    await api.patch(`/api/chats/${conv.id}/preferences`, { [key]: !conv[key] });
    loadConversations();
  };

  const formatTime = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  return (
    <div className="flex flex-col h-full">
      <header className="px-4 pt-3 pb-2 flex items-center justify-between border-b border-zinc-200 dark:border-zinc-800/80 bg-white/80 dark:bg-zinc-950/80 backdrop-blur-md">
        <div className="flex items-center gap-2.5">
          <BrandLogo size={32} />
          <div>
            <h1 className="text-lg font-bold leading-tight">ConnectX</h1>
            <p className="text-[11px] text-zinc-500 flex items-center gap-1">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  connected ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              {connected ? 'Connected' : 'Reconnecting...'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={async () => {
              setShowNotifs(true);
              await api.post('/api/notifications/read-all').catch(() => {});
              loadNotifications();
            }}
            title="Notifications"
            className="relative p-2 rounded-xl text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
          >
            <Bell className="w-5 h-5" />
            {notifications.some((n) => !n.is_read) && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500" />
            )}
          </button>
          <button
            onClick={() => setShowArchived(!showArchived)}
            title="Toggle Archived"
            className={`p-2 rounded-xl transition ${
              showArchived
                ? 'bg-brand-500/15 text-brand-500'
                : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            <Archive className="w-5 h-5" />
          </button>
          <button
            onClick={openGroupModal}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-brand-600 text-white text-xs font-semibold shadow-sm hover:bg-brand-500 transition"
          >
            <Plus className="w-4 h-4" />
            Group
          </button>
        </div>
      </header>

      <div className="px-4 py-2.5">
        <div className="relative">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search conversations or messages..."
            className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-zinc-100 dark:bg-zinc-900 border border-transparent focus:border-brand-500 outline-none text-sm"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-2 pb-20 space-y-1">
        {conversations.length === 0 ? (
          <div className="text-center py-16 px-6 text-zinc-500">
            <Users className="w-10 h-10 mx-auto mb-3 opacity-40" />
            <p className="font-medium text-sm">No conversations yet</p>
            <p className="text-xs mt-1">Go to Contacts to start a chat or create a group.</p>
          </div>
        ) : (
          conversations.map((conv) => {
            const isOnline = conv.type === 'direct' ? conv.other_user?.is_online : undefined;
            const last = conv.last_message;
            const isMine = last?.sender_id === user?.id;
            const isRead = last?.receipts?.some((r) => r.status === 'read');
            const isDelivered = last?.receipts?.some((r) => r.status === 'delivered');

            return (
              <div
                key={conv.id}
                onClick={() => navigate(`/chat/${conv.id}`)}
                className="group flex items-center gap-3 p-3 rounded-2xl hover:bg-zinc-100 dark:hover:bg-zinc-900/80 active:scale-[0.99] transition cursor-pointer"
              >
                <Avatar name={conv.title} src={conv.avatar_url} online={isOnline} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-semibold text-sm truncate">{conv.title}</span>
                      {conv.is_pinned && <Pin className="w-3.5 h-3.5 text-brand-500 shrink-0" />}
                      {conv.is_muted && <BellOff className="w-3.5 h-3.5 text-zinc-400 shrink-0" />}
                    </div>
                    <span className="text-[11px] text-zinc-400 shrink-0">
                      {formatTime(conv.last_message_at)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 mt-0.5">
                    <div className="flex items-center gap-1 text-xs text-zinc-500 dark:text-zinc-400 truncate">
                      {typingMap[conv.id] ? (
                        <span className="text-brand-500 font-medium">typing...</span>
                      ) : last ? (
                        <>
                          {isMine &&
                            (isRead ? (
                              <CheckCheck className="w-3.5 h-3.5 text-accent-400 shrink-0" />
                            ) : isDelivered ? (
                              <CheckCheck className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                            ) : (
                              <Check className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                            ))}
                          <span className="truncate">
                            {last.is_deleted
                              ? 'Message deleted'
                              : last.content || `Sent ${last.message_type}`}
                          </span>
                        </>
                      ) : (
                        <span>Start chatting</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {conv.unread_count > 0 && (
                        <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-brand-600 text-white text-[11px] font-bold flex items-center justify-center">
                          {conv.unread_count}
                        </span>
                      )}
                      <button
                        onClick={(e) => togglePref(e, conv, 'is_pinned')}
                        className="opacity-0 group-hover:opacity-100 p-1 rounded-lg hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-400"
                        title={conv.is_pinned ? 'Unpin' : 'Pin'}
                      >
                        <Pin className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={(e) => togglePref(e, conv, 'is_archived')}
                        className="opacity-0 group-hover:opacity-100 p-1 rounded-lg hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-400"
                        title={conv.is_archived ? 'Unarchive' : 'Archive'}
                      >
                        <Archive className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {showNotifs && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-5 w-full max-w-md max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-bold text-base">Notifications</h3>
              <button onClick={() => setShowNotifs(false)} className="p-1 text-zinc-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto space-y-2">
              {notifications.length === 0 ? (
                <p className="text-sm text-zinc-500 text-center py-8">No notifications yet.</p>
              ) : (
                notifications.map((n) => (
                  <div
                    key={n.id}
                    className="p-3 rounded-2xl bg-zinc-100 dark:bg-zinc-800/70 text-xs space-y-0.5"
                  >
                    <p className="font-semibold text-sm">{n.title}</p>
                    <p className="text-zinc-500 dark:text-zinc-400">{n.body}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {showGroupModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-5 w-full max-w-md max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-base">New Group</h3>
              <button onClick={() => setShowGroupModal(false)} className="p-1 text-zinc-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateGroup} className="space-y-3 flex-1 overflow-y-auto">
              <input
                type="text"
                required
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="Group name"
                className="w-full px-3.5 py-2.5 rounded-2xl bg-zinc-100 dark:bg-zinc-800 text-sm outline-none"
              />
              <input
                type="text"
                value={groupDesc}
                onChange={(e) => setGroupDesc(e.target.value)}
                placeholder="Description (optional)"
                className="w-full px-3.5 py-2.5 rounded-2xl bg-zinc-100 dark:bg-zinc-800 text-sm outline-none"
              />
              <p className="text-xs font-semibold text-zinc-500 pt-1">Select Members</p>
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {contacts.map((c) => {
                  const checked = selectedMembers.includes(c.id);
                  return (
                    <label
                      key={c.id}
                      className="flex items-center gap-3 p-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedMembers((prev) =>
                            checked ? prev.filter((id) => id !== c.id) : [...prev, c.id]
                          )
                        }
                        className="rounded text-brand-600"
                      />
                      <Avatar name={c.profile.display_name} src={c.profile.avatar_url} size="sm" />
                      <div className="text-sm font-medium">{c.profile.display_name}</div>
                    </label>
                  );
                })}
              </div>
              <button
                type="submit"
                className="w-full py-3 rounded-2xl bg-brand-600 text-white font-semibold text-sm"
              >
                Create Group
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
