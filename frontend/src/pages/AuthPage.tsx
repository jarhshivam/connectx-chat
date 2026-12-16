import React, { useState } from 'react';
import { Eye, EyeOff, Lock, Mail, Server, User as UserIcon, Sparkles, Wifi } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { useAuth } from '../context/AuthContext';
import { api, formatApiError, getApiBaseUrl, setApiBaseUrl, testServerConnection } from '../lib/api';

type Mode = 'login' | 'register' | 'forgot' | 'reset';

export const AuthPage: React.FC = () => {
  const { login, register } = useAuth();
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [showServerModal, setShowServerModal] = useState(false);
  const [serverUrl, setServerUrl] = useState(getApiBaseUrl());
  const [connStatus, setConnStatus] = useState<{ ok: boolean; message: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else if (mode === 'register') {
        await register({ email, username, password, display_name: displayName || username });
      } else if (mode === 'forgot') {
        const res = await api.post('/api/auth/forgot-password', { email });
        setInfo(res.data.message);
        if (res.data.dev_reset_token) {
          setResetToken(res.data.dev_reset_token);
          setMode('reset');
        }
      } else if (mode === 'reset') {
        await api.post('/api/auth/reset-password', { token: resetToken, new_password: password });
        setInfo('Password updated! You can now sign in.');
        setMode('login');
      }
    } catch (err: any) {
      setError(formatApiError(err, 'Something went wrong. Check your connection.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-full flex flex-col justify-center px-5 py-8 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 safe-top safe-bottom">
      <div className="mx-auto w-full max-w-md">
        <div className="flex flex-col items-center text-center mb-7">
          <BrandLogo size={64} className="shadow-xl shadow-brand-500/20 rounded-2xl" />
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight bg-gradient-to-r from-brand-500 to-accent-400 bg-clip-text text-transparent">
            ConnectX
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
            Connect Instantly. Chat Freely.
          </p>
        </div>

        <div className="bg-white dark:bg-zinc-900/90 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 shadow-xl">
          <div className="flex gap-2 p-1 rounded-2xl bg-zinc-100 dark:bg-zinc-800/80 mb-5">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`flex-1 py-2 text-sm font-semibold rounded-xl transition ${
                mode === 'login'
                  ? 'bg-white dark:bg-zinc-900 text-brand-600 dark:text-brand-400 shadow-sm'
                  : 'text-zinc-500'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`flex-1 py-2 text-sm font-semibold rounded-xl transition ${
                mode === 'register'
                  ? 'bg-white dark:bg-zinc-900 text-brand-600 dark:text-brand-400 shadow-sm'
                  : 'text-zinc-500'
              }`}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div className="mb-4 px-3.5 py-2.5 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-rose-500 text-xs font-medium">
              {error}
            </div>
          )}
          {info && (
            <div className="mb-4 px-3.5 py-2.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-500 text-xs font-medium">
              {info}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'register' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-zinc-500 mb-1">Display Name</label>
                  <div className="relative">
                    <Sparkles className="w-4 h-4 text-zinc-400 absolute left-3.5 top-3.5" />
                    <input
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Alex Morgan"
                      className="w-full pl-10 pr-4 py-3 rounded-2xl bg-zinc-100 dark:bg-zinc-800/70 border border-transparent focus:border-brand-500 outline-none text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-500 mb-1">Username</label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-zinc-400 absolute left-3.5 top-3.5" />
                    <input
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="alex_morgan"
                      className="w-full pl-10 pr-4 py-3 rounded-2xl bg-zinc-100 dark:bg-zinc-800/70 border border-transparent focus:border-brand-500 outline-none text-sm"
                    />
                  </div>
                </div>
              </>
            )}

            {mode !== 'reset' && (
              <div>
                <label className="block text-xs font-medium text-zinc-500 mb-1">Email</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-zinc-400 absolute left-3.5 top-3.5" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full pl-10 pr-4 py-3 rounded-2xl bg-zinc-100 dark:bg-zinc-800/70 border border-transparent focus:border-brand-500 outline-none text-sm"
                  />
                </div>
              </div>
            )}

            {mode === 'reset' && (
              <div>
                <label className="block text-xs font-medium text-zinc-500 mb-1">Reset Token</label>
                <input
                  type="text"
                  required
                  value={resetToken}
                  onChange={(e) => setResetToken(e.target.value)}
                  placeholder="Paste reset token"
                  className="w-full px-4 py-3 rounded-2xl bg-zinc-100 dark:bg-zinc-800/70 border border-transparent focus:border-brand-500 outline-none text-sm"
                />
              </div>
            )}

            {mode !== 'forgot' && (
              <div>
                <label className="block text-xs font-medium text-zinc-500 mb-1">
                  {mode === 'reset' ? 'New Password' : 'Password'}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-zinc-400 absolute left-3.5 top-3.5" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-10 pr-10 py-3 rounded-2xl bg-zinc-100 dark:bg-zinc-800/70 border border-transparent focus:border-brand-500 outline-none text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass(!showPass)}
                    className="absolute right-3.5 top-3.5 text-zinc-400"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-brand-600 to-accent-500 hover:opacity-95 text-white font-semibold text-sm shadow-lg shadow-brand-500/25 transition disabled:opacity-50"
            >
              {loading
                ? 'Please wait...'
                : mode === 'login'
                ? 'Sign In'
                : mode === 'register'
                ? 'Create ConnectX Account'
                : mode === 'forgot'
                ? 'Send Reset Code'
                : 'Reset Password'}
            </button>
          </form>

          <div className="mt-4 flex items-center justify-between text-xs text-zinc-500">
            {mode === 'login' ? (
              <button type="button" onClick={() => setMode('forgot')} className="hover:text-brand-500">
                Forgot password?
              </button>
            ) : (
              <button type="button" onClick={() => setMode('login')} className="hover:text-brand-500">
                Back to Sign In
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowServerModal(true)}
              className="inline-flex items-center gap-1 hover:text-brand-500"
            >
              <Server className="w-3.5 h-3.5" />
              Server
            </button>
          </div>
        </div>
      </div>

      {showServerModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-5">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-5 w-full max-w-sm">
            <h3 className="font-bold text-base">Backend Server URL</h3>
            <p className="text-xs text-zinc-500 mt-1">
              Point the app to your HTTPS FastAPI server (e.g. https://your-app.up.railway.app).
            </p>
            <input
              type="url"
              value={serverUrl}
              onChange={(e) => {
                setServerUrl(e.target.value);
                setConnStatus(null);
              }}
              placeholder="http://10.138.65.150:8000"
              className="mt-3 w-full px-3.5 py-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-sm outline-none"
            />
            {connStatus && (
              <p className={`mt-2 text-xs font-medium ${connStatus.ok ? 'text-emerald-500' : 'text-rose-500'}`}>
                {connStatus.message}
              </p>
            )}
            <div className="mt-4 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={async () => {
                  setConnStatus({ ok: true, message: 'Testing...' });
                  setConnStatus(await testServerConnection(serverUrl));
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-xs font-medium"
              >
                <Wifi className="w-3.5 h-3.5" /> Test
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowServerModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-medium text-zinc-500"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setApiBaseUrl(serverUrl);
                    setShowServerModal(false);
                  }}
                  className="px-4 py-2 rounded-xl bg-brand-600 text-white text-xs font-semibold"
                >
                  Save
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
