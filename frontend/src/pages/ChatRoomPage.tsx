import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Download,
  Edit3,
  FileText,
  Forward,
  MoreVertical,
  Paperclip,
  Phone,
  Reply,
  Search,
  Send,
  ShieldBan,
  Flag,
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react';
import { api, formatApiError, resolveMediaUrl } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { Avatar } from '../components/Avatar';
import { Conversation, Message } from '../types';
import { ActiveCallState } from '../components/CallOverlay';

const QUICK_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🔥'];

interface ChatRoomPageProps {
  onStartCall: (call: ActiveCallState) => void;
}

export const ChatRoomPage: React.FC<ChatRoomPageProps> = ({ onStartCall }) => {
  const { id } = useParams<{ id: string }>();
  const convId = Number(id);
  const navigate = useNavigate();
  const { user } = useAuth();
  const { sendEvent, subscribe } = useSocket();

  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQ, setSearchQ] = useState('');
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editingMsg, setEditingMsg] = useState<Message | null>(null);
  const [activeMenuMsgId, setActiveMenuMsgId] = useState<number | null>(null);
  const [forwardMsg, setForwardMsg] = useState<Message | null>(null);
  const [allConvs, setAllConvs] = useState<Conversation[]>([]);
  const [typingUser, setTypingUser] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [showHeaderMenu, setShowHeaderMenu] = useState(false);
  const [previewImg, setPreviewImg] = useState<string | null>(null);
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [showGroupInfo, setShowGroupInfo] = useState(false);
  const [allUsers, setAllUsers] = useState<any[]>([]);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const typingTimerRef = useRef<number | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [convRes, msgRes] = await Promise.all([
        api.get('/api/chats', { params: { include_archived: true } }),
        api.get(`/api/chats/${convId}/messages`, { params: { q: searchQ } }),
      ]);
      setAllConvs(convRes.data.conversations);
      const found = convRes.data.conversations.find((c: Conversation) => c.id === convId) || null;
      setConversation(found);
      setMessages(msgRes.data.messages);
      await api.post(`/api/chats/${convId}/read`);
    } catch {
      // ignore
    }
  }, [convId, searchQ]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  useEffect(() => {
    return subscribe((ev) => {
      if (ev.conversation_id === convId) {
        if (ev.event === 'message:new') {
          setMessages((prev) =>
            prev.some((m) => m.id === ev.message.id) ? prev : [...prev, ev.message]
          );
          if (ev.message.sender_id !== user?.id) {
            api.post(`/api/chats/${convId}/read`).catch(() => {});
          }
        } else if (ev.event === 'message:edited' || ev.event === 'message:deleted' || ev.event === 'message:reaction') {
          setMessages((prev) => prev.map((m) => (m.id === ev.message.id ? ev.message : m)));
        } else if (ev.event === 'message:read') {
          setMessages((prev) =>
            prev.map((m) => ({
              ...m,
              receipts: m.receipts.map((r) =>
                r.user_id === ev.reader_id ? { ...r, status: 'read', read_at: ev.read_at } : r
              ),
            }))
          );
        } else if (ev.event === 'typing:start') {
          setTypingUser(true);
        } else if (ev.event === 'typing:stop') {
          setTypingUser(false);
        }
      }
      if (ev.event === 'presence:update' && conversation?.other_user?.id === ev.user_id) {
        setConversation((prev) =>
          prev && prev.other_user
            ? {
                ...prev,
                other_user: {
                  ...prev.other_user,
                  is_online: ev.is_online,
                  last_seen: ev.last_seen,
                },
              }
            : prev
        );
      }
    });
  }, [subscribe, convId, user?.id, conversation?.other_user?.id]);

  const handleTyping = (val: string) => {
    setText(val);
    sendEvent({ event: 'typing:start', conversation_id: convId });
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = window.setTimeout(() => {
      sendEvent({ event: 'typing:stop', conversation_id: convId });
    }, 1500);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;

    if (editingMsg) {
      await api.put(`/api/chats/messages/${editingMsg.id}`, { content: text.trim() });
      setEditingMsg(null);
      setText('');
      return;
    }

    const content = text.trim();
    setText('');
    sendEvent({ event: 'typing:stop', conversation_id: convId });
    await api.post(`/api/chats/${convId}/messages`, {
      content,
      message_type: 'text',
      reply_to_id: replyTo?.id ?? null,
    });
    setReplyTo(null);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    const form = new FormData();
    form.append('file', file);
    setUploadProgress(0);
    try {
      const upRes = await api.post('/api/media/upload', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (ev) => {
          if (ev.total) setUploadProgress(Math.round((ev.loaded * 100) / ev.total));
        },
      });
      const att = upRes.data;
      const msgType =
        att.file_type === 'image' ? 'image' : att.file_type === 'video' ? 'video' : 'document';
      await api.post(`/api/chats/${convId}/messages`, {
        content: text.trim() || att.file_name,
        message_type: msgType,
        reply_to_id: replyTo?.id ?? null,
        attachments: [att],
      });
      setText('');
      setReplyTo(null);
    } catch (err: any) {
      alert(formatApiError(err, 'Upload failed.'));
    } finally {
      setUploadProgress(null);
    }
  };

  const handleReaction = async (msgId: number, emoji: string) => {
    await api.post(`/api/chats/messages/${msgId}/reactions`, { emoji });
    setActiveMenuMsgId(null);
  };

  const handleDelete = async (msgId: number) => {
    await api.delete(`/api/chats/messages/${msgId}`);
    setActiveMenuMsgId(null);
  };

  const handleForward = async (targetConvId: number) => {
    if (!forwardMsg) return;
    await api.post(`/api/chats/messages/${forwardMsg.id}/forward`, {
      target_conversation_ids: [targetConvId],
    });
    setForwardMsg(null);
  };

  const handleBlockOther = async () => {
    if (!conversation?.other_user) return;
    await api.post(`/api/users/${conversation.other_user.id}/block`);
    setShowHeaderMenu(false);
    alert('User blocked.');
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!conversation?.other_user || !reportReason.trim()) return;
    await api.post('/api/reports', {
      reported_user_id: conversation.other_user.id,
      reason: reportReason.trim(),
      details: `Reported from conversation ${convId}`,
    });
    setReportReason('');
    setShowReportModal(false);
    setShowHeaderMenu(false);
  };

  const openGroupInfo = async () => {
    setShowHeaderMenu(false);
    setShowGroupInfo(true);
    try {
      const res = await api.get('/api/users/search');
      setAllUsers(res.data.users);
    } catch {
      // ignore
    }
  };

  const addMemberToGroup = async (uid: number) => {
    await api.post(`/api/chats/groups/${convId}/members`, { user_id: uid });
    loadData();
  };

  const removeMemberFromGroup = async (uid: number) => {
    await api.delete(`/api/chats/groups/${convId}/members/${uid}`);
    if (uid === user?.id) {
      navigate('/');
    } else {
      loadData();
    }
  };

  const startCall = (callType: 'voice' | 'video') => {
    if (!conversation?.other_user) return;
    onStartCall({
      mode: 'outgoing',
      callId: null,
      callType,
      peer: {
        id: conversation.other_user.id,
        username: conversation.other_user.username,
        display_name: conversation.other_user.profile.display_name,
        avatar_url: conversation.other_user.profile.avatar_url,
      },
    });
  };

  const formatSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const other = conversation?.other_user;
  const subtitle = typingUser
    ? 'typing...'
    : conversation?.type === 'group'
    ? `${conversation.members.length} members`
    : other?.is_online
    ? 'Online'
    : other?.last_seen
    ? `Last seen ${new Date(other.last_seen).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
    : '';

  return (
    <div className="flex flex-col h-full bg-zinc-50 dark:bg-zinc-950 safe-top safe-bottom">
      <header className="px-3 py-2.5 flex items-center justify-between border-b border-zinc-200 dark:border-zinc-800 bg-white/90 dark:bg-zinc-950/90 backdrop-blur-md">
        <div className="flex items-center gap-2.5 min-w-0">
          <button onClick={() => navigate('/')} className="p-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-900">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <Avatar
            name={conversation?.title || 'Chat'}
            src={conversation?.avatar_url}
            online={conversation?.type === 'direct' ? other?.is_online : undefined}
            size="sm"
          />
          <div className="min-w-0">
            <h2 className="font-semibold text-sm truncate">{conversation?.title || 'Loading...'}</h2>
            <p className={`text-[11px] truncate ${typingUser ? 'text-brand-500 font-medium' : 'text-zinc-500'}`}>
              {subtitle}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 relative">
          <button onClick={() => setSearchOpen(!searchOpen)} className="p-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-900 text-zinc-500">
            <Search className="w-4 h-4" />
          </button>
          {conversation?.type === 'direct' && (
            <>
              <button onClick={() => startCall('voice')} className="p-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-900 text-zinc-500">
                <Phone className="w-4 h-4" />
              </button>
              <button onClick={() => startCall('video')} className="p-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-900 text-zinc-500">
                <Video className="w-4 h-4" />
              </button>
            </>
          )}
          <button onClick={() => setShowHeaderMenu(!showHeaderMenu)} className="p-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-900 text-zinc-500">
            <MoreVertical className="w-4 h-4" />
          </button>
          {showHeaderMenu && (
            <div className="absolute right-0 top-11 z-30 w-44 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-xl p-1.5 text-xs">
              {conversation?.type === 'direct' ? (
                <>
                  <button onClick={handleBlockOther} className="w-full flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 text-rose-500">
                    <ShieldBan className="w-4 h-4" /> Block User
                  </button>
                  <button onClick={() => { setShowHeaderMenu(false); setShowReportModal(true); }} className="w-full flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 text-amber-500">
                    <Flag className="w-4 h-4" /> Report User
                  </button>
                </>
              ) : (
                <button onClick={openGroupInfo} className="w-full flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800">
                  <Users className="w-4 h-4" /> Group Members
                </button>
              )}
            </div>
          )}
        </div>
      </header>

      {searchOpen && (
        <div className="px-3 py-2 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex items-center gap-2">
          <input
            type="text"
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="Search messages in this chat..."
            className="flex-1 bg-transparent text-sm outline-none"
          />
          <button onClick={() => { setSearchQ(''); setSearchOpen(false); }}>
            <X className="w-4 h-4 text-zinc-400" />
          </button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-2.5">
        {messages.map((msg) => {
          if (msg.message_type === 'system') {
            return (
              <div key={msg.id} className="text-center text-[11px] text-zinc-500 my-2">
                <span className="px-3 py-1 rounded-full bg-zinc-200/60 dark:bg-zinc-800/60">
                  {msg.sender?.display_name} {msg.content}
                </span>
              </div>
            );
          }
          const isMine = msg.sender_id === user?.id;
          const isRead = msg.receipts?.some((r) => r.status === 'read');
          const isDelivered = msg.receipts?.some((r) => r.status === 'delivered');

          return (
            <div key={msg.id} className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
              <div
                onClick={() => setActiveMenuMsgId(activeMenuMsgId === msg.id ? null : msg.id)}
                className={`relative max-w-[82%] rounded-2xl px-3.5 py-2 shadow-sm cursor-pointer ${
                  isMine
                    ? 'bg-gradient-to-br from-brand-600 to-brand-700 text-white rounded-br-md'
                    : 'bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-bl-md'
                }`}
              >
                {conversation?.type === 'group' && !isMine && (
                  <p className="text-[11px] font-semibold text-brand-500 mb-0.5">
                    {msg.sender?.display_name}
                  </p>
                )}
                {msg.forwarded_from_id && !msg.is_deleted && (
                  <p className="text-[10px] italic opacity-75 mb-0.5 flex items-center gap-1">
                    <Forward className="w-3 h-3" /> Forwarded
                  </p>
                )}
                {msg.reply_preview && !msg.is_deleted && (
                  <div className={`mb-1.5 px-2.5 py-1 rounded-xl text-xs border-l-2 ${
                    isMine ? 'bg-white/10 border-accent-400' : 'bg-zinc-100 dark:bg-zinc-800 border-brand-500'
                  }`}>
                    <p className="font-semibold text-[10px] opacity-80">{msg.reply_preview.sender_name}</p>
                    <p className="truncate opacity-80">{msg.reply_preview.content}</p>
                  </div>
                )}

                {msg.attachments.map((att) => (
                  <div key={att.id} className="mb-1.5">
                    {att.file_type === 'image' ? (
                      <img
                        src={resolveMediaUrl(att.file_url)}
                        alt={att.file_name}
                        onClick={(e) => {
                          e.stopPropagation();
                          setPreviewImg(resolveMediaUrl(att.file_url));
                        }}
                        className="rounded-xl max-h-60 object-cover cursor-zoom-in"
                      />
                    ) : att.file_type === 'video' ? (
                      <video
                        src={resolveMediaUrl(att.file_url)}
                        controls
                        className="rounded-xl max-h-60 w-full"
                      />
                    ) : (
                      <a
                        href={resolveMediaUrl(att.file_url)}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className={`flex items-center gap-2.5 p-2.5 rounded-xl ${
                          isMine ? 'bg-white/15' : 'bg-zinc-100 dark:bg-zinc-800'
                        }`}
                      >
                        <FileText className="w-5 h-5 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium truncate">{att.file_name}</p>
                          <p className="text-[10px] opacity-70">{formatSize(att.file_size)}</p>
                        </div>
                        <Download className="w-4 h-4 shrink-0" />
                      </a>
                    )}
                  </div>
                ))}

                <p className={`text-sm whitespace-pre-wrap break-words ${msg.is_deleted ? 'italic opacity-65' : ''}`}>
                  {msg.content}
                </p>

                <div className="flex items-center justify-end gap-1 mt-1 text-[10px] opacity-75">
                  {msg.is_edited && !msg.is_deleted && <span>edited</span>}
                  <span>
                    {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                  {isMine &&
                    (isRead ? (
                      <CheckCheck className="w-3.5 h-3.5 text-accent-400" />
                    ) : isDelivered ? (
                      <CheckCheck className="w-3.5 h-3.5" />
                    ) : (
                      <Check className="w-3.5 h-3.5" />
                    ))}
                </div>
              </div>

              {msg.reactions.length > 0 && (
                <div className="flex flex-wrap gap-1 mt-1 px-1">
                  {Object.entries(
                    msg.reactions.reduce<Record<string, number>>((acc, r) => {
                      acc[r.emoji] = (acc[r.emoji] || 0) + 1;
                      return acc;
                    }, {})
                  ).map(([emoji, count]) => (
                    <button
                      key={emoji}
                      onClick={() => handleReaction(msg.id, emoji)}
                      className="px-1.5 py-0.5 rounded-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs shadow-sm"
                    >
                      {emoji} {count > 1 ? count : ''}
                    </button>
                  ))}
                </div>
              )}

              {activeMenuMsgId === msg.id && !msg.is_deleted && (
                <div className="mt-1 p-1.5 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-lg flex items-center gap-1 z-20">
                  {QUICK_EMOJIS.map((em) => (
                    <button
                      key={em}
                      onClick={() => handleReaction(msg.id, em)}
                      className="p-1 hover:scale-125 transition text-sm"
                    >
                      {em}
                    </button>
                  ))}
                  <div className="w-px h-4 bg-zinc-200 dark:bg-zinc-700 mx-1" />
                  <button onClick={() => { setReplyTo(msg); setActiveMenuMsgId(null); }} className="p-1.5 text-zinc-500 hover:text-brand-500">
                    <Reply className="w-4 h-4" />
                  </button>
                  <button onClick={() => { setForwardMsg(msg); setActiveMenuMsgId(null); }} className="p-1.5 text-zinc-500 hover:text-brand-500">
                    <Forward className="w-4 h-4" />
                  </button>
                  {isMine && (
                    <>
                      <button
                        onClick={() => {
                          setEditingMsg(msg);
                          setText(msg.content);
                          setActiveMenuMsgId(null);
                        }}
                        className="p-1.5 text-zinc-500 hover:text-brand-500"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button onClick={() => handleDelete(msg.id)} className="p-1.5 text-rose-500">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {uploadProgress !== null && (
        <div className="px-4 py-1.5 bg-brand-500/10 text-brand-500 text-xs flex items-center justify-between">
          <span>Uploading media...</span>
          <span>{uploadProgress}%</span>
        </div>
      )}

      {(replyTo || editingMsg) && (
        <div className="px-4 py-2 bg-zinc-100 dark:bg-zinc-900 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between text-xs">
          <div className="truncate">
            <span className="font-semibold text-brand-500">
              {editingMsg ? 'Editing message' : `Replying to ${replyTo?.sender?.display_name}`}
            </span>
            <p className="text-zinc-500 truncate">{editingMsg ? editingMsg.content : replyTo?.content}</p>
          </div>
          <button onClick={() => { setReplyTo(null); setEditingMsg(null); setText(''); }}>
            <X className="w-4 h-4 text-zinc-400" />
          </button>
        </div>
      )}

      <form
        onSubmit={handleSend}
        className="p-2.5 border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 flex items-center gap-2"
      >
        <input
          ref={fileInputRef}
          type="file"
          onChange={handleFileChange}
          className="hidden"
          accept="image/*,video/*,.pdf,.doc,.docx,.txt,.csv,.xlsx,.zip"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="p-2.5 rounded-2xl text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900"
        >
          <Paperclip className="w-5 h-5" />
        </button>
        <input
          type="text"
          value={text}
          onChange={(e) => handleTyping(e.target.value)}
          placeholder="Message..."
          className="flex-1 px-4 py-2.5 rounded-2xl bg-zinc-100 dark:bg-zinc-900 text-sm outline-none"
        />
        <button
          type="submit"
          className="p-2.5 rounded-2xl bg-brand-600 hover:bg-brand-500 text-white shadow-sm transition"
        >
          <Send className="w-5 h-5" />
        </button>
      </form>

      {forwardMsg && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-3xl p-5 w-full max-w-sm">
            <div className="flex justify-between items-center mb-3">
              <h3 className="font-bold text-sm">Forward message to</h3>
              <button onClick={() => setForwardMsg(null)}><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-1.5 max-h-60 overflow-y-auto">
              {allConvs.map((c) => (
                <button
                  key={c.id}
                  onClick={() => handleForward(c.id)}
                  className="w-full flex items-center gap-3 p-2.5 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 text-left"
                >
                  <Avatar name={c.title} src={c.avatar_url} size="sm" />
                  <span className="text-sm font-medium truncate">{c.title}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {showReportModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={handleReportSubmit} className="bg-white dark:bg-zinc-900 rounded-3xl p-5 w-full max-w-sm space-y-3">
            <h3 className="font-bold text-sm">Report User</h3>
            <input
              type="text"
              required
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="Reason (e.g. Spam, Harassment)"
              className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-sm outline-none"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowReportModal(false)} className="px-4 py-2 text-xs text-zinc-500">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold">
                Submit Report
              </button>
            </div>
          </form>
        </div>
      )}

      {showGroupInfo && conversation && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-3xl p-5 w-full max-w-sm max-h-[80vh] flex flex-col space-y-3">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-sm">{conversation.title} ({conversation.members.length})</h3>
              <button onClick={() => setShowGroupInfo(false)}><X className="w-4 h-4" /></button>
            </div>
            <div className="overflow-y-auto space-y-2 flex-1">
              {conversation.members.map((m) => (
                <div key={m.id} className="flex items-center justify-between text-xs py-1">
                  <span>{m.profile.display_name} (@{m.username}) • {m.role}</span>
                  {m.id !== user?.id && (
                    <button onClick={() => removeMemberFromGroup(m.id)} className="text-rose-500">Remove</button>
                  )}
                </div>
              ))}
              <p className="text-[11px] font-semibold text-zinc-500 pt-2">Add Members</p>
              {allUsers
                .filter((u) => !conversation.members.some((m) => m.id === u.id))
                .map((u) => (
                  <div key={u.id} className="flex items-center justify-between text-xs py-1">
                    <span>{u.profile.display_name}</span>
                    <button onClick={() => addMemberToGroup(u.id)} className="text-brand-500 font-semibold">Add</button>
                  </div>
                ))}
            </div>
            <button
              onClick={() => removeMemberFromGroup(user!.id)}
              className="w-full py-2.5 rounded-xl bg-rose-500/10 text-rose-500 text-xs font-semibold"
            >
              Leave Group
            </button>
          </div>
        </div>
      )}

      {previewImg && (
        <div
          onClick={() => setPreviewImg(null)}
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
        >
          <img src={previewImg} alt="Preview" className="max-w-full max-h-full rounded-2xl object-contain" />
        </div>
      )}
    </div>
  );
};
