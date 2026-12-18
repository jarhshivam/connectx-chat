import React, { useEffect, useState } from 'react';
import { BrowserRouter, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { CheckCheck, MessageCircle, Phone, Send, Settings, Users, X } from 'lucide-react';
import { supabase } from './lib/supabase';
import { markConversationRead } from './lib/chatService';
import { nativeNotifications } from './lib/nativeNotifications';
import { Avatar } from './components/Avatar';

import { AuthProvider, useAuth } from './context/AuthContext';
import { SocketProvider, useSocket } from './context/SocketContext';
import { BrandLogo } from './components/BrandLogo';
import { ActiveCallState, CallOverlay } from './components/CallOverlay';
import { GroupCallOverlay, GroupCallState } from './components/GroupCallOverlay';
import { TermsAndPermissionsModal } from './components/TermsAndPermissionsModal';
import { AuthPage } from './pages/AuthPage';
import { ChatsPage } from './pages/ChatsPage';
import { ChatRoomPage } from './pages/ChatRoomPage';
import { ContactsPage } from './pages/ContactsPage';
import { CallsPage } from './pages/CallsPage';
import { SettingsPage } from './pages/SettingsPage';

const AppShell: React.FC = () => {
  const { user, loading } = useAuth();
  const { subscribe, sendEvent } = useSocket();
  const location = useLocation();
  const navigate = useNavigate();
  const [activeCall, setActiveCall] = useState<ActiveCallState | null>(null);
  const [callMinimized, setCallMinimized] = useState(false);
  const [activeGroupCall, setActiveGroupCall] = useState<GroupCallState | null>(null);
  const [groupCallMinimized, setGroupCallMinimized] = useState(false);
  const [groupInvite, setGroupInvite] = useState<{
    roomId: string;
    title: string;
    callType: 'voice' | 'video';
    hostName: string;
  } | null>(null);
  const [msgPopup, setMsgPopup] = useState<{
    conversationId: number;
    senderName: string;
    senderAvatar?: string | null;
    body: string;
  } | null>(null);
  const [quickReply, setQuickReply] = useState('');

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    SplashScreen.hide().catch(() => {});
    StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
    StatusBar.setBackgroundColor({ color: '#09090b' }).catch(() => {});
    nativeNotifications.requestPermission();

    const backSub = CapApp.addListener('backButton', ({ canGoBack }) => {
      if (activeCall && !callMinimized) {
        setCallMinimized(true);
        return;
      }
      if (activeGroupCall && !groupCallMinimized) {
        setGroupCallMinimized(true);
        return;
      }
      if (location.pathname !== '/' && canGoBack) {
        navigate(-1);
      } else if (!activeCall && !activeGroupCall) {
        CapApp.exitApp();
      }
    });

    const stateSub = CapApp.addListener('appStateChange', ({ isActive }) => {
      if (user) {
        supabase
          .from('profiles')
          .update({ is_online: isActive, last_seen: new Date().toISOString() })
          .eq('id', user.id)
          .then(() => {});
      }
    });

    return () => {
      backSub.then((h) => h.remove()).catch(() => {});
      stateSub.then((h) => h.remove()).catch(() => {});
    };
  }, [location.pathname, navigate, user, activeCall, callMinimized, activeGroupCall, groupCallMinimized]);

  useEffect(() => {
    return subscribe(async (ev) => {
      if (ev.event === 'call:incoming' && !activeCall) {
        setCallMinimized(false);
        setActiveCall({
          mode: 'incoming',
          callId: ev.call_id,
          callType: ev.call_type || 'voice',
          peer: ev.caller,
          incomingSdp: ev.sdp,
        });
        nativeNotifications.showIncomingCall(
          ev.caller?.display_name || 'Someone',
          ev.call_type || 'voice'
        );
        if (ev.caller?.id) {
          sendEvent({
            event: 'call:ringing',
            target_user_id: ev.caller.id,
            call_id: ev.call_id,
          });
        }
        if ('Notification' in window && Notification.permission === 'granted') {
          try {
            new Notification(`Incoming ${ev.call_type || 'voice'} call`, {
              body: `${ev.caller?.display_name || 'Someone'} is calling you on ConnectX`,
              tag: `call-${ev.call_id || 'incoming'}`,
              requireInteraction: true,
            });
          } catch {
            // ignore
          }
        }
      } else if (ev.event === 'group-call:invite' && !activeGroupCall) {
        if (Array.isArray(ev.memberIds) && user && ev.memberIds.includes(user.id)) {
          setGroupInvite({
            roomId: ev.roomId,
            title: ev.title,
            callType: ev.callType || 'video',
            hostName: ev.hostName || 'Someone',
          });
        }
      } else if (ev.event === 'message:new' && ev.message && user && ev.message.sender_id !== user.id) {
        const convId = Number(ev.conversation_id || ev.message.conversation_id);
        if (location.pathname === `/chat/${convId}`) return;
        if (localStorage.getItem('connectx_dnd') === 'true') return;

        const [{ data: memberRow }, { data: sender }] = await Promise.all([
          supabase
            .from('conversation_members')
            .select('is_muted')
            .eq('conversation_id', convId)
            .eq('user_id', user.id)
            .maybeSingle(),
          supabase
            .from('profiles')
            .select('display_name, avatar_url')
            .eq('id', ev.message.sender_id)
            .maybeSingle(),
        ]);
        if (memberRow?.is_muted) return;

        const senderName = sender?.display_name || 'New Message';
        const body = ev.message.content || `Sent ${ev.message.message_type || 'a message'}`;

        if (user.profile?.notifications_enabled) {
          const soundPref = user.profile.notification_sound || 'default';
          if (soundPref !== 'silent') {
            try {
              const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
              const osc = ctx.createOscillator();
              const gain = ctx.createGain();
              const freq = soundPref === 'bell' ? 980 : soundPref === 'pop' ? 520 : 720;
              osc.type = soundPref === 'bell' ? 'triangle' : 'sine';
              osc.frequency.setValueAtTime(freq, ctx.currentTime);
              gain.gain.setValueAtTime(0.08, ctx.currentTime);
              gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.24);
              osc.connect(gain);
              gain.connect(ctx.destination);
              osc.start();
              osc.stop(ctx.currentTime + 0.25);
            } catch {
              // ignore
            }
          }
          navigator.vibrate?.(120);
          setQuickReply('');
          setMsgPopup({
            conversationId: convId,
            senderName,
            senderAvatar: sender?.avatar_url,
            body,
          });
          setTimeout(() => {
            setMsgPopup((cur) => (cur?.conversationId === convId ? null : cur));
          }, 8000);
          nativeNotifications.showMessage(senderName, body);
          if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            new Notification(senderName, { body, tag: `msg-${convId}` });
          }
        }
      }
    });
  }, [subscribe, activeCall, activeGroupCall, user, location.pathname]);

  if (loading) {
    return (
      <div className="h-full flex flex-col items-center justify-center bg-[#f4f7f9] dark:bg-obsidian-950 text-zinc-900 dark:text-white bg-[radial-gradient(circle_at_top,_rgba(16,185,129,0.16),transparent_60%)]">
        <BrandLogo size={68} className="animate-pulse shadow-glow rounded-2xl" />
        <p className="mt-4 text-sm font-semibold text-zinc-500 dark:text-zinc-400 tracking-wide">Loading ConnectX...</p>
      </div>
    );
  }

  if (!user) {
    return <AuthPage />;
  }

  const hideBottomNav = location.pathname.startsWith('/chat/');

  return (
    <div className="h-full flex flex-col bg-[#f4f7f9] dark:bg-obsidian-950 text-zinc-900 dark:text-zinc-100 safe-top bg-[radial-gradient(ellipse_at_top,_rgba(16,185,129,0.10),transparent_55%)]">
      <div className="flex-1 min-h-0 overflow-hidden">
        <Routes>
          <Route path="/" element={<ChatsPage />} />
          <Route path="/chat/:id" element={<ChatRoomPage onStartCall={setActiveCall} onStartGroupCall={setActiveGroupCall} />} />
          <Route path="/contacts" element={<ContactsPage onStartCall={setActiveCall} />} />
          <Route path="/calls" element={<CallsPage onStartCall={setActiveCall} onStartGroupCall={setActiveGroupCall} />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Routes>
      </div>

      {!hideBottomNav && (
        <nav className="fixed bottom-2 inset-x-3 z-30 rounded-3xl border border-zinc-200/80 dark:border-white/10 bg-white/90 dark:bg-obsidian-900/90 backdrop-blur-2xl shadow-2xl safe-bottom">
          <div className="grid grid-cols-4 h-16 max-w-lg mx-auto px-1.5">
            {[
              { to: '/', label: 'Chats', icon: MessageCircle },
              { to: '/contacts', label: 'Contacts', icon: Users },
              { to: '/calls', label: 'Calls', icon: Phone },
              { to: '/settings', label: 'Settings', icon: Settings },
            ].map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                className={({ isActive }) =>
                  `my-1.5 rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-all ${
                    isActive
                      ? 'bg-brand-500/15 text-brand-600 dark:text-brand-400 shadow-sm'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                  }`
                }
              >
                <Icon className="w-5 h-5" />
                <span>{label}</span>
              </NavLink>
            ))}
          </div>
        </nav>
      )}

      {msgPopup && (
        <div className="fixed top-4 inset-x-4 z-50 mx-auto max-w-md p-3.5 rounded-3xl bg-zinc-900/95 backdrop-blur-xl border border-brand-500/40 text-white shadow-2xl space-y-2.5 safe-top">
          <div
            onClick={() => {
              navigate(`/chat/${msgPopup.conversationId}`);
              setMsgPopup(null);
            }}
            className="flex items-center justify-between gap-3 cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <Avatar name={msgPopup.senderName} src={msgPopup.senderAvatar} size="sm" />
              <div className="min-w-0">
                <p className="font-bold text-sm truncate">{msgPopup.senderName}</p>
                <p className="text-xs text-zinc-300 truncate">{msgPopup.body}</p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={async (e) => {
                  e.stopPropagation();
                  if (user) await markConversationRead(msgPopup.conversationId, user.id);
                  setMsgPopup(null);
                }}
                className="p-1.5 rounded-xl bg-white/10 text-emerald-400 hover:bg-white/20"
                title="Mark as Read"
              >
                <CheckCheck className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMsgPopup(null);
                }}
                className="p-1.5 text-zinc-400 hover:text-white"
                title="Dismiss"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!quickReply.trim() || !user) return;
              const txt = quickReply.trim();
              setQuickReply('');
              await supabase.from('messages').insert({
                conversation_id: msgPopup.conversationId,
                sender_id: user.id,
                content: txt,
                message_type: 'text',
              });
              await markConversationRead(msgPopup.conversationId, user.id);
              setMsgPopup(null);
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={quickReply}
              onChange={(e) => setQuickReply(e.target.value)}
              placeholder="Quick reply..."
              className="flex-1 px-3 py-1.5 rounded-xl bg-zinc-800 text-xs text-white placeholder-zinc-400 outline-none border border-zinc-700 focus:border-brand-500"
            />
            <button
              type="submit"
              className="p-2 rounded-xl bg-brand-600 hover:bg-brand-500 text-white shrink-0"
              title="Send Quick Reply"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}

      {groupInvite && (
        <div className="fixed top-4 inset-x-4 z-50 mx-auto max-w-md p-4 rounded-3xl bg-zinc-900 border border-brand-500/40 text-white shadow-2xl flex items-center justify-between gap-3 safe-top">
          <div className="min-w-0">
            <p className="text-xs text-brand-400 font-semibold uppercase">
              Incoming {groupInvite.callType} conference
            </p>
            <p className="font-bold text-sm truncate">{groupInvite.title}</p>
            <p className="text-xs text-zinc-400 truncate">Started by {groupInvite.hostName}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setGroupInvite(null)}
              className="px-3 py-1.5 rounded-xl bg-zinc-800 text-xs"
            >
              Decline
            </button>
            <button
              onClick={() => {
                setActiveGroupCall({
                  roomId: groupInvite.roomId,
                  title: groupInvite.title,
                  callType: groupInvite.callType,
                });
                setGroupInvite(null);
              }}
              className="px-3.5 py-1.5 rounded-xl bg-emerald-600 text-xs font-semibold"
            >
              Join
            </button>
          </div>
        </div>
      )}

      {activeCall && (
        <CallOverlay
          call={activeCall}
          minimized={callMinimized}
          onMinimizeChange={setCallMinimized}
          onClose={() => {
            setCallMinimized(false);
            setActiveCall(null);
          }}
        />
      )}
      {activeGroupCall && (
        <GroupCallOverlay
          call={activeGroupCall}
          minimized={groupCallMinimized}
          onMinimizeChange={setGroupCallMinimized}
          onClose={() => {
            setGroupCallMinimized(false);
            setActiveGroupCall(null);
          }}
        />
      )}
      {user && user.profile.terms_accepted === false && (
        <TermsAndPermissionsModal requireAccept />
      )}
    </div>
  );
};

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <SocketProvider>
          <AppShell />
        </SocketProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
