export interface UserProfile {
  display_name: string;
  bio: string;
  avatar_url: string | null;
  status_text: string;
  privacy_last_seen: 'everyone' | 'contacts' | 'nobody';
  privacy_profile_photo: 'everyone' | 'contacts' | 'nobody';
  privacy_read_receipts: boolean;
  notifications_enabled: boolean;
  notification_sound: string;
  theme_preference: 'dark' | 'light' | 'system';
}

export interface User {
  id: number;
  email?: string;
  username: string;
  is_active: boolean;
  is_admin: boolean;
  is_online: boolean;
  last_seen: string | null;
  created_at: string;
  profile: UserProfile;
  role?: string;
  is_blocked?: boolean;
}

export interface MessageAttachment {
  id: number;
  file_name: string;
  file_url: string;
  file_type: 'image' | 'video' | 'pdf' | 'document';
  mime_type: string;
  file_size: number;
  thumbnail_url: string | null;
}

export interface MessageReaction {
  id: number;
  user_id: number;
  emoji: string;
}

export interface MessageReceipt {
  user_id: number;
  status: 'sent' | 'delivered' | 'read';
  delivered_at: string | null;
  read_at: string | null;
}

export interface Message {
  id: number;
  conversation_id: number;
  sender_id: number | null;
  sender: {
    id: number;
    username: string;
    display_name: string;
    avatar_url: string | null;
  } | null;
  content: string;
  message_type: 'text' | 'image' | 'video' | 'document' | 'system' | 'call';
  reply_to_id: number | null;
  reply_preview: {
    id: number;
    sender_name: string;
    content: string;
    message_type: string;
  } | null;
  forwarded_from_id: number | null;
  is_edited: boolean;
  edited_at: string | null;
  is_deleted: boolean;
  created_at: string;
  attachments: MessageAttachment[];
  reactions: MessageReaction[];
  receipts: MessageReceipt[];
}

export interface Conversation {
  id: number;
  type: 'direct' | 'group';
  title: string;
  avatar_url: string | null;
  description: string | null;
  is_pinned: boolean;
  is_archived: boolean;
  is_muted: boolean;
  unread_count: number;
  last_message_at: string;
  last_message: Message | null;
  other_user: User | null;
  members: User[];
}

export interface CallRecord {
  id: number;
  caller_id: number;
  callee_id: number;
  direction: 'incoming' | 'outgoing';
  call_type: 'voice' | 'video';
  status: 'ringing' | 'active' | 'ended' | 'missed' | 'rejected';
  started_at: string;
  ended_at: string | null;
  duration_seconds: number;
  peer: User | null;
}

export interface AppNotification {
  id: number;
  type: string;
  title: string;
  body: string;
  data_json: string;
  is_read: boolean;
  created_at: string;
}
