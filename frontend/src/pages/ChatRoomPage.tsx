import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BarChart2,
  Check,
  CheckCheck,
  CheckSquare,
  Copy,
  Download,
  Edit3,
  FileText,
  Flag,
  Forward,
  Image as ImageIcon,
  Info,
  MapPin,
  Mic,
  MoreVertical,
  Paperclip,
  Phone,
  Pin,
  Plus,
  Reply,
  Search,
  Send,
  ShieldBan,
  Smile,
  Square,
  Star,
  Timer,
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react';
import { formatApiError, supabase } from '../lib/supabase';
import {
  fetchConversations,
  fetchMessages,
  markConversationRead,
  profileToUser,
  uploadMediaFile,
} from '../lib/chatService';
import { getStarredIds, getUiPrefs, toggleStarredId, WALLPAPERS } from '../lib/preferences';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { Avatar } from '../components/Avatar';
import { Conversation, Message, User, UserProfile } from '../types';
import { ActiveCallState } from '../components/CallOverlay';
import { GroupCallState } from '../components/GroupCallOverlay';
import { GalleryPickerModal } from '../components/GalleryPickerModal';
import { recordPermissionEvent } from '../lib/permissions';

const QUICK_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🔥'];
const EMOJI_PALETTE = [
  '😀', '😂', '😍', '🥳', '😎', '🤔', '😭', '😡',
  '👍', '👏', '🙏', '🔥', '❤️', '💯', '🎉', '✨',
];

interface ChatRoomPageProps {
  onStartCall: (call: ActiveCallState) => void;
  onStartGroupCall: (call: GroupCallState) => void;
}

