import { supabase } from './supabase';
import { Conversation, Message, User, UserProfile } from '../types';

export function profileToUser(p: UserProfile, role?: string, is_blocked?: boolean): User {
  return {
    id: p.id,
    email: p.email,
    username: p.username,
    is_active: p.is_active,
    is_admin: p.is_admin,
    is_online: p.is_online,
    last_seen: p.last_seen,
    created_at: p.created_at,
    profile: p,
    role,
    is_blocked,
  };
}

export async function fetchConversations(currentUserId: string, q = '', includeArchived = false): Promise<Conversation[]> {
  const { data: memberships, error } = await supabase
    .from('conversation_members')
    .select('*, conversations(*)')
    .eq('user_id', currentUserId);
  if (error || !memberships) return [];

  const convIds = memberships
    .filter((m: any) => includeArchived || !m.is_archived)
    .map((m: any) => m.conversation_id);
  if (convIds.length === 0) return [];

  const { data: allMembers } = await supabase
    .from('conversation_members')
    .select('conversation_id, role, user_id, profiles(*)')
    .in('conversation_id', convIds);

  const { data: recentMsgs } = await supabase
    .from('messages')
    .select('*, sender:profiles!messages_sender_id_fkey(id, username, display_name, avatar_url), message_reactions(*), message_receipts(*)')
    .in('conversation_id', convIds)
    .order('created_at', { ascending: false })
    .limit(convIds.length * 3);

  const results: Conversation[] = [];
  for (const m of memberships) {
    if (!includeArchived && m.is_archived) continue;
    const conv = m.conversations;
    if (!conv) continue;

    const membersForConv = (allMembers || [])
      .filter((am: any) => am.conversation_id === conv.id && am.profiles)
      .map((am: any) => profileToUser(am.profiles, am.role));

    const otherUser =
      conv.type === 'direct'
        ? membersForConv.find((u: User) => u.id !== currentUserId) || null
        : null;

    const rawLast = (recentMsgs || []).find((msg: any) => msg.conversation_id === conv.id);
    const lastMessage: Message | null = rawLast
      ? {
          id: rawLast.id,
          conversation_id: rawLast.conversation_id,
          sender_id: rawLast.sender_id,
          sender: rawLast.sender || null,
          content: rawLast.is_deleted ? 'This message was deleted' : rawLast.content,
          message_type: rawLast.message_type,
          reply_to_id: rawLast.reply_to_id,
          reply_preview: null,
          forwarded_from_id: rawLast.forwarded_from_id,
          is_edited: rawLast.is_edited,
          edited_at: rawLast.edited_at,
          is_deleted: rawLast.is_deleted,
          expires_at: rawLast.expires_at || null,
          poll_json: rawLast.poll_json || null,
          created_at: rawLast.created_at,
          attachments: rawLast.attachments_json || [],
          reactions: rawLast.message_reactions || [],
          receipts: rawLast.message_receipts || [],
        }
      : null;

    const title =
      conv.type === 'direct' && otherUser
        ? otherUser.profile.display_name
        : conv.title || 'Conversation';
    const avatar_url =
      conv.type === 'direct' && otherUser ? otherUser.profile.avatar_url : conv.avatar_url;

    if (q.trim()) {
      const term = q.trim().toLowerCase();
      const titleHit = title.toLowerCase().includes(term);
      const msgHit = (lastMessage?.content || '').toLowerCase().includes(term);
      if (!titleHit && !msgHit) continue;
    }

    results.push({
      id: conv.id,
      type: conv.type,
      title,
      avatar_url,
      description: conv.description,
      pinned_message_id: conv.pinned_message_id || null,
      is_pinned: m.is_pinned,
      is_archived: m.is_archived,
      is_muted: m.is_muted,
      unread_count: m.unread_count,
      last_message_at: conv.last_message_at,
      last_message: lastMessage,
      other_user: otherUser,
      members: membersForConv,
    });
  }

  results.sort((a, b) => {
    if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
    return new Date(b.last_message_at).getTime() - new Date(a.last_message_at).getTime();
  });
  return results;
}

export async function fetchMessages(conversationId: number, q = ''): Promise<Message[]> {
  let query = supabase
    .from('messages')
    .select('*, sender:profiles!messages_sender_id_fkey(id, username, display_name, avatar_url), message_reactions(*), message_receipts(*), poll_votes(*)')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true })
    .limit(150);

  if (q.trim()) {
    query = query.ilike('content', `%${q.trim()}%`).eq('is_deleted', false);
  }

  const { data, error } = await query;
  if (error || !data) return [];

  const nowMs = Date.now();
  const visible = data.filter((m: any) => !m.expires_at || new Date(m.expires_at).getTime() > nowMs);
  const byId = new Map<number, any>(visible.map((m: any) => [m.id, m]));

  return visible.map((m: any) => {
    const parent = m.reply_to_id ? byId.get(m.reply_to_id) : null;
    return {
      id: m.id,
      conversation_id: m.conversation_id,
      sender_id: m.sender_id,
      sender: m.sender || null,
      content: m.is_deleted ? 'This message was deleted' : m.content,
      message_type: m.message_type,
      reply_to_id: m.reply_to_id,
      reply_preview: parent
        ? {
            id: parent.id,
            sender_name: parent.sender?.display_name || 'User',
            sender_username: parent.sender?.username,
            content: parent.is_deleted ? 'This message was deleted' : parent.content.slice(0, 120),
            message_type: parent.message_type,
          }
        : null,
      forwarded_from_id: m.forwarded_from_id,
      is_edited: m.is_edited,
      edited_at: m.edited_at,
      is_deleted: m.is_deleted,
      expires_at: m.expires_at || null,
      poll_json: m.poll_json || null,
      poll_votes: m.poll_votes || [],
      created_at: m.created_at,
      attachments: m.is_deleted ? [] : m.attachments_json || [],
      reactions: m.message_reactions || [],
      receipts: m.message_receipts || [],
    };
  });
}

export async function markConversationRead(conversationId: number, userId: string): Promise<void> {
  await supabase
    .from('conversation_members')
    .update({ unread_count: 0 })
    .eq('conversation_id', conversationId)
    .eq('user_id', userId);

  const { data: msgIds } = await supabase
    .from('messages')
    .select('id')
    .eq('conversation_id', conversationId);
  if (msgIds && msgIds.length > 0) {
    await supabase
      .from('message_receipts')
      .update({ status: 'read', read_at: new Date().toISOString() })
      .eq('user_id', userId)
      .neq('status', 'read')
      .in(
        'message_id',
        msgIds.map((m: any) => m.id)
      );
  }
}

export async function uploadMediaFile(file: File, folder = 'attachments') {
  const ext = file.name.split('.').pop()?.toLowerCase() || 'bin';
  const path = `${folder}/${Date.now()}_${Math.random().toString(36).slice(2, 10)}.${ext}`;
  const { error } = await supabase.storage.from('connectx-media').upload(path, file, {
    cacheControl: '3600',
    upsert: false,
  });
  if (error) throw error;
  const { data } = supabase.storage.from('connectx-media').getPublicUrl(path);
  const fileType: 'image' | 'video' | 'pdf' | 'document' = ['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext)
    ? 'image'
    : ['mp4', 'webm', 'mov'].includes(ext)
    ? 'video'
    : ext === 'pdf'
    ? 'pdf'
    : 'document';
  return {
    file_name: file.name,
    file_url: data.publicUrl,
    file_type: fileType,
    mime_type: file.type || 'application/octet-stream',
    file_size: file.size,
  };
}
