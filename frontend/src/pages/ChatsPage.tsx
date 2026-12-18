import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Archive,
  Bell,
  BellOff,
  Pin,
  Plus,
  Search,
  Sparkles,
  Users,
  X,
  Check,
  CheckCheck,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { fetchConversations, profileToUser } from '../lib/chatService';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { Avatar } from '../components/Avatar';
import { BrandLogo } from '../components/BrandLogo';
import { AppNotification, Conversation, User, UserProfile, UserStatus } from '../types';

type FilterTab = 'all' | 'unread' | 'groups' | 'pinned' | 'archived';

const STATUS_GRADIENTS = [
  'from-brand-600 to-accent-500',
  'from-emerald-600 to-teal-500',
  'from-rose-600 to-amber-500',
  'from-violet-600 to-fuchsia-500',
];

export const ChatsPage: React.FC = () => {
  const { user } = useAuth();
  const { subscribe, connected, isUserOnline } = useSocket();
  const navigate = useNavigate();

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterTab>('all');
  const [typingMap, setTypingMap] = useState<Record<number, boolean>>({});
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [contacts, setContacts] = useState<User[]>([]);
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);
  const [showNotifs, setShowNotifs] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  // 24h Statuses / Stories
  const [statuses, setStatuses] = useState<UserStatus[]>([]);
  const [showStatusCreator, setShowStatusCreator] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [statusBg, setStatusBg] = useState(STATUS_GRADIENTS[0]);
  const [viewingStatus, setViewingStatus] = useState<UserStatus | null>(null);

  const loadConversations = useCallback(async () => {
    if (!user) return;
    const list = await fetchConversations(user.id, search, filter === 'archived');
    setConversations(list);
  }, [user, search, filter]);

  const loadStatuses = useCallback(async () => {
    const { data } = await supabase
      .from('user_statuses')
      .select('*, profile:profiles!user_statuses_user_id_fkey(display_name, username, avatar_url)')
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false })
      .limit(30);
    if (data) setStatuses(data as UserStatus[]);
  }, []);

  const loadNotifications = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(30);
    if (data) setNotifications(data as AppNotification[]);
  }, [user]);

  useEffect(() => {
    loadConversations();
    loadNotifications();
    loadStatuses();
  }, [loadConversations, loadNotifications, loadStatuses]);

  useEffect(() => {
    return subscribe((ev) => {
      if (
        ev.event === 'message:new' ||
        ev.event === 'message:edited' ||
        ev.event === 'message:deleted' ||
        ev.event === 'message:read' ||
        ev.event === 'presence:update'
      ) {
        loadConversations();
        loadStatuses();
      } else if (ev.event === 'typing:start') {
        setTypingMap((p) => ({ ...p, [ev.conversation_id]: true }));
      } else if (ev.event === 'typing:stop') {
        setTypingMap((p) => ({ ...p, [ev.conversation_id]: false }));
      }
    });
  }, [subscribe, loadConversations, loadStatuses]);

  const openGroupModal = async () => {
    setShowGroupModal(true);
    if (!user) return;
    const { data } = await supabase
      .from('profiles')
      .select('*')
      .neq('id', user.id)
      .eq('is_active', true)
      .limit(50);
    if (data) setContacts(data.map((p: any) => profileToUser(p as UserProfile)));
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim()) return;
    const { data, error } = await supabase.rpc('create_group_conversation', {
      grp_name: groupName.trim(),
      grp_desc: groupDesc.trim(),
      member_uids: selectedMembers,
    });
    if (!error && data) {
      setShowGroupModal(false);
      setGroupName('');
      setGroupDesc('');
      setSelectedMembers([]);
      navigate(`/chat/${data}`);
    }
  };

  const postStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !statusText.trim()) return;
    await supabase.from('user_statuses').insert({
      user_id: user.id,
      content: statusText.trim(),
      bg_color: statusBg,
    });
    setStatusText('');
    setShowStatusCreator(false);
    loadStatuses();
  };

  const togglePref = async (
    e: React.MouseEvent,
    conv: Conversation,
    key: 'is_pinned' | 'is_archived' | 'is_muted'
  ) => {
    e.stopPropagation();
    if (!user) return;
    await supabase
      .from('conversation_members')
      .update({ [key]: !conv[key] })
      .eq('conversation_id', conv.id)
      .eq('user_id', user.id);
    loadConversations();
  };

  const filteredConversations = conversations.filter((c) => {
    if (filter === 'unread') return c.unread_count > 0;
    if (filter === 'groups') return c.type === 'group';
    if (filter === 'pinned') return c.is_pinned;
    if (filter === 'archived') return c.is_archived;
    return !c.is_archived;
  });

  const formatTime = (iso: string) =>
    new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  return (
    <div className="flex flex-col h-full">
      <header className="mx-3 mt-2 px-4 py-3 rounded-3xl flex items-center justify-between border border-zinc-200/80 dark:border-white/10 bg-white/85 dark:bg-obsidian-900/85 backdrop-blur-2xl shadow-lg">
        <div className="flex items-center gap-2.5">
          <BrandLogo size={34} className="shadow-md shadow-brand-500/20 rounded-xl" />
          <div>
            <h1 className="text-lg font-extrabold tracking-tight bg-gradient-to-r from-brand-500 to-accent-400 bg-clip-text text-transparent">
              ConnectX
            </h1>
            <p className="text-[11px] text-zinc-500 flex items-center gap-1">
              <span className={`w-1.5 h-1.5 rounded-full ${connected ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
              {connected ? 'Encrypted • Live' : 'Connecting...'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={async () => {
              setShowNotifs(true);
              if (user) {
                await supabase.from('notifications').update({ is_read: true }).eq('user_id', user.id);
                loadNotifications();
              }
            }}
            className="relative p-2 rounded-xl text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
          >
            <Bell className="w-5 h-5" />
            {notifications.some((n) => !n.is_read) && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500" />
            )}
          </button>
          <button
            onClick={openGroupModal}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gradient-to-r from-brand-600 to-accent-500 text-white text-xs font-semibold shadow-md shadow-brand-500/20 active:scale-95 transition"
          >
            <Plus className="w-4 h-4" />
            Group
          </button>
        </div>
      </header>

      {/* 24h Stories / Status Strip */}
      <div className="px-4 py-3 flex items-center gap-3 overflow-x-auto no-scrollbar">
        <button
          onClick={() => setShowStatusCreator(true)}
          className="flex flex-col items-center gap-1 shrink-0"
        >
          <div className="w-12 h-12 rounded-full bg-gradient-to-tr from-brand-500 to-accent-400 p-[2px]">
            <div className="w-full h-full rounded-full bg-white dark:bg-zinc-950 flex items-center justify-center">
              <Plus className="w-5 h-5 text-brand-500" />
            </div>
          </div>
          <span className="text-[10px] font-medium text-zinc-500">My Status</span>
        </button>

        {statuses.map((st) => (
          <button
            key={st.id}
            onClick={() => setViewingStatus(st)}
            className="flex flex-col items-center gap-1 shrink-0 max-w-[60px]"
          >
            <div className="p-[2px] rounded-full bg-gradient-to-tr from-brand-500 via-fuchsia-500 to-accent-400">
              <Avatar
                name={st.profile?.display_name || 'User'}
                src={st.profile?.avatar_url}
                size="md"
              />
            </div>
            <span className="text-[10px] font-medium truncate w-full text-center">
              {st.profile?.display_name?.split(' ')[0] || 'User'}
            </span>
          </button>
        ))}
      </div>

      {/* Search & Filter Pills */}
      <div className="px-4 pt-2.5 pb-1.5 space-y-2">
        <div className="relative">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search chats or messages..."
            className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-white/85 dark:bg-obsidian-900/80 border border-zinc-200/70 dark:border-white/10 focus:border-brand-500 outline-none text-sm shadow-sm"
          />
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {([
            { id: 'all', label: 'All' },
            { id: 'unread', label: 'Unread' },
            { id: 'groups', label: 'Groups' },
            { id: 'pinned', label: 'Pinned' },
            { id: 'archived', label: 'Archived' },
          ] as { id: FilterTab; label: string }[]).map((t) => (
            <button
              key={t.id}
              onClick={() => setFilter(t.id)}
              className={`px-3 py-1 rounded-full text-xs font-semibold shrink-0 transition ${
                filter === t.id
                  ? 'bg-brand-600 text-white shadow-sm'
                  : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 pb-24 space-y-2">
        {filteredConversations.length === 0 ? (
          <div className="text-center py-14 px-6 text-zinc-500">
            <Users className="w-10 h-10 mx-auto mb-3 opacity-40" />
            <p className="font-medium text-sm">No conversations in {filter}</p>
            <p className="text-xs mt-1">Open Contacts to start chatting or create a group.</p>
          </div>
        ) : (
          filteredConversations.map((conv) => {
            const isOnline =
              conv.type === 'direct'
                ? isUserOnline(conv.other_user?.id, conv.other_user?.is_online, conv.other_user?.last_seen)
                : undefined;
            const last = conv.last_message;
            const isMine = last?.sender_id === user?.id;
            const isRead = last?.receipts?.some((r) => r.status === 'read');
            const isDelivered = last?.receipts?.some((r) => r.status === 'delivered');

            return (
              <div
                key={conv.id}
                onClick={() => navigate(`/chat/${conv.id}`)}
                className="group flex items-center gap-3 p-3.5 rounded-3xl bg-white/85 dark:bg-white/[0.04] border border-zinc-200/70 dark:border-white/[0.07] hover:border-brand-500/40 active:scale-[0.99] transition shadow-sm cursor-pointer"
              >
                <Avatar name={conv.title} src={conv.avatar_url} online={isOnline} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-semibold text-sm truncate">{conv.title}</span>
                      {conv.type === 'direct' && (
                        <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${
                          isOnline ? 'bg-emerald-500/15 text-emerald-500' : 'bg-zinc-200/70 dark:bg-zinc-800 text-zinc-400'
                        }`}>
                          {isOnline ? 'Online' : 'Offline'}
                        </span>
                      )}
                      {conv.is_pinned && <Pin className="w-3.5 h-3.5 text-brand-500 shrink-0" />}
                      {conv.is_muted && <BellOff className="w-3.5 h-3.5 text-zinc-400 shrink-0" />}
                    </div>
                    <span className="text-[11px] text-zinc-400 shrink-0">{formatTime(conv.last_message_at)}</span>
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
                            {last.is_deleted ? 'Message deleted' : last.content || `Sent ${last.message_type}`}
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
                      >
                        <Pin className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={(e) => togglePref(e, conv, 'is_archived')}
                        className="opacity-0 group-hover:opacity-100 p-1 rounded-lg hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-400"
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

      {/* Status Creator Modal */}
      {showStatusCreator && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={postStatus} className="bg-white dark:bg-zinc-900 rounded-3xl p-5 w-full max-w-sm space-y-3">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-sm flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-brand-500" /> Post 24h Status
              </h3>
              <button type="button" onClick={() => setShowStatusCreator(false)}><X className="w-4 h-4" /></button>
            </div>
            <div className={`rounded-2xl p-5 bg-gradient-to-br ${statusBg} text-white min-h-[120px] flex items-center justify-center`}>
              <textarea
                required
                rows={3}
                value={statusText}
                onChange={(e) => setStatusText(e.target.value)}
                placeholder="Share a quick update..."
                className="w-full bg-transparent text-center font-semibold placeholder:text-white/70 outline-none resize-none"
              />
            </div>
            <div className="flex gap-2 justify-center">
              {STATUS_GRADIENTS.map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setStatusBg(g)}
                  className={`w-7 h-7 rounded-full bg-gradient-to-br ${g} ${
                    statusBg === g ? 'ring-2 ring-white scale-110' : ''
                  }`}
                />
              ))}
            </div>
            <button type="submit" className="w-full py-2.5 rounded-2xl bg-brand-600 text-white text-sm font-semibold">
              Share Status
            </button>
          </form>
        </div>
      )}

      {/* Status Viewer */}
      {viewingStatus && (
        <div
          onClick={() => setViewingStatus(null)}
          className={`fixed inset-0 z-50 bg-gradient-to-br ${viewingStatus.bg_color} text-white flex flex-col justify-between p-6 safe-top safe-bottom`}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Avatar name={viewingStatus.profile?.display_name || 'User'} src={viewingStatus.profile?.avatar_url} size="sm" />
              <div>
                <p className="font-bold text-sm">{viewingStatus.profile?.display_name}</p>
                <p className="text-[11px] opacity-80">@{viewingStatus.profile?.username}</p>
              </div>
            </div>
            <X className="w-6 h-6" />
          </div>
          <p className="text-2xl font-bold text-center px-4">{viewingStatus.content}</p>
          <p className="text-center text-xs opacity-75">Tap anywhere to close</p>
        </div>
      )}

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
                  <div key={n.id} className="p-3 rounded-2xl bg-zinc-100 dark:bg-zinc-800/70 text-xs space-y-0.5">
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
              <button type="submit" className="w-full py-3 rounded-2xl bg-brand-600 text-white font-semibold text-sm">
                Create Group
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