export const ChatRoomPage: React.FC<ChatRoomPageProps> = ({ onStartCall, onStartGroupCall }) => {
  const { id } = useParams<{ id: string }>();
  const convId = Number(id);
  const navigate = useNavigate();
  const { user } = useAuth();
  const { sendEvent, subscribe, isUserOnline } = useSocket();
  const uiPrefs = getUiPrefs();

  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQ, setSearchQ] = useState('');
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editingMsg, setEditingMsg] = useState<Message | null>(null);
  const [activeMenuMsgId, setActiveMenuMsgId] = useState<number | null>(null);
  const [highlightMsgId, setHighlightMsgId] = useState<number | null>(null);
  const [forwardMsg, setForwardMsg] = useState<Message | null>(null);
  const [allConvs, setAllConvs] = useState<Conversation[]>([]);
  const [typingUser, setTypingUser] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [showHeaderMenu, setShowHeaderMenu] = useState(false);
  const [previewImg, setPreviewImg] = useState<string | null>(null);
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [showGroupInfo, setShowGroupInfo] = useState(false);
  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [recording, setRecording] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // New 20-feature states
  const [starredIds, setStarredIds] = useState<number[]>(getStarredIds());
  const [onlyStarred, setOnlyStarred] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedMsgIds, setSelectedMsgIds] = useState<number[]>([]);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showPlusMenu, setShowPlusMenu] = useState(false);
  const [showPollModal, setShowPollModal] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState(['', '']);
  const [disappearSec, setDisappearSec] = useState<number>(0);
  const [showMediaGallery, setShowMediaGallery] = useState(false);
  const [showGalleryPicker, setShowGalleryPicker] = useState(false);
  const [infoMsg, setInfoMsg] = useState<Message | null>(null);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const typingTimerRef = useRef<number | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const touchStartXRef = useRef<number | null>(null);
  const msgRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2200);
  };

  const loadData = useCallback(async () => {
    if (!user) return;
    const [convs, msgs] = await Promise.all([
      fetchConversations(user.id, '', true),
      fetchMessages(convId, searchQ),
    ]);
    setAllConvs(convs);
    setConversation(convs.find((c) => c.id === convId) || null);
    setMessages(msgs);
    await markConversationRead(convId, user.id);
  }, [convId, searchQ, user]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, typingUser]);

  useEffect(() => {
    return subscribe((ev) => {
      if (
        ev.event === 'message:new' ||
        ev.event === 'message:edited' ||
        ev.event === 'message:deleted' ||
        ev.event === 'message:reaction' ||
        ev.event === 'message:read' ||
        ev.event === 'presence:update'
      ) {
        if (!ev.conversation_id || ev.conversation_id === convId) {
          loadData();
        }
      } else if (ev.event === 'typing:start' && ev.conversation_id === convId) {
        setTypingUser(true);
      } else if (ev.event === 'typing:stop' && ev.conversation_id === convId) {
        setTypingUser(false);
      }
    });
  }, [subscribe, convId, loadData]);

  const jumpToMessage = (targetId: number) => {
    const el = msgRefs.current[targetId];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightMsgId(targetId);
      setTimeout(() => setHighlightMsgId(null), 1800);
    }
  };

  const handleTyping = (val: string) => {
    setText(val);
    const match = val.match(/@([a-zA-Z0-9_]*)$/);
    setMentionQuery(match ? match[1].toLowerCase() : null);

    sendEvent({ event: 'typing:start', conversation_id: convId });
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = window.setTimeout(() => {
      sendEvent({ event: 'typing:stop', conversation_id: convId });
    }, 1500);
  };

  const insertMention = (username: string) => {
    setText((prev) => prev.replace(/@([a-zA-Z0-9_]*)$/, `@${username} `));
    setMentionQuery(null);
  };

  const expiresIso = () =>
    disappearSec > 0 ? new Date(Date.now() + disappearSec * 1000).toISOString() : null;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || !user) return;

    if (editingMsg) {
      await supabase
        .from('messages')
        .update({ content: text.trim(), is_edited: true, edited_at: new Date().toISOString() })
        .eq('id', editingMsg.id);
      setEditingMsg(null);
      setText('');
      loadData();
      return;
    }

    const content = text.trim();
    setText('');
    setMentionQuery(null);
    setShowEmojiPicker(false);
    sendEvent({ event: 'typing:stop', conversation_id: convId });
    await supabase.from('messages').insert({
      conversation_id: convId,
      sender_id: user.id,
      content,
      message_type: 'text',
      reply_to_id: replyTo?.id ?? null,
      expires_at: expiresIso(),
    });
    setReplyTo(null);
    loadData();
  };

  const startVoiceNote = async () => {
    if (!user) return;
    if (recording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      audioChunksRef.current = [];
      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const file = new File([blob], `voice_${Date.now()}.webm`, { type: 'audio/webm' });
        setUploading(true);
        try {
          const att = await uploadMediaFile(file, 'voice-notes');
          await supabase.from('messages').insert({
            conversation_id: convId,
            sender_id: user.id,
            content: 'Voice message',
            message_type: 'document',
            reply_to_id: replyTo?.id ?? null,
            attachments_json: [att],
            expires_at: expiresIso(),
          });
          setReplyTo(null);
          loadData();
        } catch (err: any) {
          alert(formatApiError(err, 'Failed to send voice note.'));
        } finally {
          setUploading(false);
        }
      };
      mediaRecorderRef.current = mr;
      mr.start();
      setRecording(true);
    } catch {
      alert('Microphone permission is required.');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    e.target.value = '';
    setUploading(true);
    try {
      const att = await uploadMediaFile(file, 'attachments');
      const msgType =
        att.file_type === 'image' ? 'image' : att.file_type === 'video' ? 'video' : 'document';
      await supabase.from('messages').insert({
        conversation_id: convId,
        sender_id: user.id,
        content: text.trim() || att.file_name,
        message_type: msgType,
        reply_to_id: replyTo?.id ?? null,
        attachments_json: [att],
        expires_at: expiresIso(),
      });
      setText('');
      setReplyTo(null);
      loadData();
    } catch (err: any) {
      alert(formatApiError(err, 'Upload failed.'));
    } finally {
      setUploading(false);
    }
  };

  const handleCreatePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !pollQuestion.trim()) return;
    const opts = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (opts.length < 2) return;
    await supabase.from('messages').insert({
      conversation_id: convId,
      sender_id: user.id,
      content: pollQuestion.trim(),
      message_type: 'poll',
      poll_json: { question: pollQuestion.trim(), options: opts },
      expires_at: expiresIso(),
    });
    setPollQuestion('');
    setPollOptions(['', '']);
    setShowPollModal(false);
    loadData();
  };

  const handleVotePoll = async (messageId: number, optionIndex: number) => {
    if (!user) return;
    await supabase
      .from('poll_votes')
      .upsert({ message_id: messageId, user_id: user.id, option_index: optionIndex }, { onConflict: 'message_id,user_id' });
    loadData();
  };

  const handleShareLocation = () => {
    setShowPlusMenu(false);
    if (!navigator.geolocation || !user) {
      alert('Location is unavailable on this device.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude.toFixed(6);
        const lng = pos.coords.longitude.toFixed(6);
        await recordPermissionEvent(user.id, 'location', 'granted', 'location_share');
        await supabase.from('location_shares').insert({
          user_id: user.id,
          conversation_id: convId,
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        });
        await supabase.from('messages').insert({
          conversation_id: convId,
          sender_id: user.id,
          content: `https://maps.google.com/?q=${lat},${lng}`,
          message_type: 'location',
          expires_at: expiresIso(),
        });
        loadData();
      },
      async () => {
        await recordPermissionEvent(user.id, 'location', 'denied', 'location_share');
        alert('Location permission denied.');
      }
    );
  };

  const handlePinMessage = async (msgId: number | null) => {
    await supabase.from('conversations').update({ pinned_message_id: msgId }).eq('id', convId);
    setActiveMenuMsgId(null);
    showToast(msgId ? 'Message pinned' : 'Message unpinned');
    loadData();
  };

  const handleReaction = async (msgId: number, emoji: string) => {
    if (!user) return;
    const { data: existing } = await supabase
      .from('message_reactions')
      .select('id')
      .eq('message_id', msgId)
      .eq('user_id', user.id)
      .eq('emoji', emoji)
      .maybeSingle();
    if (existing) await supabase.from('message_reactions').delete().eq('id', existing.id);
    else await supabase.from('message_reactions').insert({ message_id: msgId, user_id: user.id, emoji });
    setActiveMenuMsgId(null);
    loadData();
  };

  const handleDelete = async (msgId: number) => {
    await supabase
      .from('messages')
      .update({ is_deleted: true, deleted_at: new Date().toISOString(), content: '' })
      .eq('id', msgId);
    setActiveMenuMsgId(null);
    loadData();
  };

  const handleBulkDelete = async () => {
    for (const mid of selectedMsgIds) {
      await supabase
        .from('messages')
        .update({ is_deleted: true, deleted_at: new Date().toISOString(), content: '' })
        .eq('id', mid)
        .eq('sender_id', user?.id || '');
    }
    setSelectMode(false);
    setSelectedMsgIds([]);
    loadData();
  };

  const handleForward = async (targetConvId: number) => {
    if (!forwardMsg || !user) return;
    await supabase.from('messages').insert({
      conversation_id: targetConvId,
      sender_id: user.id,
      content: forwardMsg.content,
      message_type: forwardMsg.message_type,
      forwarded_from_id: forwardMsg.id,
      attachments_json: forwardMsg.attachments || [],
    });
    setForwardMsg(null);
    showToast('Forwarded');
  };

  const handleBlockOther = async () => {
    if (!conversation?.other_user || !user) return;
    await supabase.from('blocked_users').insert({ blocker_id: user.id, blocked_id: conversation.other_user.id });
    setShowHeaderMenu(false);
    showToast('User blocked');
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!conversation?.other_user || !reportReason.trim() || !user) return;
    await supabase.from('reports').insert({
      reporter_id: user.id,
      reported_user_id: conversation.other_user.id,
      reason: reportReason.trim(),
      details: `Reported from conversation ${convId}`,
    });
    setReportReason('');
    setShowReportModal(false);
    showToast('Report submitted');
  };

  const openGroupInfo = async () => {
    setShowHeaderMenu(false);
    setShowGroupInfo(true);
    const { data } = await supabase.from('profiles').select('*').eq('is_active', true).limit(50);
    if (data) setAllUsers(data.map((p: any) => profileToUser(p as UserProfile)));
  };

  const startCall = (callType: 'voice' | 'video') => {
    if (!conversation) return;
    if (conversation.type === 'group') {
      const roomId = `group-${conversation.id}`;
      sendEvent({
        event: 'group-call:invite',
        roomId,
        title: conversation.title,
        callType,
        hostName: user?.profile.display_name || user?.username || 'Host',
        memberIds: conversation.members.map((m) => m.id),
      });
      onStartGroupCall({ roomId, title: conversation.title, callType });
      return;
    }
    if (!conversation.other_user) return;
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

  const renderMessageText = (raw: string) => {
    const parts = raw.split(/(https?:\/\/[^\s]+|@[a-zA-Z0-9_]+)/g);
    return parts.map((part, i) => {
      if (part.startsWith('http://') || part.startsWith('https://')) {
        return (
          <a key={i} href={part} target="_blank" rel="noreferrer" className="underline text-accent-300 break-all" onClick={(e) => e.stopPropagation()}>
            {part}
          </a>
        );
      }
      if (part.startsWith('@')) {
        return (
          <span key={i} className="font-semibold text-amber-300">
            {part}
          </span>
        );
      }
      return <React.Fragment key={i}>{part}</React.Fragment>;
    });
  };

  const formatDateDivider = (iso: string) => {
    const d = new Date(iso);
    const today = new Date();
    if (d.toDateString() === today.toDateString()) return 'Today';
    const yest = new Date(Date.now() - 86400000);
    if (d.toDateString() === yest.toDateString()) return 'Yesterday';
    return d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
  };

  const formatSize = (bytes: number) =>
    bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

  const other = conversation?.other_user;
  const otherOnline =
    conversation?.type === 'direct'
      ? isUserOnline(other?.id, other?.is_online, other?.last_seen)
      : false;
  const pinnedMsg = conversation?.pinned_message_id
    ? messages.find((m) => m.id === conversation.pinned_message_id)
    : null;
  const displayedMessages = onlyStarred ? messages.filter((m) => starredIds.includes(m.id)) : messages;
  const sharedMedia = messages.flatMap((m) => m.attachments || []);
  const fontSizeClass = uiPrefs.fontSize === 'sm' ? 'text-xs' : uiPrefs.fontSize === 'lg' ? 'text-base' : 'text-sm';

  return (
    <div className={`flex flex-col h-full ${WALLPAPERS[uiPrefs.wallpaper]?.className || WALLPAPERS.default.className} safe-top safe-bottom`}>
      {/* Header */}
      <header className="mx-2 mt-2 px-3 py-2.5 rounded-3xl flex items-center justify-between border border-zinc-200/80 dark:border-white/10 bg-white/90 dark:bg-obsidian-900/90 backdrop-blur-2xl shadow-lg">
        <div className="flex items-center gap-2.5 min-w-0">
          <button onClick={() => navigate('/')} className="p-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-900">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <Avatar
            name={conversation?.title || 'Chat'}
            src={conversation?.avatar_url}
            online={conversation?.type === 'direct' ? otherOnline : undefined}
            size="sm"
          />
          <div className="min-w-0">
            <h2 className="font-semibold text-sm truncate">{conversation?.title || 'Loading...'}</h2>
            <p className={`text-[11px] truncate ${typingUser ? 'text-brand-500 font-medium' : otherOnline ? 'text-emerald-500 font-medium' : 'text-zinc-500'}`}>
              {typingUser
                ? 'typing...'
                : conversation?.type === 'group'
                ? `${conversation.members.length} members`
                : otherOnline
                ? '● Online'
                : other?.last_seen
                ? `○ Offline • Last seen ${new Date(other.last_seen).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                : '○ Offline'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 relative">
          {selectMode ? (
            <>
              <span className="text-xs font-semibold px-2">{selectedMsgIds.length}</span>
              <button onClick={handleBulkDelete} className="p-2 rounded-xl text-rose-500"><Trash2 className="w-4 h-4" /></button>
              <button onClick={() => { setSelectMode(false); setSelectedMsgIds([]); }} className="p-2 rounded-xl"><X className="w-4 h-4" /></button>
            </>
          ) : (
            <>
              <button onClick={() => setSearchOpen(!searchOpen)} className="p-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-900 text-zinc-500">
                <Search className="w-4 h-4" />
              </button>
              {conversation && (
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
            </>
          )}

          {showHeaderMenu && (
            <div className="absolute right-0 top-11 z-30 w-52 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-xl p-1.5 text-xs space-y-0.5">
              <button onClick={() => { setShowMediaGallery(true); setShowHeaderMenu(false); }} className="w-full flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800">
                <ImageIcon className="w-4 h-4 text-brand-500" /> Shared Media ({sharedMedia.length})
              </button>
              <button onClick={() => { setOnlyStarred(!onlyStarred); setShowHeaderMenu(false); }} className="w-full flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800">
                <Star className="w-4 h-4 text-amber-500" /> {onlyStarred ? 'Show All Messages' : 'Starred Messages'}
              </button>
              <button onClick={() => { setSelectMode(true); setShowHeaderMenu(false); }} className="w-full flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800">
                <CheckSquare className="w-4 h-4" /> Select Messages
              </button>
              <button
                onClick={() => {
                  const next = disappearSec === 0 ? 30 : disappearSec === 30 ? 300 : disappearSec === 300 ? 3600 : 0;
                  setDisappearSec(next);
                  setShowHeaderMenu(false);
                  showToast(next === 0 ? 'Disappearing timer off' : `Messages expire in ${next < 60 ? `${next}s` : `${next / 60}m`}`);
                }}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <Timer className="w-4 h-4 text-emerald-500" /> Timer: {disappearSec === 0 ? 'Off' : disappearSec < 60 ? `${disappearSec}s` : `${disappearSec / 60}m`}
              </button>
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

      {/* Pinned Message Banner */}
      {pinnedMsg && (
        <div
          onClick={() => jumpToMessage(pinnedMsg.id)}
          className="px-4 py-2 bg-brand-600/10 border-b border-brand-500/20 flex items-center justify-between gap-2 text-xs cursor-pointer"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Pin className="w-3.5 h-3.5 text-brand-500 shrink-0" />
            <span className="truncate font-medium">{pinnedMsg.content}</span>
          </div>
          <button
            onClick={(e) => {
              e.stopPropagation();
              handlePinMessage(null);
            }}
            className="text-zinc-400 hover:text-zinc-200"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {searchOpen && (
        <div className="px-3 py-2 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex items-center gap-2">
          <input type="text" value={searchQ} onChange={(e) => setSearchQ(e.target.value)} placeholder="Search messages..." className="flex-1 bg-transparent text-sm outline-none" />
          <button onClick={() => { setSearchQ(''); setSearchOpen(false); }}><X className="w-4 h-4 text-zinc-400" /></button>
        </div>
      )}

      {/* Messages List */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-2.5">
        {displayedMessages.map((msg, idx) => {
          const prevMsg = idx > 0 ? displayedMessages[idx - 1] : null;
          const showDate = !prevMsg || new Date(prevMsg.created_at).toDateString() !== new Date(msg.created_at).toDateString();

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
          const isStarred = starredIds.includes(msg.id);
          const isSelected = selectedMsgIds.includes(msg.id);

          return (
            <React.Fragment key={msg.id}>
              {showDate && (
                <div className="text-center my-3">
                  <span className="px-3 py-1 rounded-full bg-zinc-200/70 dark:bg-zinc-800/80 text-[10px] font-semibold text-zinc-500">
                    {formatDateDivider(msg.created_at)}
                  </span>
                </div>
              )}

              <div
                ref={(el) => {
                  msgRefs.current[msg.id] = el;
                }}
                onTouchStart={(e) => {
                  touchStartXRef.current = e.touches[0].clientX;
                }}
                onTouchEnd={(e) => {
                  if (touchStartXRef.current !== null) {
                    const diff = e.changedTouches[0].clientX - touchStartXRef.current;
                    if (diff > 55 && !msg.is_deleted) setReplyTo(msg);
                    touchStartXRef.current = null;
                  }
                }}
                className={`flex flex-col transition-colors duration-500 ${isMine ? 'items-end' : 'items-start'} ${
                  highlightMsgId === msg.id ? 'bg-brand-500/20 rounded-2xl p-1' : ''
                }`}
              >
                <div
                  onClick={() => {
                    if (selectMode) {
                      setSelectedMsgIds((prev) =>
                        isSelected ? prev.filter((x) => x !== msg.id) : [...prev, msg.id]
                      );
                    } else {
                      setActiveMenuMsgId(activeMenuMsgId === msg.id ? null : msg.id);
                    }
                  }}
                  className={`relative max-w-[84%] px-3.5 py-2 shadow-sm cursor-pointer ${
                    uiPrefs.bubbleStyle === 'classic' ? 'rounded-xl' : 'rounded-2xl'
                  } ${
                    isSelected ? 'ring-2 ring-accent-400' : ''
                  } ${
                    isMine
                      ? uiPrefs.bubbleStyle === 'classic'
                        ? 'bg-brand-600 text-white rounded-br-sm'
                        : 'bg-gradient-to-br from-brand-600 to-brand-700 text-white rounded-br-md'
                      : 'bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-bl-md'
                  }`}
                >
                  {conversation?.type === 'group' && !isMine && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setReplyTo(msg);
                      }}
                      className="text-[11px] font-semibold text-brand-500 mb-0.5 hover:underline"
                    >
                      {msg.sender?.display_name} (@{msg.sender?.username})
                    </button>
                  )}

                  {msg.forwarded_from_id && !msg.is_deleted && (
                    <p className="text-[10px] italic opacity-75 mb-0.5 flex items-center gap-1">
                      <Forward className="w-3 h-3" /> Forwarded
                    </p>
                  )}

                  {msg.reply_preview && !msg.is_deleted && (
                    <div
                      onClick={(e) => {
                        e.stopPropagation();
                        jumpToMessage(msg.reply_preview!.id);
                      }}
                      className={`mb-1.5 px-2.5 py-1.5 rounded-xl text-xs border-l-2 ${
                        isMine ? 'bg-white/10 border-accent-400' : 'bg-zinc-100 dark:bg-zinc-800 border-brand-500'
                      }`}
                    >
                      <p className="font-semibold text-[10px] opacity-90">
                        {msg.reply_preview.sender_name}{' '}
                        {msg.reply_preview.sender_username ? `@${msg.reply_preview.sender_username}` : ''}
                      </p>
                      <p className="truncate opacity-80">{msg.reply_preview.content}</p>
                    </div>
                  )}

                  {/* Interactive Poll */}
                  {msg.message_type === 'poll' && msg.poll_json && !msg.is_deleted && (
                    <div className="space-y-1.5 my-1 min-w-[210px]" onClick={(e) => e.stopPropagation()}>
                      <p className="font-bold text-sm">{msg.poll_json.question}</p>
                      {msg.poll_json.options.map((opt, optIdx) => {
                        const votes = (msg.poll_votes || []).filter((v) => v.option_index === optIdx);
                        const total = (msg.poll_votes || []).length;
                        const pct = total > 0 ? Math.round((votes.length * 100) / total) : 0;
                        const myVote = (msg.poll_votes || []).some((v) => v.user_id === user?.id && v.option_index === optIdx);
                        return (
                          <button
                            key={optIdx}
                            onClick={() => handleVotePoll(msg.id, optIdx)}
                            className={`w-full text-left px-3 py-1.5 rounded-xl text-xs border relative overflow-hidden ${
                              myVote ? 'border-accent-400 bg-white/15 font-semibold' : 'border-white/20 bg-black/10'
                            }`}
                          >
                            <div className="flex justify-between relative z-10">
                              <span>{opt}</span>
                              <span>{pct}%</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Location Card */}
                  {msg.message_type === 'location' && !msg.is_deleted && (
                    <a
                      href={msg.content}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center gap-2 p-2.5 rounded-xl bg-black/15 my-1 text-xs font-medium"
                    >
                      <MapPin className="w-5 h-5 text-rose-400 shrink-0" />
                      <span>Open Shared Location in Maps</span>
                    </a>
                  )}

                  {msg.attachments.map((att, aIdx) => (
                    <div key={aIdx} className="mb-1.5">
                      {att.file_type === 'image' ? (
                        <img
                          src={att.file_url}
                          alt={att.file_name}
                          onClick={(e) => {
                            e.stopPropagation();
                            setPreviewImg(att.file_url);
                          }}
                          className="rounded-xl max-h-60 object-cover cursor-zoom-in"
                        />
                      ) : att.file_type === 'video' ? (
                        <video src={att.file_url} controls className="rounded-xl max-h-60 w-full" />
                      ) : att.mime_type?.startsWith('audio/') || att.file_name.endsWith('.webm') ? (
                        <audio src={att.file_url} controls className="w-56 max-w-full" />
                      ) : (
                        <a
                          href={att.file_url}
                          target="_blank"
                          rel="noreferrer"
                          download={att.file_name}
                          onClick={(e) => e.stopPropagation()}
                          className={`flex items-center gap-2.5 p-2.5 rounded-xl ${isMine ? 'bg-white/15' : 'bg-zinc-100 dark:bg-zinc-800'}`}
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

                  {msg.message_type !== 'poll' && msg.message_type !== 'location' && (
                    <p className={`${fontSizeClass} whitespace-pre-wrap break-words ${msg.is_deleted ? 'italic opacity-65' : ''}`}>
                      {msg.is_deleted ? msg.content : renderMessageText(msg.content)}
                    </p>
                  )}

                  <div className="flex items-center justify-end gap-1 mt-1 text-[10px] opacity-75">
                    {isStarred && <Star className="w-3 h-3 text-amber-400 fill-amber-400" />}
                    {msg.expires_at && <Timer className="w-3 h-3 text-emerald-400" />}
                    {msg.is_edited && !msg.is_deleted && <span>edited</span>}
                    <span>{new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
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
                  <div className="mt-1 p-1.5 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-xl flex flex-wrap items-center gap-1 z-20">
                    {QUICK_EMOJIS.map((em) => (
                      <button key={em} onClick={() => handleReaction(msg.id, em)} className="p-1 hover:scale-125 transition text-sm">
                        {em}
                      </button>
                    ))}
                    <div className="w-px h-4 bg-zinc-200 dark:bg-zinc-700 mx-0.5" />
                    <button onClick={() => { setReplyTo(msg); setActiveMenuMsgId(null); }} className="p-1.5 text-zinc-500 hover:text-brand-500" title="Reply">
                      <Reply className="w-4 h-4" />
                    </button>
                    <button onClick={() => { setForwardMsg(msg); setActiveMenuMsgId(null); }} className="p-1.5 text-zinc-500 hover:text-brand-500" title="Forward">
                      <Forward className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => {
                        navigator.clipboard?.writeText(msg.content);
                        setActiveMenuMsgId(null);
                        showToast('Copied!');
                      }}
                      className="p-1.5 text-zinc-500 hover:text-brand-500"
                      title="Copy"
                    >
                      <Copy className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => {
                        setStarredIds(toggleStarredId(msg.id));
                        setActiveMenuMsgId(null);
                      }}
                      className={`p-1.5 ${isStarred ? 'text-amber-500' : 'text-zinc-500'}`}
                      title="Star"
                    >
                      <Star className="w-4 h-4" />
                    </button>
                    <button onClick={() => handlePinMessage(msg.id)} className="p-1.5 text-zinc-500 hover:text-brand-500" title="Pin">
                      <Pin className="w-4 h-4" />
                    </button>
                    <button onClick={() => { setInfoMsg(msg); setActiveMenuMsgId(null); }} className="p-1.5 text-zinc-500 hover:text-brand-500" title="Info">
                      <Info className="w-4 h-4" />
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
            </React.Fragment>
          );
        })}

        {typingUser && (
          <div className="flex items-start">
            <div className="px-4 py-2.5 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-zinc-400 animate-bounce" />
              <span className="w-1.5 h-1.5 rounded-full bg-zinc-400 animate-bounce [animation-delay:0.15s]" />
              <span className="w-1.5 h-1.5 rounded-full bg-zinc-400 animate-bounce [animation-delay:0.3s]" />
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {toast && (
        <div className="mx-auto mb-2 px-3.5 py-1 rounded-full bg-zinc-900 text-white text-xs shadow-lg">
          {toast}
        </div>
      )}

      {uploading && <div className="px-4 py-1.5 bg-brand-500/10 text-brand-500 text-xs">Uploading media...</div>}

      {/* @Mention Autocomplete */}
      {mentionQuery !== null && conversation && (
        <div className="px-3 py-1.5 bg-white dark:bg-zinc-900 border-t border-zinc-200 dark:border-zinc-800 flex gap-2 overflow-x-auto">
          {conversation.members
            .filter((m) => m.id !== user?.id && (m.username.toLowerCase().includes(mentionQuery) || m.profile.display_name.toLowerCase().includes(mentionQuery)))
            .map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => insertMention(m.username)}
                className="px-2.5 py-1 rounded-xl bg-brand-500/10 text-brand-500 text-xs font-semibold shrink-0"
              >
                @{m.username} ({m.profile.display_name})
              </button>
            ))}
        </div>
      )}

      {(replyTo || editingMsg) && (
        <div className="px-4 py-2 bg-zinc-100 dark:bg-zinc-900 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between text-xs">
          <div className="truncate">
            <span className="font-semibold text-brand-500">
              {editingMsg
                ? 'Editing message'
                : `Replying to ${replyTo?.sender?.display_name} (@${replyTo?.sender?.username || 'user'})`}
            </span>
            <p className="text-zinc-500 truncate">{editingMsg ? editingMsg.content : replyTo?.content}</p>
          </div>
          <button onClick={() => { setReplyTo(null); setEditingMsg(null); setText(''); }}>
            <X className="w-4 h-4 text-zinc-400" />
          </button>
        </div>
      )}

      {showEmojiPicker && (
        <div className="p-2.5 bg-white dark:bg-zinc-900 border-t border-zinc-200 dark:border-zinc-800 grid grid-cols-8 gap-1.5">
          {EMOJI_PALETTE.map((em) => (
            <button key={em} type="button" onClick={() => setText((t) => t + em)} className="text-xl p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-xl">
              {em}
            </button>
          ))}
        </div>
      )}

      {showPlusMenu && (
        <div className="px-4 py-2.5 bg-white dark:bg-zinc-900 border-t border-zinc-200 dark:border-zinc-800 flex items-center gap-3 text-xs">
          <button type="button" onClick={() => { setShowPlusMenu(false); setShowPollModal(true); }} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-brand-500/10 text-brand-500 font-semibold">
            <BarChart2 className="w-4 h-4" /> Poll
          </button>
          <button type="button" onClick={handleShareLocation} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500/10 text-emerald-500 font-semibold">
            <MapPin className="w-4 h-4" /> Location
          </button>
        </div>
      )}

      {/* Composer */}
      <form onSubmit={handleSend} className="p-2.5 border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 flex items-center gap-1.5">
        <input ref={fileInputRef} type="file" onChange={handleFileChange} className="hidden" accept="image/*,video/*,.pdf,.doc,.docx,.txt,.csv,.xlsx,.zip" />
        <button type="button" onClick={() => setShowPlusMenu(!showPlusMenu)} className="p-2 rounded-2xl text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900">
          <Plus className="w-5 h-5" />
        </button>
        <button type="button" onClick={() => setShowGalleryPicker(true)} className="p-2 rounded-2xl text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900">
          <Paperclip className="w-5 h-5" />
        </button>
        <button type="button" onClick={() => setShowEmojiPicker(!showEmojiPicker)} className="p-2 rounded-2xl text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900">
          <Smile className="w-5 h-5" />
        </button>
        <input
          type="text"
          value={text}
          onChange={(e) => handleTyping(e.target.value)}
          placeholder="Message (@ to mention)..."
          className="flex-1 min-w-0 px-3.5 py-2.5 rounded-2xl bg-zinc-100 dark:bg-zinc-900 text-sm outline-none"
        />
        {text.trim() ? (
          <button type="submit" className="p-2.5 rounded-2xl bg-brand-600 hover:bg-brand-500 text-white shadow-sm transition">
            <Send className="w-5 h-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={startVoiceNote}
            className={`p-2.5 rounded-2xl transition ${recording ? 'bg-rose-600 text-white animate-pulse' : 'bg-brand-600 text-white'}`}
          >
            {recording ? <Square className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
          </button>
        )}
      </form>

      {/* Modals: Poll, Shared Media, Info, Forward, Report, Group, Image Preview */}
      {showPollModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={handleCreatePoll} className="bg-white dark:bg-zinc-900 rounded-3xl p-5 w-full max-w-sm space-y-3">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-sm">Create Poll</h3>
              <button type="button" onClick={() => setShowPollModal(false)}><X className="w-4 h-4" /></button>
            </div>
            <input required value={pollQuestion} onChange={(e) => setPollQuestion(e.target.value)} placeholder="Ask a question..." className="w-full px-3.5 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-sm outline-none" />
            {pollOptions.map((opt, idx) => (
              <input
                key={idx}
                required={idx < 2}
                value={opt}
                onChange={(e) => setPollOptions((p) => p.map((v, i) => (i === idx ? e.target.value : v)))}
                placeholder={`Option ${idx + 1}`}
                className="w-full px-3.5 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-sm outline-none"
              />
            ))}
            {pollOptions.length < 4 && (
              <button type="button" onClick={() => setPollOptions((p) => [...p, ''])} className="text-xs text-brand-500 font-semibold">
                + Add Option
              </button>
            )}
            <button type="submit" className="w-full py-2.5 rounded-xl bg-brand-600 text-white text-xs font-semibold">Send Poll</button>
          </form>
        </div>
      )}

      {showMediaGallery && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-3xl p-5 w-full max-w-md max-h-[80vh] flex flex-col">
            <div className="flex justify-between items-center mb-3">
              <h3 className="font-bold text-sm">Shared Media & Files</h3>
              <button onClick={() => setShowMediaGallery(false)}><X className="w-4 h-4" /></button>
            </div>
            <div className="overflow-y-auto grid grid-cols-3 gap-2">
              {sharedMedia.length === 0 ? (
                <p className="col-span-3 text-center text-xs text-zinc-500 py-8">No shared media yet.</p>
              ) : (
                sharedMedia.map((att, i) =>
                  att.file_type === 'image' ? (
                    <img key={i} src={att.file_url} alt={att.file_name} onClick={() => setPreviewImg(att.file_url)} className="w-full h-24 object-cover rounded-xl cursor-pointer" />
                  ) : (
                    <a key={i} href={att.file_url} target="_blank" rel="noreferrer" className="p-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 flex flex-col items-center justify-center text-[10px] text-center">
                      <FileText className="w-5 h-5 mb-1 text-brand-500" />
                      <span className="truncate w-full">{att.file_name}</span>
                    </a>
                  )
                )
              )}
            </div>
          </div>
        </div>
      )}

      {infoMsg && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-3xl p-5 w-full max-w-sm space-y-2.5">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-sm">Message Info</h3>
              <button onClick={() => setInfoMsg(null)}><X className="w-4 h-4" /></button>
            </div>
            <p className="text-xs text-zinc-500">Sent: {new Date(infoMsg.created_at).toLocaleString()}</p>
            <div className="space-y-1 text-xs">
              {infoMsg.receipts.map((rc, i) => (
                <div key={i} className="flex justify-between py-1 border-b border-zinc-200 dark:border-zinc-800">
                  <span className="capitalize">{rc.status}</span>
                  <span className="text-zinc-500">{rc.read_at ? new Date(rc.read_at).toLocaleTimeString() : 'Pending'}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {forwardMsg && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-3xl p-5 w-full max-w-sm">
            <div className="flex justify-between items-center mb-3">
              <h3 className="font-bold text-sm">Forward message to</h3>
              <button onClick={() => setForwardMsg(null)}><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-1.5 max-h-60 overflow-y-auto">
              {allConvs.map((c) => (
                <button key={c.id} onClick={() => handleForward(c.id)} className="w-full flex items-center gap-3 p-2.5 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 text-left">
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
            <input type="text" required value={reportReason} onChange={(e) => setReportReason(e.target.value)} placeholder="Reason..." className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-sm outline-none" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowReportModal(false)} className="px-4 py-2 text-xs text-zinc-500">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold">Submit</button>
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
                    <button onClick={async () => { await supabase.from('conversation_members').delete().eq('conversation_id', convId).eq('user_id', m.id); loadData(); }} className="text-rose-500">
                      Remove
                    </button>
                  )}
                </div>
              ))}
              <p className="text-[11px] font-semibold text-zinc-500 pt-2">Add Members</p>
              {allUsers.filter((u) => !conversation.members.some((m) => m.id === u.id)).map((u) => (
                <div key={u.id} className="flex items-center justify-between text-xs py-1">
                  <span>{u.profile.display_name}</span>
                  <button onClick={async () => { await supabase.from('conversation_members').insert({ conversation_id: convId, user_id: u.id, role: 'member' }); loadData(); }} className="text-brand-500 font-semibold">
                    Add
                  </button>
                </div>
              ))}
            </div>
            <button onClick={async () => { await supabase.from('conversation_members').delete().eq('conversation_id', convId).eq('user_id', user!.id); navigate('/'); }} className="w-full py-2.5 rounded-xl bg-rose-500/10 text-rose-500 text-xs font-semibold">
              Leave Group
            </button>
          </div>
        </div>
      )}

      {showGalleryPicker && (
        <GalleryPickerModal
          onClose={() => setShowGalleryPicker(false)}
          onSendAttachments={async (attachments, caption) => {
            if (!user) return;
            const firstType = attachments[0]?.file_type;
            const msgType = firstType === 'image' ? 'image' : firstType === 'video' ? 'video' : 'document';
            await supabase.from('messages').insert({
              conversation_id: convId,
              sender_id: user.id,
              content: caption || attachments.map((a) => a.file_name).join(', '),
              message_type: msgType,
              reply_to_id: replyTo?.id ?? null,
              attachments_json: attachments,
              expires_at: expiresIso(),
            });
            setReplyTo(null);
            loadData();
          }}
        />
      )}

      {previewImg && (
        <div onClick={() => setPreviewImg(null)} className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4">
          <img src={previewImg} alt="Preview" className="max-w-full max-h-full rounded-2xl object-contain" />
        </div>
      )}
    </div>
  );
};
