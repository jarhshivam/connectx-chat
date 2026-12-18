import React, { useState } from 'react';
import {
  Bell,
  BookOpen,
  CheckCircle2,
  FileText,
  Lock,
  MessageSquare,
  PhoneCall,
  Sparkles,
  UserPlus,
  Video,
  X,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';

interface UserManualModalProps {
  onClose: () => void;
  onSelectAuthMode?: (mode: 'login' | 'register') => void;
}

const SECTIONS = [
  {
    id: 'start',
    title: '1. Create Account & Sign In',
    icon: UserPlus,
    color: 'text-brand-500 bg-brand-500/10',
    items: [
      'Tap "Create Account" on the welcome screen.',
      'Enter your Display Name, a unique @username (letters, numbers, underscores), Email, and Password (6+ characters).',
      'If email confirmation is enabled, verify your email link, then tap "Sign In".',
      'Forgot password? Tap "Forgot password?" on Sign In to receive a reset email.',
      'After signing in, review and accept Terms & Privacy to unlock all features.',
    ],
  },
  {
    id: 'chat',
    title: '2. Real-Time Chat & 20+ Features',
    icon: MessageSquare,
    color: 'text-emerald-500 bg-emerald-500/10',
    items: [
      'Live Online / Offline Status: See "● Online" or "○ Offline • Last seen" in chat lists and headers.',
      'Reply to Specific Messages: Swipe right or tap Reply on any message, then tap the quote to jump to the original.',
      'Group Chats & @Mentions: Create groups in Chats, type @ to mention specific members.',
      'Reactions, Edit & Delete: Long-press or tap a message to react with emojis, edit, delete, forward, pin, or star.',
      'Polls & Disappearing Timers: Create live polls and set auto-delete timers inside any chat.',
      'Customize Chats: Change chat wallpaper, font size, and bubble style in Settings.',
    ],
  },
  {
    id: 'calls',
    title: '3. Voice, Video & Group Calls',
    icon: Video,
    color: 'text-violet-500 bg-violet-500/10',
    items: [
      '1-to-1 Voice & Video Calls: Tap the Phone or Video icon inside any chat.',
      'In-Call Controls: Switch front/rear camera, mute mic, toggle camera, speakerphone, or full-screen.',
      'Group & Conference Calls: Start multi-participant audio/video rooms from the Calls tab or group chats.',
      'Mobile Data & Strict NAT: Uses STUN + TURN relay. You can also set custom Metered TURN credentials in Settings.',
    ],
  },
  {
    id: 'media',
    title: '4. Media, Voice Notes & Location',
    icon: FileText,
    color: 'text-amber-500 bg-amber-500/10',
    items: [
      'Share Photos, Videos & PDFs/Docs: Use the attachment button in any chat with upload progress & preview.',
      'Voice Messages: Hold/tap the Microphone button to record, preview, and send audio notes.',
      'Camera Capture: Snap photos or record videos directly in chat or for your profile picture.',
      'Timed Location Sharing: Share your location for a limited duration and stop sharing anytime.',
    ],
  },
  {
    id: 'notifications',
    title: '5. Popups, Privacy & Permissions',
    icon: Bell,
    color: 'text-rose-500 bg-rose-500/10',
    items: [
      'Screen Popup Notifications: Incoming messages pop up at the top of your screen with a chime — tap to open the chat.',
      'On-Demand Permissions: Camera, Mic, Gallery, Contacts, Location, and Notifications are requested only when you use them.',
      'Privacy Controls: Manage Last Seen, Read Receipts, Blocked Users, Active Sessions, and Sign Out in Settings.',
    ],
  },
];

export const UserManualModal: React.FC<UserManualModalProps> = ({ onClose, onSelectAuthMode }) => {
  const [activeTab, setActiveTab] = useState<'manual' | 'how-to-get'>('manual');

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-lg max-h-[90vh] bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden text-zinc-900 dark:text-zinc-100">
        {/* Header */}
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between bg-gradient-to-r from-brand-600/10 via-accent-500/10 to-transparent">
          <div className="flex items-center gap-3">
            <BrandLogo size={38} className="rounded-xl" />
            <div>
              <h2 className="font-bold text-base flex items-center gap-1.5">
                Welcome to ConnectX <Sparkles className="w-4 h-4 text-brand-500" />
              </h2>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Complete User Manual & Quick Start Guide
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
            aria-label="Close manual"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-tabs */}
        <div className="px-5 pt-3 flex gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('manual')}
            className={`flex-1 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
              activeTab === 'manual'
                ? 'bg-brand-600 text-white'
                : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-500'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" /> All Features Manual
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('how-to-get')}
            className={`flex-1 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
              activeTab === 'how-to-get'
                ? 'bg-brand-600 text-white'
                : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-500'
            }`}
          >
            <PhoneCall className="w-3.5 h-3.5" /> How to Get & Setup
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {activeTab === 'manual' ? (
            <>
              <div className="p-3.5 rounded-2xl bg-brand-500/10 border border-brand-500/20 text-xs leading-relaxed">
                <p className="font-semibold text-brand-600 dark:text-brand-400 mb-1">
                  Welcome! Connect Instantly. Chat Freely.
                </p>
                <p className="text-zinc-600 dark:text-zinc-300">
                  ConnectX is your real-time messaging, media sharing, and HD voice/video calling app.
                  Follow the guide below to explore every feature.
                </p>
              </div>

              {SECTIONS.map((sec) => {
                const Icon = sec.icon;
                return (
                  <div
                    key={sec.id}
                    className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200/70 dark:border-zinc-800 space-y-2"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className={`p-2 rounded-xl ${sec.color}`}>
                        <Icon className="w-4 h-4" />
                      </span>
                      <h3 className="font-bold text-sm">{sec.title}</h3>
                    </div>
                    <ul className="space-y-1.5 pl-1">
                      {sec.items.map((item, idx) => (
                        <li key={idx} className="text-xs text-zinc-600 dark:text-zinc-300 flex items-start gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </>
          ) : (
            <div className="space-y-3">
              <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200/70 dark:border-zinc-800 space-y-2">
                <h3 className="font-bold text-sm flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-brand-500" /> Step 1: Get Your Account
                </h3>
                <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                  1. Open ConnectX and tap <strong>Create Account</strong>.<br />
                  2. Fill in Display Name, unique Username, Email, and Password.<br />
                  3. Tap <strong>Create ConnectX Account</strong> — you are ready to chat immediately!
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200/70 dark:border-zinc-800 space-y-2">
                <h3 className="font-bold text-sm flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-emerald-500" /> Step 2: Find Friends & Start Chatting
                </h3>
                <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                  1. Go to the <strong>Contacts</strong> tab at the bottom.<br />
                  2. Search any registered user by their <strong>@username</strong> or name.<br />
                  3. Tap their profile to open a real-time chat or start a Voice/Video call.
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200/70 dark:border-zinc-800 space-y-2">
                <h3 className="font-bold text-sm flex items-center gap-2">
                  <Lock className="w-4 h-4 text-amber-500" /> Step 3: Share APK with Friends
                </h3>
                <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                  Send <strong>ConnectX.apk</strong> to any Android phone, allow &quot;Install unknown apps&quot; when prompted, install, and have them register their own account to chat &amp; call with you in real time.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div className="p-4 border-t border-zinc-200 dark:border-zinc-800 flex gap-2 bg-zinc-50/80 dark:bg-zinc-900">
          {onSelectAuthMode ? (
            <>
              <button
                type="button"
                onClick={() => {
                  onSelectAuthMode('register');
                  onClose();
                }}
                className="flex-1 py-2.5 rounded-2xl bg-gradient-to-r from-brand-600 to-accent-500 text-white text-xs font-semibold"
              >
                Create Account
              </button>
              <button
                type="button"
                onClick={() => {
                  onSelectAuthMode('login');
                  onClose();
                }}
                className="flex-1 py-2.5 rounded-2xl bg-zinc-200 dark:bg-zinc-800 text-xs font-semibold"
              >
                Sign In
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 rounded-2xl bg-brand-600 text-white text-xs font-semibold"
            >
              Got It
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
