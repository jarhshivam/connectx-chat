import React, { createContext, useContext, useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { supabase } from '../lib/supabase';
import { profileToUser } from '../lib/chatService';
import { User, UserProfile } from '../types';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  emailConfirmedNotice: string | null;
  clearEmailConfirmedNotice: () => void;
  login: (email: string, password: string) => Promise<void>;
  register: (data: { email: string; username: string; password: string; display_name: string }) => Promise<{ needsEmailConfirm: boolean }>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  setUser: React.Dispatch<React.SetStateAction<User | null>>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [emailConfirmedNotice, setEmailConfirmedNotice] = useState<string | null>(null);
  const clearEmailConfirmedNotice = () => setEmailConfirmedNotice(null);

  const applyTheme = (pref?: string) => {
    const html = document.documentElement;
    if (pref === 'dark') {
      html.classList.add('dark');
    } else {
      html.classList.remove('dark');
    }
  };

  const loadProfile = async (uid: string) => {
    let { data } = await supabase.from('profiles').select('*').eq('id', uid).maybeSingle();

    if (!data) {
      // Auto-create profile if auth user exists without a profile row yet
      const { data: authData } = await supabase.auth.getUser();
      const au = authData?.user;
      if (au && au.id === uid) {
        const meta = (au.user_metadata || {}) as Record<string, any>;
        const emailPrefix = (au.email || 'user').split('@')[0].replace(/[^a-zA-Z0-9_]/g, '');
        const fallbackUsername = (meta.username || `${emailPrefix}_${uid.slice(0, 4)}`).toLowerCase();
        const fallbackDisplay = meta.display_name || emailPrefix || 'ConnectX User';
        const { data: inserted } = await supabase
          .from('profiles')
          .upsert(
            {
              id: uid,
              email: au.email || '',
              username: fallbackUsername,
              display_name: fallbackDisplay,
              is_online: true,
              last_seen: new Date().toISOString(),
            },
            { onConflict: 'id' }
          )
          .select('*')
          .maybeSingle();
        data = inserted;
      }
    }

    if (data) {
      const u = profileToUser(data as UserProfile);
      setUser(u);
      applyTheme(data.theme_preference);
      supabase
        .from('profiles')
        .update({ is_online: true, last_seen: new Date().toISOString() })
        .eq('id', uid)
        .then(() => {});
    } else {
      setUser(null);
    }
  };

  const refreshUser = async () => {
    const { data } = await supabase.auth.getSession();
    if (data.session?.user) {
      await loadProfile(data.session.user.id);
    } else {
      setUser(null);
    }
    setLoading(false);
  };

  useEffect(() => {
    const checkUrlForConfirm = (urlStr: string) => {
      if (!urlStr) return;
      if (
        urlStr.includes('email_confirmed=1') ||
        urlStr.includes('type=signup') ||
        urlStr.includes('type=email')
      ) {
        setEmailConfirmedNotice(
          'Email confirmed! Your ConnectX account is verified. You can now sign in with your Email or @username.'
        );
      }
    };

    checkUrlForConfirm(window.location.href);
    const urlSub = Capacitor.isNativePlatform()
      ? CapApp.addListener('appUrlOpen', ({ url }) => {
          checkUrlForConfirm(url);
        })
      : null;

    refreshUser();
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' && window.location.hash.includes('type=signup')) {
        setEmailConfirmedNotice('Email confirmed! Welcome to ConnectX.');
      }
      if (session?.user) {
        loadProfile(session.user.id).finally(() => setLoading(false));
      } else {
        setUser(null);
        setLoading(false);
      }
    });
    return () => {
      sub.subscription.unsubscribe();
      urlSub?.then((h) => h.remove()).catch(() => {});
    };
  }, []);

  // Update online/offline presence on foreground/background/close + heartbeat
  useEffect(() => {
    if (!user) return;
    const setPresence = (online: boolean) => {
      supabase
        .from('profiles')
        .update({ is_online: online, last_seen: new Date().toISOString() })
        .eq('id', user.id)
        .then(() => {});
    };
    setPresence(document.visibilityState === 'visible');
    const heartbeat = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        setPresence(true);
      }
    }, 25_000);
    const onVis = () => setPresence(document.visibilityState === 'visible');
    const onUnload = () => setPresence(false);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.clearInterval(heartbeat);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('beforeunload', onUnload);
    };
  }, [user?.id]);

  const login = async (identifier: string, password: string) => {
    const raw = identifier.trim();
    if (!raw) throw new Error('Please enter your email or username.');
    if (!password) throw new Error('Please enter your password.');

    let loginEmail = raw.toLowerCase();
    // Allow signing in with @username or plain username
    if (!loginEmail.includes('@') || loginEmail.startsWith('@')) {
      const uname = loginEmail.replace(/^@/, '');
      const { data: prof } = await supabase
        .from('profiles')
        .select('email')
        .eq('username', uname)
        .maybeSingle();
      if (!prof?.email) {
        throw new Error('No account found with that username.');
      }
      loginEmail = prof.email.toLowerCase();
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: loginEmail,
      password,
    });
    if (error) throw error;
    if (data.user) {
      await loadProfile(data.user.id);
    }
  };

  const register = async (payload: {
    email: string;
    username: string;
    password: string;
    display_name: string;
  }) => {
    const uname = payload.username.trim().toLowerCase();
    const { data: existing } = await supabase
      .from('profiles')
      .select('id')
      .eq('username', uname)
      .maybeSingle();
    if (existing) {
      throw new Error('Username is already taken.');
    }

    const redirectUrl = Capacitor.isNativePlatform()
      ? 'connectx://chat?email_confirmed=1'
      : `${window.location.origin}/?email_confirmed=1`;

    const { data, error } = await supabase.auth.signUp({
      email: payload.email.trim().toLowerCase(),
      password: payload.password,
      options: {
        emailRedirectTo: redirectUrl,
        data: {
          username: uname,
          display_name: payload.display_name.trim(),
        },
      },
    });
    if (error) throw error;
    if (data.session && data.user) {
      await loadProfile(data.user.id);
      return { needsEmailConfirm: false };
    }
    return { needsEmailConfirm: true };
  };

  const logout = async () => {
    if (user) {
      await supabase
        .from('profiles')
        .update({ is_online: false, last_seen: new Date().toISOString() })
        .eq('id', user.id);
    }
    await supabase.auth.signOut();
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        emailConfirmedNotice,
        clearEmailConfirmedNotice,
        login,
        register,
        logout,
        refreshUser,
        setUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
