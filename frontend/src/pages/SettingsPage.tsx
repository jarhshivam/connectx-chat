import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  BookOpen,
  Camera,
  Download,
  KeyRound,
  LogOut,
  Moon,
  Shield,
  Smartphone,
  Sun,
  Trash2,
  UserX,
} from 'lucide-react';
import { formatApiError, supabase } from '../lib/supabase';
import { profileToUser, uploadMediaFile } from '../lib/chatService';
import { BubbleStyleKey, FontSizeKey, getUiPrefs, setUiPref, WALLPAPERS, WallpaperKey } from '../lib/preferences';
import { PermissionName, recordPermissionEvent } from '../lib/permissions';
import { useAuth } from '../context/AuthContext';
import { Avatar } from '../components/Avatar';
import { TermsAndPermissionsModal } from '../components/TermsAndPermissionsModal';
import { UserManualModal } from '../components/UserManualModal';
import { User, UserProfile } from '../types';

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
    user?.profile.theme_preference === 'dark' ? 'dark' : 'light'
  );
  const [blockedUsers, setBlockedUsers] = useState<User[]>([]);
  const [savedMsg, setSavedMsg] = useState('');
  const [turnUrl, setTurnUrl] = useState(localStorage.getItem('connectx_turn_url') || '');
  const [turnUser, setTurnUser] = useState(localStorage.getItem('connectx_turn_user') || '');
  const [turnPass, setTurnPass] = useState(localStorage.getItem('connectx_turn_pass') || '');
  const [turnSaved, setTurnSaved] = useState('');
  const initPrefs = getUiPrefs();
  const [wallpaper, setWallpaper] = useState<WallpaperKey>(initPrefs.wallpaper);
  const [fontSize, setFontSize] = useState<FontSizeKey>(initPrefs.fontSize);
  const [bubbleStyle, setBubbleStyle] = useState<BubbleStyleKey>(initPrefs.bubbleStyle);
  const [showTerms, setShowTerms] = useState(false);
  const [showManual, setShowManual] = useState(false);
  const [dndEnabled, setDndEnabled] = useState(() => localStorage.getItem('connectx_dnd') === 'true');
  const [permMap, setPermMap] = useState<Record<string, string>>({});
  const [sessions, setSessions] = useState<any[]>([]);
  const [contactSync, setContactSync] = useState(false);

  const loadPrivacyData = async () => {
    if (!user) return;
    const [{ data: perms }, { data: sess }, { data: cs }] = await Promise.all([
      supabase.from('user_permissions').select('*').eq('user_id', user.id),
      supabase.from('user_sessions').select('*').eq('user_id', user.id).order('login_at', { ascending: false }).limit(10),
      supabase.from('contact_sync_preferences').select('*').eq('user_id', user.id).maybeSingle(),
    ]);
    if (perms) {
      const m: Record<string, string> = {};
      perms.forEach((p: any) => (m[p.permission_name] = p.status));
      setPermMap(m);
    }
    if (sess) setSessions(sess);
    if (cs) setContactSync(Boolean(cs.sync_enabled));
  };

  useEffect(() => {
    loadPrivacyData();
  }, [user?.id]);

  useEffect(() => {
    if (!user) return;
    (async () => {
      const { data } = await supabase
        .from('blocked_users')
        .select('blocked_id, profiles!blocked_users_blocked_id_fkey(*)')
        .eq('blocker_id', user.id);
      if (data) {
        setBlockedUsers(
          data
            .filter((b: any) => b.profiles)
            .map((b: any) => profileToUser(b.profiles as UserProfile))
        );
      }
    })();
  }, [user?.id]);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    try {
      const { data, error } = await supabase
        .from('profiles')
        .update({
          display_name: displayName.trim(),
          username: username.trim().toLowerCase(),
          bio: bio.trim(),
          status_text: statusText.trim(),
          privacy_last_seen: privacyLastSeen,
          privacy_read_receipts: readReceipts,
          notifications_enabled: notifEnabled,
          notification_sound: notifSound,
          theme_preference: theme,
          updated_at: new Date().toISOString(),
        })
        .eq('id', user.id)
        .select('*')
        .single();
      if (error) throw error;
      if (data) setUser(profileToUser(data as UserProfile));
      document.documentElement.classList.toggle('dark', theme === 'dark');
      setSavedMsg('Settings saved!');
      setTimeout(() => setSavedMsg(''), 2500);
    } catch (err: any) {
      alert(formatApiError(err, 'Failed to update settings.'));
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    try {
      const uploaded = await uploadMediaFile(file, 'avatars');
      const { data, error } = await supabase
        .from('profiles')
        .update({ avatar_url: uploaded.file_url })
        .eq('id', user.id)
        .select('*')
        .single();
      if (error) throw error;
      if (data) setUser(profileToUser(data as UserProfile));
    } catch (err: any) {
      alert(formatApiError(err, 'Avatar upload failed.'));
    }
  };

  const toggleTheme = async () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    document.documentElement.classList.toggle('dark', next === 'dark');
    if (user) {
      await supabase.from('profiles').update({ theme_preference: next }).eq('id', user.id);
    }
  };

  const handleUnblock = async (id: string) => {
    if (!user) return;
    await supabase.from('blocked_users').delete().eq('blocker_id', user.id).eq('blocked_id', id);
    setBlockedUsers((prev) => prev.filter((u) => u.id !== id));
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
        <div className="flex items-center gap-4 p-5 rounded-[28px] bg-gradient-to-br from-brand-500/15 via-accent-500/10 to-transparent border border-brand-500/25 shadow-lg">
          <div className="relative">
            <Avatar name={displayName || 'User'} src={user?.profile.avatar_url} size="xl" />
            <input ref={avatarInputRef} type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" />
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

        <div className="bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-3xl p-4 space-y-3">
          <h3 className="font-semibold text-sm flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-brand-500" /> Privacy & Permissions Center
          </h3>
          <div className="space-y-2 text-xs">
            {(['camera', 'microphone', 'gallery', 'contacts', 'notifications', 'location'] as PermissionName[]).map((p) => {
              const st = permMap[p] || 'prompt';
              const isGranted = st === 'granted';
              return (
                <div key={p} className="flex items-center justify-between py-1.5 border-b border-zinc-100 dark:border-zinc-800">
                  <span className="capitalize font-medium">{p}</span>
                  <div className="flex items-center gap-2">
                    <span className={isGranted ? 'text-emerald-500' : 'text-zinc-400'}>{st}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!user) return;
                        await recordPermissionEvent(user.id, p, isGranted ? 'revoked' : 'granted', 'privacy_dashboard');
                        loadPrivacyData();
                      }}
                      className="px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-800 font-semibold"
                    >
                      {isGranted ? 'Revoke' : 'Allow'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          <label className="flex items-center justify-between text-xs pt-1 cursor-pointer">
            <span>Optional Contact Sync</span>
            <input
              type="checkbox"
              checked={contactSync}
              onChange={async (e) => {
                if (!user) return;
                const val = e.target.checked;
                setContactSync(val);
                await supabase.from('contact_sync_preferences').upsert({ user_id: user.id, sync_enabled: val });
                await recordPermissionEvent(user.id, 'contacts', val ? 'granted' : 'revoked', 'contact_sync');
              }}
            />
          </label>
          <button
            type="button"
            onClick={async () => {
              if (!user) return;
              await supabase.from('contact_sync_preferences').delete().eq('user_id', user.id);
              setContactSync(false);
              alert('Synced contact data deleted.');
            }}
            className="text-[11px] text-rose-500 font-medium"
          >
            Delete Synced Contact Data
          </button>
        </div>

        <div className="bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-3xl p-4 space-y-2.5">
          <h3 className="font-semibold text-sm flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-accent-500" /> Active Sessions & Devices
          </h3>
          {sessions.length === 0 ? (
            <p className="text-xs text-zinc-500">Current session active.</p>
          ) : (
            sessions.map((s) => (
              <div key={s.id} className="flex justify-between text-xs py-1 border-b border-zinc-100 dark:border-zinc-800">
                <span>{s.device_label} ({s.is_active ? 'Active' : 'Signed out'})</span>
                <span className="text-zinc-500">{new Date(s.login_at).toLocaleDateString()}</span>
              </div>
            ))
          )}
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={async () => {
                if (!user) return;
                const blob = new Blob([JSON.stringify({ profile: user.profile, permissions: permMap, sessions }, null, 2)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `connectx_data_${user.username}.json`;
                a.click();
              }}
              className="py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-xs font-semibold flex items-center justify-center gap-1"
            >
              <Download className="w-3.5 h-3.5" /> Export Data
            </button>
            <button
              type="button"
              onClick={async () => {
                if (user) await supabase.from('user_sessions').update({ is_active: false }).eq('user_id', user.id);
                await supabase.auth.signOut({ scope: 'global' });
              }}
              className="py-2 rounded-xl bg-rose-500/10 text-rose-500 text-xs font-semibold flex items-center justify-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" /> Logout All
            </button>
          </div>
        </div>

        <form onSubmit={saveProfile} className="space-y-4 bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-3xl p-4">
          <h3 className="font-semibold text-sm">Profile & Preferences</h3>
          <div className="space-y-3">
            <div>
              <label className="text-xs text-zinc-500">Display Name</label>
              <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-sm outline-none" />
            </div>
            <div>
              <label className="text-xs text-zinc-500">Username</label>
              <input value={username} onChange={(e) => setUsername(e.target.value.replace(/[^a-zA-Z0-9_]/g, ''))} className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-sm outline-none" />
            </div>
            <div>
              <label className="text-xs text-zinc-500">Bio</label>
              <input value={bio} onChange={(e) => setBio(e.target.value)} className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-sm outline-none" />
            </div>
            <div>
              <label className="text-xs text-zinc-500">Status</label>
              <input value={statusText} onChange={(e) => setStatusText(e.target.value)} className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-sm outline-none" />
            </div>
          </div>

          <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
            <h4 className="font-semibold text-xs text-zinc-500 flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5" /> Privacy
            </h4>
            <div className="flex items-center justify-between text-sm">
              <span>Last Seen</span>
              <select value={privacyLastSeen} onChange={(e) => setPrivacyLastSeen(e.target.value as any)} className="px-2.5 py-1.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-xs outline-none">
                <option value="everyone">Everyone</option>
                <option value="contacts">Contacts</option>
                <option value="nobody">Nobody</option>
              </select>
            </div>
            <label className="flex items-center justify-between text-sm cursor-pointer">
              <span>Read Receipts</span>
              <input type="checkbox" checked={readReceipts} onChange={(e) => setReadReceipts(e.target.checked)} />
            </label>
          </div>

          <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
            <h4 className="font-semibold text-xs text-zinc-500 flex items-center gap-1.5">
              <Bell className="w-3.5 h-3.5" /> Notifications
            </h4>
            <label className="flex items-center justify-between text-sm cursor-pointer">
              <span>Push & In-App Alerts</span>
              <input type="checkbox" checked={notifEnabled} onChange={(e) => setNotifEnabled(e.target.checked)} />
            </label>
            <label className="flex items-center justify-between text-sm cursor-pointer">
              <span>Do Not Disturb (Mute All Popups)</span>
              <input
                type="checkbox"
                checked={dndEnabled}
                onChange={(e) => {
                  const next = e.target.checked;
                  setDndEnabled(next);
                  localStorage.setItem('connectx_dnd', String(next));
                }}
              />
            </label>
            <div className="flex items-center justify-between text-sm">
              <span>Notification Sound</span>
              <select value={notifSound} onChange={(e) => setNotifSound(e.target.value)} className="px-2.5 py-1.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-xs outline-none">
                <option value="default">ConnectX Chime</option>
                <option value="bell">Crystal Bell</option>
                <option value="pop">Subtle Pop</option>
                <option value="silent">Silent</option>
              </select>
            </div>
          </div>

          {savedMsg && <p className="text-xs text-emerald-500 font-medium">{savedMsg}</p>}
          <button type="submit" className="w-full py-3 rounded-2xl bg-brand-600 hover:bg-brand-500 text-white font-semibold text-sm">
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
                <button onClick={() => handleUnblock(bu.id)} className="text-xs text-brand-500 font-medium">
                  Unblock
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-3xl p-4 space-y-3">
          <h3 className="font-semibold text-sm">Chat Appearance & Style</h3>
          <div className="flex items-center justify-between text-xs">
            <span className="text-zinc-500">Chat Wallpaper</span>
            <select
              value={wallpaper}
              onChange={(e) => {
                const v = e.target.value as WallpaperKey;
                setWallpaper(v);
                setUiPref('cx_wallpaper', v);
              }}
              className="px-2.5 py-1.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 outline-none"
            >
              {Object.entries(WALLPAPERS).map(([k, w]) => (
                <option key={k} value={k}>{w.label}</option>
              ))}
            </select>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-zinc-500">Message Font Size</span>
            <select
              value={fontSize}
              onChange={(e) => {
                const v = e.target.value as FontSizeKey;
                setFontSize(v);
                setUiPref('cx_font_size', v);
              }}
              className="px-2.5 py-1.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 outline-none"
            >
              <option value="sm">Compact</option>
              <option value="base">Comfortable</option>
              <option value="lg">Large</option>
            </select>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-zinc-500">Bubble Style</span>
            <select
              value={bubbleStyle}
              onChange={(e) => {
                const v = e.target.value as BubbleStyleKey;
                setBubbleStyle(v);
                setUiPref('cx_bubble_style', v);
              }}
              className="px-2.5 py-1.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 outline-none"
            >
              <option value="modern">Modern Gradient</option>
              <option value="classic">Classic Rounded</option>
            </select>
          </div>
        </div>

        <div className="bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-3xl p-4 space-y-2.5">
          <h3 className="font-semibold text-sm">WebRTC TURN Relay (Optional Override)</h3>
          <p className="text-[11px] text-zinc-500">
            Configure TURN credentials here or in Supabase Edge Function Secrets for 4G/5G calls.
          </p>
          <input
            value={turnUrl}
            onChange={(e) => setTurnUrl(e.target.value)}
            placeholder="turn:global.relay.metered.ca:80"
            className="w-full px-3.5 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-xs outline-none"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              value={turnUser}
              onChange={(e) => setTurnUser(e.target.value)}
              placeholder="TURN Username"
              className="w-full px-3.5 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-xs outline-none"
            />
            <input
              type="password"
              value={turnPass}
              onChange={(e) => setTurnPass(e.target.value)}
              placeholder="TURN Credential"
              className="w-full px-3.5 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-xs outline-none"
            />
          </div>
          {turnSaved && <p className="text-xs text-emerald-500">{turnSaved}</p>}
          <button
            type="button"
            onClick={() => {
              localStorage.setItem('connectx_turn_url', turnUrl.trim());
              localStorage.setItem('connectx_turn_user', turnUser.trim());
              localStorage.setItem('connectx_turn_pass', turnPass.trim());
              setTurnSaved('TURN settings saved!');
              setTimeout(() => setTurnSaved(''), 2500);
            }}
            className="w-full py-2.5 rounded-xl bg-zinc-200 dark:bg-zinc-800 text-xs font-semibold"
          >
            Save TURN Settings
          </button>
        </div>

        <div className="space-y-2.5">
          <button
            onClick={() => setShowManual(true)}
            className="w-full py-3 rounded-2xl bg-emerald-500/10 text-emerald-500 text-sm font-semibold flex items-center justify-center gap-2"
          >
            <BookOpen className="w-4 h-4" /> Welcome &amp; User Manual (All Features)
          </button>
          <button
            onClick={() => setShowTerms(true)}
            className="w-full py-3 rounded-2xl bg-brand-600/10 text-brand-500 text-sm font-semibold"
          >
            Terms & Conditions & Permissions
          </button>
          <button onClick={logout} className="w-full py-3 rounded-2xl bg-zinc-200/70 dark:bg-zinc-900 text-sm font-semibold flex items-center justify-center gap-2">
            <LogOut className="w-4 h-4" /> Sign Out
          </button>
        </div>
      </div>
      {showManual && <UserManualModal onClose={() => setShowManual(false)} />}
      {showTerms && <TermsAndPermissionsModal onClose={() => setShowTerms(false)} />}
    </div>
  );
};
