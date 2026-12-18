import React, { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  Eye,
  FileWarning,
  Flag,
  Image as ImageIcon,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  MessageSquareWarning,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { adminApi } from './lib/adminApi';

type SectionId =
  | 'overview'
  | 'users'
  | 'profiles'
  | 'media'
  | 'groups'
  | 'moderation'
  | 'reports'
  | 'permissions'
  | 'security'
  | 'sessions'
  | 'notifications'
  | 'analytics'
  | 'settings';

export default function App() {
  const [admin, setAdmin] = useState<any>(null);
  const [email, setEmail] = useState('admin@connectx.chat');
  const [password, setPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [authError, setAuthError] = useState('');
  const [section, setSection] = useState<SectionId>('overview');

  const [overview, setOverview] = useState<any>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [userQ, setUserQ] = useState('');
  const [userFilter, setUserFilter] = useState('all');
  const [groups, setGroups] = useState<any[]>([]);
  const [media, setMedia] = useState<any[]>([]);
  const [viewedMedia, setViewedMedia] = useState<any>(null);
  const [reports, setReports] = useState<any>({ moderation_reports: [], reports: [] });
  const [permLogs, setPermLogs] = useState<any[]>([]);
  const [sessions, setSessions] = useState<any>({ devices: [], sessions: [] });
  const [auditLogs, setAuditLogs] = useState<any>({ admin_logs: [], media_logs: [] });
  const [adminsList, setAdminsList] = useState<any[]>([]);
  const [sysSettings, setSysSettings] = useState<any[]>([]);

  // Broadcast & New Admin forms
  const [notifTitle, setNotifTitle] = useState('');
  const [notifBody, setNotifBody] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminPass, setNewAdminPass] = useState('');
  const [newAdminRole, setNewAdminRole] = useState<'moderator' | 'super_admin'>('moderator');
  const [statusBanner, setStatusBanner] = useState('');

  useEffect(() => {
    const tok = localStorage.getItem('connectx_admin_token');
    if (!tok) return;
    adminApi
      .get('/api/admin/me')
      .then((res) => setAdmin(res.data.admin))
      .catch(() => localStorage.removeItem('connectx_admin_token'));
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    try {
      const res = await adminApi.post('/api/admin/login', {
        email,
        password,
        mfa_code: mfaCode || undefined,
      });
      localStorage.setItem('connectx_admin_token', res.data.access_token);
      setAdmin(res.data.admin);
    } catch (err: any) {
      setAuthError(err?.response?.data?.error || 'Login failed');
    }
  };

  const logout = () => {
    localStorage.removeItem('connectx_admin_token');
    setAdmin(null);
  };

  const loadSection = async (sec: SectionId) => {
    try {
      if (sec === 'overview' || sec === 'analytics') {
        const res = await adminApi.get('/api/admin/overview');
        setOverview(res.data);
      }
      if (sec === 'users' || sec === 'profiles') {
        const res = await adminApi.get('/api/admin/users', { params: { q: userQ, status: userFilter } });
        setUsers(res.data.users);
      }
      if (sec === 'groups') {
        const res = await adminApi.get('/api/admin/groups');
        setGroups(res.data.groups);
      }
      if (sec === 'media') {
        const res = await adminApi.get('/api/admin/media');
        setMedia(res.data.media);
      }
      if (sec === 'reports' || sec === 'moderation') {
        const res = await adminApi.get('/api/admin/reports');
        setReports(res.data);
      }
      if (sec === 'permissions') {
        const res = await adminApi.get('/api/admin/permissions-audit');
        setPermLogs(res.data.logs);
      }
      if (sec === 'sessions') {
        const res = await adminApi.get('/api/admin/sessions');
        setSessions(res.data);
      }
      if (sec === 'security' && admin?.role === 'super_admin') {
        const res = await adminApi.get('/api/admin/audit-logs');
        setAuditLogs(res.data);
      }
      if (sec === 'settings' && admin?.role === 'super_admin') {
        const [sRes, aRes] = await Promise.all([
          adminApi.get('/api/admin/settings'),
          adminApi.get('/api/admin/admins'),
        ]);
        setSysSettings(sRes.data.settings);
        setAdminsList(aRes.data.admins);
      }
    } catch (err: any) {
      setStatusBanner(err?.response?.data?.error || 'Action restricted.');
    }
  };

  useEffect(() => {
    if (admin) loadSection(section);
  }, [admin, section, userQ, userFilter]);

  if (!admin) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-950 p-4">
        <form onSubmit={handleLogin} className="w-full max-w-md bg-zinc-900 border border-zinc-800 rounded-3xl p-7 space-y-4 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-brand-600 flex items-center justify-center">
              <ShieldCheck className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold">ConnectX Super Admin</h1>
              <p className="text-xs text-zinc-400">Separate RBAC Enterprise Console</p>
            </div>
          </div>

          {authError && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs">
              {authError}
            </div>
          )}

          <div>
            <label className="text-xs text-zinc-400">Admin Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-zinc-800 text-sm outline-none"
            />
          </div>
          <div>
            <label className="text-xs text-zinc-400">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-zinc-800 text-sm outline-none"
            />
          </div>
          <div>
            <label className="text-xs text-zinc-400">MFA Code (if enabled)</label>
            <input
              type="text"
              value={mfaCode}
              onChange={(e) => setMfaCode(e.target.value)}
              placeholder="Optional 6-digit code"
              className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-zinc-800 text-sm outline-none"
            />
          </div>
          <button type="submit" className="w-full py-3 rounded-xl bg-brand-600 hover:bg-brand-500 font-semibold text-sm">
            Sign In to Admin Console
          </button>
        </form>
      </div>
    );
  }

  const isSuper = admin.role === 'super_admin';

  const navItems: { id: SectionId; label: string; icon: any; superOnly?: boolean }[] = [
    { id: 'overview', label: 'Dashboard Overview', icon: LayoutDashboard },
    { id: 'users', label: 'User Management', icon: Users },
    { id: 'profiles', label: 'User Profiles', icon: UserCheck },
    { id: 'media', label: 'Media Management', icon: ImageIcon },
    { id: 'groups', label: 'Group Management', icon: Users },
    { id: 'moderation', label: 'Message Moderation', icon: MessageSquareWarning },
    { id: 'reports', label: 'Reports & Complaints', icon: Flag },
    { id: 'permissions', label: 'Permission Audit', icon: KeyRound },
    { id: 'security', label: 'Security Logs', icon: ShieldAlert, superOnly: true },
    { id: 'sessions', label: 'Device Sessions', icon: Smartphone },
    { id: 'notifications', label: 'Notifications', icon: Bell, superOnly: true },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'settings', label: 'System Settings', icon: Settings, superOnly: true },
  ];

  const handleToggleUser = async (u: any) => {
    const actionLabel = u.is_active ? 'Suspend/Ban' : 'Restore';
    const reason = window.prompt(`Enter recorded reason to ${actionLabel} @${u.username}:`);
    if (!reason) return;
    if (!window.confirm(`Confirm ${actionLabel} account @${u.username}?`)) return;
    await adminApi.post(`/api/admin/users/${u.id}/status`, { is_active: !u.is_active, reason });
    loadSection('users');
  };

  const handleViewMedia = async (item: any) => {
    const reason = window.prompt(`Mandatory Audit Reason to inspect "${item.file_name}":`);
    if (!reason) return;
    try {
      const res = await adminApi.post(`/api/admin/media/${item.id}/access`, { reason });
      setViewedMedia(res.data.media);
    } catch (err: any) {
      alert(err?.response?.data?.error || 'Access denied');
    }
  };

  return (
    <div className="min-h-screen flex bg-zinc-950 text-zinc-100">
      {/* Sidebar */}
      <aside className="w-64 border-r border-zinc-800 bg-zinc-900/60 p-4 flex flex-col justify-between shrink-0">
        <div className="space-y-4">
          <div className="flex items-center gap-2.5 px-2">
            <ShieldCheck className="w-6 h-6 text-brand-500" />
            <div>
              <h2 className="font-bold text-sm">ConnectX Admin</h2>
              <span className="text-[10px] uppercase px-2 py-0.5 rounded-full bg-brand-600/20 text-brand-400 font-semibold">
                {admin.role}
              </span>
            </div>
          </div>

          <nav className="space-y-1">
            {navItems
              .filter((n) => !n.superOnly || isSuper)
              .map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  onClick={() => {
                    setStatusBanner('');
                    setSection(id);
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition ${
                    section === id ? 'bg-brand-600 text-white' : 'text-zinc-400 hover:bg-zinc-800/70 hover:text-zinc-100'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{label}</span>
                </button>
              ))}
          </nav>
        </div>

        <button onClick={logout} className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs text-rose-400 hover:bg-rose-500/10">
          <LogOut className="w-4 h-4" /> Sign Out ({admin.email})
        </button>
      </aside>

      {/* Main */}
      <main className="flex-1 p-6 overflow-y-auto space-y-5">
        {statusBanner && (
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs">
            {statusBanner}
          </div>
        )}

        {(section === 'overview' || section === 'analytics') && overview && (
          <div className="space-y-4">
            <h1 className="text-xl font-bold capitalize">{section}</h1>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: 'Total Users', val: overview.total_users },
                { label: 'Online Now', val: overview.online_users },
                { label: 'Groups', val: overview.total_groups },
                { label: 'Pending Reports', val: overview.pending_reports },
                { label: 'Media Uploads', val: overview.total_media },
                { label: 'Active Sessions', val: overview.active_sessions },
                { label: 'Permission Events', val: overview.permission_events },
              ].map((card) => (
                <div key={card.label} className="p-4 rounded-2xl bg-zinc-900 border border-zinc-800">
                  <p className="text-xs text-zinc-400">{card.label}</p>
                  <p className="text-2xl font-bold mt-1">{card.val}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {(section === 'users' || section === 'profiles') && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="text-xl font-bold">{section === 'users' ? 'User Management' : 'User Profiles'}</h1>
              <div className="flex gap-2">
                <input
                  value={userQ}
                  onChange={(e) => setUserQ(e.target.value)}
                  placeholder="Search name, @username, email..."
                  className="px-3.5 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs outline-none"
                />
                <select
                  value={userFilter}
                  onChange={(e) => setUserFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs outline-none"
                >
                  <option value="all">All</option>
                  <option value="active">Active</option>
                  <option value="suspended">Suspended</option>
                </select>
              </div>
            </div>

            <div className="space-y-2">
              {users.map((u) => (
                <div key={u.id} className="flex items-center justify-between p-3.5 rounded-2xl bg-zinc-900 border border-zinc-800">
                  <div>
                    <p className="font-semibold text-sm">
                      {u.display_name} <span className="text-xs text-brand-400">@{u.username}</span>
                    </p>
                    <p className="text-xs text-zinc-400">
                      {u.email} • Joined {new Date(u.created_at).toLocaleDateString()} • {u.is_active ? 'Active' : 'Suspended'}
                    </p>
                    {section === 'profiles' && <p className="text-xs text-zinc-500 mt-0.5">{u.bio}</p>}
                  </div>
                  <button
                    onClick={() => handleToggleUser(u)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${
                      u.is_active ? 'bg-rose-500/15 text-rose-400' : 'bg-emerald-500/15 text-emerald-400'
                    }`}
                  >
                    {u.is_active ? 'Suspend / Ban' : 'Restore'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {section === 'media' && (
          <div className="space-y-4">
            <h1 className="text-xl font-bold">Media Management (Audit-Gated)</h1>
            <p className="text-xs text-zinc-400">
              Private phone galleries are never accessible. Inspecting server-uploaded media requires an audit reason logged to <code>media_access_logs</code>.
            </p>
            <div className="space-y-2">
              {media.map((m) => (
                <div key={m.id} className="flex items-center justify-between p-3.5 rounded-2xl bg-zinc-900 border border-zinc-800 text-xs">
                  <div>
                    <p className="font-semibold text-sm">{m.file_name}</p>
                    <p className="text-zinc-400">
                      {m.file_type} • {(m.file_size / 1024).toFixed(1)} KB • Status: {m.moderation_status} • {new Date(m.created_at).toLocaleString()}
                    </p>
                  </div>
                  <button onClick={() => handleViewMedia(m)} className="px-3 py-1.5 rounded-xl bg-brand-600/20 text-brand-400 font-semibold flex items-center gap-1">
                    <Eye className="w-3.5 h-3.5" /> Inspect (Logged)
                  </button>
                </div>
              ))}
            </div>
            {viewedMedia && (
              <div className="p-4 rounded-2xl bg-zinc-900 border border-brand-500/40 space-y-2">
                <div className="flex justify-between text-xs font-semibold">
                  <span>Audited Media Preview: {viewedMedia.file_name}</span>
                  <button onClick={() => setViewedMedia(null)} className="text-zinc-400">Close</button>
                </div>
                {viewedMedia.file_type === 'image' ? (
                  <img src={viewedMedia.file_url} alt={viewedMedia.file_name} className="max-h-64 rounded-xl" />
                ) : (
                  <a href={viewedMedia.file_url} target="_blank" rel="noreferrer" className="text-brand-400 underline text-xs">
                    Open File
                  </a>
                )}
              </div>
            )}
          </div>
        )}

        {section === 'groups' && (
          <div className="space-y-3">
            <h1 className="text-xl font-bold">Group Management</h1>
            {groups.map((g) => (
              <div key={g.id} className="flex items-center justify-between p-3.5 rounded-2xl bg-zinc-900 border border-zinc-800">
                <div>
                  <p className="font-semibold text-sm">{g.title}</p>
                  <p className="text-xs text-zinc-400">{g.description || 'No description'}</p>
                </div>
                {isSuper && (
                  <button
                    onClick={async () => {
                      if (!window.confirm(`Delete group ${g.title}?`)) return;
                      await adminApi.delete(`/api/admin/groups/${g.id}`);
                      loadSection('groups');
                    }}
                    className="p-2 rounded-xl bg-rose-500/15 text-rose-400"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {(section === 'reports' || section === 'moderation') && (
          <div className="space-y-3">
            <h1 className="text-xl font-bold">{section === 'reports' ? 'Reports & Complaints' : 'Message Moderation'}</h1>
            <p className="text-xs text-zinc-400">Only user-submitted reports and evidence are visible; private conversations remain protected.</p>
            {[...reports.moderation_reports, ...reports.reports].map((r: any) => (
              <div key={`${r.id}-${r.reason}`} className="p-4 rounded-2xl bg-zinc-900 border border-zinc-800 space-y-2">
                <div className="flex justify-between text-xs">
                  <span className="font-bold text-amber-400 flex items-center gap-1"><FileWarning className="w-4 h-4" /> {r.reason}</span>
                  <span className="px-2 py-0.5 rounded-full bg-zinc-800">{r.status}</span>
                </div>
                <p className="text-xs text-zinc-400">{r.evidence_text || r.details}</p>
                {r.status === 'pending' && (
                  <div className="flex gap-2">
                    {(['warn', 'suspend', 'dismiss'] as const).map((dec) => (
                      <button
                        key={dec}
                        onClick={async () => {
                          await adminApi.post(`/api/admin/reports/${r.id}/action`, {
                            decision: dec,
                            table: r.evidence_text !== undefined ? 'moderation_reports' : 'reports',
                          });
                          loadSection('reports');
                        }}
                        className="px-3 py-1 rounded-xl bg-zinc-800 hover:bg-brand-600 text-xs capitalize"
                      >
                        {dec}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {section === 'permissions' && (
          <div className="space-y-3">
            <h1 className="text-xl font-bold">Permission Audit (Metadata Only)</h1>
            {permLogs.map((l) => (
              <div key={l.id} className="p-3 rounded-2xl bg-zinc-900 border border-zinc-800 text-xs flex justify-between">
                <span>User {l.user_id.slice(0, 8)} • <strong>{l.permission_name}</strong> → {l.action} ({l.feature})</span>
                <span className="text-zinc-500">{new Date(l.created_at).toLocaleString()}</span>
              </div>
            ))}
          </div>
        )}

        {section === 'sessions' && (
          <div className="space-y-3">
            <h1 className="text-xl font-bold">Device Sessions</h1>
            {sessions.sessions.map((s: any) => (
              <div key={s.id} className="p-3 rounded-2xl bg-zinc-900 border border-zinc-800 text-xs flex justify-between">
                <span>User {s.user_id.slice(0, 8)} • {s.device_label} • {s.is_active ? 'Active' : 'Revoked'}</span>
                <span className="text-zinc-500">{new Date(s.login_at).toLocaleString()}</span>
              </div>
            ))}
          </div>
        )}

        {section === 'security' && isSuper && (
          <div className="space-y-3">
            <h1 className="text-xl font-bold">Immutable Admin Security & Media Audit Logs</h1>
            {auditLogs.admin_logs.map((l: any) => (
              <div key={l.id} className="p-3 rounded-2xl bg-zinc-900 border border-zinc-800 text-xs flex justify-between">
                <span><strong>{l.admin_email}</strong> • {l.action} on {l.target_resource} ({l.reason}) [{l.outcome}]</span>
                <span className="text-zinc-500">{new Date(l.created_at).toLocaleString()}</span>
              </div>
            ))}
          </div>
        )}

        {section === 'notifications' && isSuper && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await adminApi.post('/api/admin/notifications/broadcast', { title: notifTitle, body: notifBody });
              setNotifTitle('');
              setNotifBody('');
              setStatusBanner('System notification broadcasted to all active users.');
            }}
            className="max-w-md space-y-3 bg-zinc-900 border border-zinc-800 rounded-2xl p-5"
          >
            <h1 className="text-lg font-bold">Broadcast System Notification</h1>
            <input required value={notifTitle} onChange={(e) => setNotifTitle(e.target.value)} placeholder="Title" className="w-full px-3 py-2 rounded-xl bg-zinc-800 text-xs outline-none" />
            <textarea required value={notifBody} onChange={(e) => setNotifBody(e.target.value)} placeholder="Message..." className="w-full px-3 py-2 rounded-xl bg-zinc-800 text-xs outline-none" />
            <button type="submit" className="px-4 py-2 rounded-xl bg-brand-600 text-xs font-semibold">Send Broadcast</button>
          </form>
        )}

        {section === 'settings' && isSuper && (
          <div className="space-y-6">
            <div className="space-y-2">
              <h1 className="text-xl font-bold">System Settings (Super Admin Only)</h1>
              {sysSettings.map((s) => (
                <div key={s.key} className="flex items-center justify-between p-3 rounded-2xl bg-zinc-900 border border-zinc-800 text-xs">
                  <span className="font-mono">{s.key} = {s.value}</span>
                  <button
                    onClick={async () => {
                      const val = window.prompt(`New value for ${s.key}:`, s.value);
                      if (val !== null) {
                        await adminApi.put('/api/admin/settings', { key: s.key, value: val });
                        loadSection('settings');
                      }
                    }}
                    className="px-3 py-1 rounded-xl bg-zinc-800 hover:bg-brand-600"
                  >
                    Edit
                  </button>
                </div>
              ))}
            </div>

            <div className="space-y-3 max-w-md bg-zinc-900 border border-zinc-800 rounded-2xl p-4">
              <h2 className="font-bold text-sm flex items-center gap-2"><Lock className="w-4 h-4 text-brand-400" /> Admin Accounts & Roles</h2>
              {adminsList.map((a) => (
                <div key={a.id} className="text-xs flex justify-between py-1 border-b border-zinc-800">
                  <span>{a.display_name} ({a.email})</span>
                  <span className="text-brand-400">{a.admin_roles?.name}</span>
                </div>
              ))}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await adminApi.post('/api/admin/admins', {
                    email: newAdminEmail,
                    display_name: newAdminName,
                    password: newAdminPass,
                    role_name: newAdminRole,
                  });
                  setNewAdminEmail('');
                  setNewAdminName('');
                  setNewAdminPass('');
                  loadSection('settings');
                }}
                className="space-y-2 pt-2"
              >
                <input required value={newAdminName} onChange={(e) => setNewAdminName(e.target.value)} placeholder="Name" className="w-full px-3 py-2 rounded-xl bg-zinc-800 text-xs outline-none" />
                <input required type="email" value={newAdminEmail} onChange={(e) => setNewAdminEmail(e.target.value)} placeholder="Email" className="w-full px-3 py-2 rounded-xl bg-zinc-800 text-xs outline-none" />
                <input required type="password" value={newAdminPass} onChange={(e) => setNewAdminPass(e.target.value)} placeholder="Password" className="w-full px-3 py-2 rounded-xl bg-zinc-800 text-xs outline-none" />
                <select value={newAdminRole} onChange={(e) => setNewAdminRole(e.target.value as any)} className="w-full px-3 py-2 rounded-xl bg-zinc-800 text-xs outline-none">
                  <option value="moderator">Moderator</option>
                  <option value="super_admin">Super Admin</option>
                </select>
                <button type="submit" className="w-full py-2 rounded-xl bg-brand-600 text-xs font-semibold">Create Admin / Moderator</button>
              </form>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
