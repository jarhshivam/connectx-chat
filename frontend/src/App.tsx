import React, { useEffect, useState } from 'react';
import { BrowserRouter, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { PushNotifications } from '@capacitor/push-notifications';
import { MessageCircle, Phone, Settings, Users } from 'lucide-react';

import { AuthProvider, useAuth } from './context/AuthContext';
import { SocketProvider, useSocket } from './context/SocketContext';
import { api } from './lib/api';
import { BrandLogo } from './components/BrandLogo';
import { ActiveCallState, CallOverlay } from './components/CallOverlay';
import { AuthPage } from './pages/AuthPage';
import { ChatsPage } from './pages/ChatsPage';
import { ChatRoomPage } from './pages/ChatRoomPage';
import { ContactsPage } from './pages/ContactsPage';
import { CallsPage } from './pages/CallsPage';
import { SettingsPage } from './pages/SettingsPage';
import { AdminPage } from './pages/AdminPage';

const AppShell: React.FC = () => {
  const { user, loading } = useAuth();
  const { subscribe } = useSocket();
  const location = useLocation();
  const navigate = useNavigate();
  const [activeCall, setActiveCall] = useState<ActiveCallState | null>(null);

  // Native Capacitor setup: StatusBar, SplashScreen, Back button, Push Notifications
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    SplashScreen.hide().catch(() => {});
    StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
    StatusBar.setBackgroundColor({ color: '#09090b' }).catch(() => {});

    const backSub = CapApp.addListener('backButton', ({ canGoBack }) => {
      if (location.pathname !== '/' && canGoBack) {
        navigate(-1);
      } else {
        CapApp.exitApp();
      }
    });

    return () => {
      backSub.then((h) => h.remove()).catch(() => {});
    };
  }, [location.pathname, navigate]);

  // Register Push Notifications only when Firebase (google-services.json) is explicitly enabled
  useEffect(() => {
    if (!user || !Capacitor.isNativePlatform() || import.meta.env.VITE_ENABLE_FCM !== 'true') return;
    (async () => {
      try {
        const perm = await PushNotifications.requestPermissions();
        if (perm.receive === 'granted') {
          await PushNotifications.register();
          PushNotifications.addListener('registration', (token) => {
            api.post('/api/users/me/fcm-token', { fcm_token: token.value }).catch(() => {});
          });
        }
      } catch {
        // FCM google-services.json not configured
      }
    })();
  }, [user]);

  // Listen for incoming WebRTC calls
  useEffect(() => {
    return subscribe((ev) => {
      if (ev.event === 'call:incoming' && !activeCall) {
        setActiveCall({
          mode: 'incoming',
          callId: ev.call_id,
          callType: ev.call_type || 'voice',
          peer: ev.caller,
          incomingSdp: ev.sdp,
        });
      }
    });
  }, [subscribe, activeCall]);

  if (loading) {
    return (
      <div className="h-full flex flex-col items-center justify-center bg-zinc-950 text-white">
        <BrandLogo size={64} className="animate-pulse" />
        <p className="mt-4 text-sm text-zinc-400">Loading ConnectX...</p>
      </div>
    );
  }

  if (!user) {
    return <AuthPage />;
  }

  const hideBottomNav = location.pathname.startsWith('/chat/') || location.pathname.startsWith('/admin');

  return (
    <div className="h-full flex flex-col bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 safe-top">
      <div className="flex-1 min-h-0 overflow-hidden">
        <Routes>
          <Route path="/" element={<ChatsPage />} />
          <Route path="/chat/:id" element={<ChatRoomPage onStartCall={setActiveCall} />} />
          <Route path="/contacts" element={<ContactsPage onStartCall={setActiveCall} />} />
          <Route path="/calls" element={<CallsPage onStartCall={setActiveCall} />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/admin" element={<AdminPage />} />
        </Routes>
      </div>

      {!hideBottomNav && (
        <nav className="fixed bottom-0 inset-x-0 z-30 border-t border-zinc-200 dark:border-zinc-800 bg-white/95 dark:bg-zinc-950/95 backdrop-blur-md safe-bottom">
          <div className="grid grid-cols-4 h-16 max-w-lg mx-auto">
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
                  `flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition ${
                    isActive ? 'text-brand-500' : 'text-zinc-500 dark:text-zinc-400'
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

      {activeCall && <CallOverlay call={activeCall} onClose={() => setActiveCall(null)} />}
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
