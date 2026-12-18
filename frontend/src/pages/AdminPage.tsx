import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Activity, ArrowLeft, Flag, ShieldBan, Trash2, Users } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';

export const AdminPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [users, setUsers] = useState<any[]>([]);
  const [groups, setGroups] = useState<any[]>([]);
  const [reports, setReports] = useState<any[]>([]);
  const [tab, setTab] = useState<'users' | 'reports' | 'groups'>('users');

  const loadAll = async () => {
    const [{ data: u }, { data: g }, { data: r }] = await Promise.all([
      supabase.from('profiles').select('*').order('created_at', { ascending: false }).limit(100),
      supabase.from('conversations').select('*').eq('type', 'group').limit(100),
      supabase.from('reports').select('*').order('created_at', { ascending: false }).limit(100),
    ]);
    if (u) setUsers(u);
    if (g) setGroups(g);
    if (r) setReports(r);
  };

  useEffect(() => {
    if (user?.is_admin) loadAll();
  }, [user?.is_admin]);

  const toggleUserActive = async (targetId: string, currentActive: boolean) => {
    await supabase.from('profiles').update({ is_active: !currentActive }).eq('id', targetId);
    loadAll();
  };

  const resolveReport = async (reportId: number, status: 'resolved' | 'dismissed') => {
    await supabase.from('reports').update({ status }).eq('id', reportId);
    loadAll();
  };

  const deleteGroup = async (convId: number) => {
    await supabase.from('conversations').delete().eq('id', convId);
    loadAll();
  };

  if (!user?.is_admin) {
    return (
      <div className="p-6 text-center text-rose-500 font-medium">
        Administrator privileges required.
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-zinc-50 dark:bg-zinc-950 safe-top safe-bottom">
      <header className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center gap-3">
        <button onClick={() => navigate('/settings')} className="p-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-900">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h1 className="text-lg font-bold">ConnectX Admin Console</h1>
          <p className="text-xs text-zinc-500">Moderation, Analytics & System Health</p>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div className="p-3.5 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
            <p className="text-xs text-zinc-500">Total Users</p>
            <p className="text-xl font-bold mt-1">{users.length}</p>
          </div>
          <div className="p-3.5 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
            <p className="text-xs text-zinc-500">Online Now</p>
            <p className="text-xl font-bold text-emerald-500 mt-1">
              {users.filter((u) => u.is_online).length}
            </p>
          </div>
          <div className="p-3.5 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
            <p className="text-xs text-zinc-500 flex items-center gap-1">
              <Activity className="w-3.5 h-3.5 text-emerald-500" /> Cloud Health
            </p>
            <p className="text-sm font-bold text-emerald-500 mt-1.5 uppercase">ONLINE</p>
          </div>
        </div>

        <div className="flex gap-2">
          {(['users', 'reports', 'groups'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-4 py-2 rounded-xl text-xs font-semibold capitalize ${
                tab === t ? 'bg-brand-600 text-white' : 'bg-zinc-200/70 dark:bg-zinc-900 text-zinc-500'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        {tab === 'users' && (
          <div className="space-y-2">
            {users.map((u) => (
              <div key={u.id} className="flex items-center justify-between p-3 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                <div>
                  <p className="font-semibold text-sm">
                    {u.display_name} <span className="text-xs text-zinc-500">@{u.username}</span>
                  </p>
                  <p className="text-xs text-zinc-500">{u.email}</p>
                </div>
                {!u.is_admin && (
                  <button
                    onClick={() => toggleUserActive(u.id, u.is_active)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1 ${
                      u.is_active ? 'bg-rose-500/10 text-rose-500' : 'bg-emerald-500/10 text-emerald-500'
                    }`}
                  >
                    <ShieldBan className="w-3.5 h-3.5" />
                    {u.is_active ? 'Suspend' : 'Activate'}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {tab === 'reports' && (
          <div className="space-y-2">
            {reports.length === 0 && <p className="text-sm text-zinc-500">No reports submitted.</p>}
            {reports.map((r) => (
              <div key={r.id} className="p-3.5 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-amber-500 flex items-center gap-1">
                    <Flag className="w-3.5 h-3.5" /> {r.reason}
                  </span>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800">{r.status}</span>
                </div>
                <p className="text-xs text-zinc-500">{r.details}</p>
                {r.status === 'pending' && (
                  <div className="flex gap-2">
                    <button onClick={() => resolveReport(r.id, 'resolved')} className="px-3 py-1 rounded-xl bg-emerald-600 text-white text-xs">
                      Resolve
                    </button>
                    <button onClick={() => resolveReport(r.id, 'dismissed')} className="px-3 py-1 rounded-xl bg-zinc-200 dark:bg-zinc-800 text-xs">
                      Dismiss
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {tab === 'groups' && (
          <div className="space-y-2">
            {groups.map((g) => (
              <div key={g.id} className="flex items-center justify-between p-3 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                <p className="font-semibold text-sm flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-brand-500" /> {g.title}
                </p>
                <button onClick={() => deleteGroup(g.id)} className="p-2 rounded-xl bg-rose-500/10 text-rose-500">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
