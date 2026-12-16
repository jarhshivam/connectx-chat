import React, { createContext, useContext, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { User } from '../types';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (data: { email: string; username: string; password: string; display_name: string }) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  setUser: React.Dispatch<React.SetStateAction<User | null>>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const applyTheme = (pref?: string) => {
    const html = document.documentElement;
    if (pref === 'light') {
      html.classList.remove('dark');
    } else {
      html.classList.add('dark');
    }
  };

  const refreshUser = async () => {
    const token = localStorage.getItem('connectx_access_token');
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const res = await api.get<User>('/api/auth/me');
      setUser(res.data);
      applyTheme(res.data.profile?.theme_preference);
    } catch {
      localStorage.removeItem('connectx_access_token');
      localStorage.removeItem('connectx_refresh_token');
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshUser();
  }, []);

  const login = async (email: string, password: string) => {
    const res = await api.post('/api/auth/login', { email, password });
    localStorage.setItem('connectx_access_token', res.data.access_token);
    localStorage.setItem('connectx_refresh_token', res.data.refresh_token);
    setUser(res.data.user);
    applyTheme(res.data.user?.profile?.theme_preference);
  };

  const register = async (data: {
    email: string;
    username: string;
    password: string;
    display_name: string;
  }) => {
    const res = await api.post('/api/auth/register', data);
    localStorage.setItem('connectx_access_token', res.data.access_token);
    localStorage.setItem('connectx_refresh_token', res.data.refresh_token);
    setUser(res.data.user);
    applyTheme(res.data.user?.profile?.theme_preference);
  };

  const logout = async () => {
    try {
      await api.post('/api/auth/logout');
    } catch {
      // ignore network error on logout
    }
    localStorage.removeItem('connectx_access_token');
    localStorage.removeItem('connectx_refresh_token');
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, refreshUser, setUser }}>
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
