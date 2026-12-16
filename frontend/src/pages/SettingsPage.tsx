import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  Camera,
  LogOut,
  Moon,
  Shield,
  ShieldAlert,
  Sun,
  Trash2,
  UserX,
} from 'lucide-react';
import { api, formatApiError, getApiBaseUrl } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { Avatar } from '../components/Avatar';
import { User } from '../types';

export const SettingsPage: React.FC = () => {
  const { user, setUser, logout } = useAuth();
  const navigate = useNavigate();
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  const [displayName, setDisplayName] = useState(user?.profile.display_name || '');
  const [username, setUsername] = useState(user?.username || '');
  const [bio, setBio] = useState(user?.profile.bio || '');
  const [statusText, setStatusText] = useState(user?.profile.status_text || '');
  const [privacyLastSeen, setPrivacyLastSeen] = useState(user?.profile.privacy_last_seen || 'everyone');
  const [readReceipts, setReadReceipts] = useState(user?.profile.privacy_read_receipts ?? true);
  const [notifEnabled, setNotifEnabled] = useState(user?.profile.notifications_enabled ?? true);
  const [notifSound, setNotifSound] = useState(user?.profile.notification_sound || 'default');
  const [theme, setTheme] = useState<'dark' | 'light'>(
    user?.profile.theme_preference === 'light' ? 'light' : 'dark'
  );
  const [blockedUsers, setBlockedUsers] = useState<User[]>([]);
  const [savedMsg, setSavedMsg] = useState('');

  useEffect(() => {
    api.get('/api/users/blocked/list').then((res) => setBlockedUsers(res.data.blocked_users)).catch(() => {});
  }, []);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.put('/api/users/me/profile', {
        display_name: displayName,
        username,
        bio,
        status_text: statusText,
        privacy_last_seen: privacyLastSeen,
        privacy_read_receipts: readReceipts,
        notifications_enabled: notifEnabled,
        notification_sound: notifSound,
        theme_preference: theme,
      });
      setUser(res.data);
      document.documentElement.classList.toggle('dark', theme === 'dark');
      setSavedMsg('Settings saved!');
      setTimeout(() => setSavedMsg(''), 2500);
    } catch (err: any) {
      alert(formatApiError(err, 'Failed to update settings.'));
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const form = new FormData();
    form.append('file', file);
    try {
      const res = await api.post('/api/media/avatar', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      if (user) {
        setUser({ ...user, profile: { ...user.profile, avatar_url: res.data.avatar_url } });
      }
    } catch (err: any) {
      alert(formatApiError(err, 'Avatar upload failed.'));
    }
  };

  const toggleTheme = async () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    document.documentElement.classList.toggle('dark', next === 'dark');
    await api.put('/api/users/me/profile', { theme_preference: next }).catch(() => {});
  };

  const handleUnblock = async (id: number) => {
    await api.delete(`/api/users/${id}/block`);
    setBlockedUsers((prev) => prev.filter((u) => u.id !== id));
  };

  const handleDeleteAccount = async () => {
    if (!window.confirm('Permanently delete your ConnectX account and all messages?')) return;
    await api.delete('/api/users/me');
    await logout();
  };

  return (
    <div className="flex flex-col h-full">
      <header className="px-4 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
        <h1 className="text-lg font-bold">Settings</h1>
        <button
          onClick={toggleTheme}
          className="p-2 rounded-xl bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300"
          title="Toggle Theme"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </header>

      <div className="flex-1 overflow-y-auto px-4 py-4 pb-24 space-y-5">
        <div className="flex items-center gap-4 p-4 rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800">
          <div className="relative">
            <Avatar name={displayName || 'User'} src={user?.profile.avatar_url} size="xl" />
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/*"
              onChange={handleAvatarUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => avatarInputRef.current?.click()}
              className="absolute bottom-0 right-0 p-1.5 rounded-full bg-brand-600 text-white shadow-md"
            >
              <Camera className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="min-w-0">
            <h2 className="font-bold text-base truncate">{user?.profile.display_name}</h2>
            <p className="text-xs text-zinc-500">@{user?.username}</p>
            <p className="text-xs text-zinc-400 truncate mt-0.5">{user?.email}</p>
          </div>
        </div>

        {user?.is_admin && (
          <button
            onClick={() => navigate('/admin')}
            className="w-full flex items-center justify-between p-4 rounded-2xl bg-brand-600/10 border border-brand-500/30 text-brand-500 font-semibold text-sm"
          >
            <span className="flex items-center gap-2">
              <ShieldAlert className="w-5 h-5" /> Open Admin Panel
            </span>
            <span>→</span>
          </button>
        )}

        <form onSubmit={saveProfile} className="space-y-4 bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-3xl p-4">
          <h3 className="font-semibold text-sm">Profile & Preferences</h3>
          <div className="space-y-3">
            <div>
              <label className="text-xs text-zinc-500">Display Name</label>
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-sm outline-none"
              />
            </div>
            <div>
              <label className="text-xs text-zinc-500">Username</label>
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-sm outline-none"
              />
            </div>
            <div>
              <label className="text-xs text-zinc-500">Bio</label>
              <input
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-sm outline-none"
              />
            </div>
            <div>
              <label className="text-xs text-zinc-500">Status</label>
              <input
                value={statusText}
                onChange={(e) => setStatusText(e.target.value)}
                className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-sm outline-none"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
            <h4 className="font-semibold text-xs text-zinc-500 flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5" /> Privacy
            </h4>
            <div className="flex items-center justify-between text-sm">
              <span>Last Seen</span>
              <select
                value={privacyLastSeen}
                onChange={(e) => setPrivacyLastSeen(e.target.value as any)}
                className="px-2.5 py-1.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-xs outline-none"
              >
                <option value="everyone">Everyone</option>
                <option value="contacts">Contacts</option>
                <option value="nobody">Nobody</option>
              </select>
            </div>
            <label className="flex items-center justify-between text-sm cursor-pointer">
              <span>Read Receipts</span>
              <input
                type="checkbox"
                checked={readReceipts}
                onChange={(e) => setReadReceipts(e.target.checked)}
              />
            </label>
          </div>

          <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
            <h4 className="font-semibold text-xs text-zinc-500 flex items-center gap-1.5">
              <Bell className="w-3.5 h-3.5" /> Notifications
            </h4>
            <label className="flex items-center justify-between text-sm cursor-pointer">
              <span>Push & In-App Alerts</span>
              <input
                type="checkbox"
                checked={notifEnabled}
                onChange={(e) => setNotifEnabled(e.target.checked)}
              />
            </label>
            <div className="flex items-center justify-between text-sm">
              <span>Notification Sound</span>
              <select
                value={notifSound}
                onChange={(e) => setNotifSound(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-xs outline-none"
              >
                <option value="default">ConnectX Chime</option>
                <option value="pulse">Pulse</option>
                <option value="silent">Silent</option>
              </select>
            </div>
          </div>

          {savedMsg && <p className="text-xs text-emerald-500 font-medium">{savedMsg}</p>}
          <button
            type="submit"
            className="w-full py-3 rounded-2xl bg-brand-600 hover:bg-brand-500 text-white font-semibold text-sm"
          >
            Save Changes
          </button>
        </form>

        {blockedUsers.length > 0 && (
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-3xl p-4 space-y-2">
            <h3 className="font-semibold text-sm flex items-center gap-2">
              <UserX className="w-4 h-4 text-rose-500" /> Blocked Users
            </h3>
            {blockedUsers.map((bu) => (
              <div key={bu.id} className="flex items-center justify-between py-1.5 text-sm">
                <span>@{bu.username}</span>
                <button
                  onClick={() => handleUnblock(bu.id)}
                  className="text-xs text-brand-500 font-medium"
                >
                  Unblock
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-3xl p-4 text-xs text-zinc-500">
          <span className="font-semibold text-zinc-700 dark:text-zinc-300">Connected Server:</span>{' '}
          {getApiBaseUrl() || window.location.origin}
        </div>

        <div className="space-y-2.5">
          <button
            onClick={logout}
            className="w-full py-3 rounded-2xl bg-zinc-200/70 dark:bg-zinc-900 text-sm font-semibold flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" /> Sign Out
          </button>
          <button
            onClick={handleDeleteAccount}
            className="w-full py-3 rounded-2xl bg-rose-500/10 text-rose-500 text-sm font-semibold flex items-center justify-center gap-2"
          >
            <Trash2 className="w-4 h-4" /> Delete Account
          </button>
        </div>
      </div>
    </div>
  );
};
