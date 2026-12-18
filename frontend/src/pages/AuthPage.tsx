import React, { useState } from 'react';
import { BookOpen, Eye, EyeOff, Lock, Mail, User as UserIcon, Sparkles } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { UserManualModal } from '../components/UserManualModal';
import { useAuth } from '../context/AuthContext';
import { formatApiError, supabase } from '../lib/supabase';

type Mode = 'login' | 'register' | 'forgot';

export const AuthPage: React.FC = () => {
  const { login, register, emailConfirmedNotice, clearEmailConfirmedNotice } = useAuth();
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState(() => localStorage.getItem('connectx_last_email') || '');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [needsConfirmEmail, setNeedsConfirmEmail] = useState(false);
  const [showManual, setShowManual] = useState(() => !localStorage.getItem('connectx_welcome_seen'));

  const closeManual = () => {
    localStorage.setItem('connectx_welcome_seen', 'true');
    setShowManual(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setNeedsConfirmEmail(false);
    setLoading(true);
    try {
      const cleanId = email.trim();
      if (mode === 'login') {
        localStorage.setItem('connectx_last_email', cleanId);
        await login(cleanId, password);
      } else if (mode === 'register') {
        const res = await register({
          email: cleanId,
          username: username.trim(),
          password,
          display_name: displayName.trim() || username.trim(),
        });
        localStorage.setItem('connectx_last_email', cleanId);
        if (res.needsEmailConfirm) {
          setInfo('Account created! Please check your email to confirm, then sign in.');
          setMode('login');
        }
      } else if (mode === 'forgot') {
        if (!cleanId.includes('@')) {
          throw new Error('Please enter your registered email address to reset password.');
        }
        const { error: resetErr } = await supabase.auth.resetPasswordForEmail(cleanId.toLowerCase());
        if (resetErr) throw resetErr;
        setInfo('Password reset link sent to your email.');
      }
    } catch (err: any) {
      const msg = formatApiError(err, 'Authentication failed.');
      setError(msg);
      if (msg.toLowerCase().includes('not confirmed')) {
        setNeedsConfirmEmail(true);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResendConfirm = async () => {
    if (!email.includes('@')) {
      setError('Enter your email address above to resend confirmation.');
      return;
    }
    setLoading(true);
    try {
      const { error: resendErr } = await supabase.auth.resend({
        type: 'signup',
        email: email.trim().toLowerCase(),
      });
      if (resendErr) throw resendErr;
      setError('');
      setNeedsConfirmEmail(false);
      setInfo('Confirmation link re-sent! Check your inbox or spam folder.');
    } catch (err: any) {
      setError(formatApiError(err, 'Could not resend confirmation email.'));
    } finally {
      setLoading(false);
    }
  };

  const handleMagicLinkLogin = async () => {
    const cleanId = email.trim().toLowerCase();
    if (!cleanId.includes('@')) {
      setError('Enter your Gmail / email address above to receive a One-Tap Login Link.');
      return;
    }
    setError('');
    setInfo('');
    setLoading(true);
    try {
      const { error: otpErr } = await supabase.auth.signInWithOtp({
        email: cleanId,
      });
      if (otpErr) throw otpErr;
      setInfo('One-Tap Login Link sent to your email! Open Gmail/email and tap the link to sign in.');
    } catch (err: any) {
      setError(formatApiError(err, 'Could not send login link.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-full flex flex-col justify-center px-5 py-8 bg-[#f4f7f9] dark:bg-obsidian-950 bg-[radial-gradient(ellipse_at_top,_rgba(16,185,129,0.18),transparent_60%)] text-zinc-900 dark:text-zinc-100 safe-top safe-bottom">
      <div className="mx-auto w-full max-w-md">
        <div className="flex flex-col items-center text-center mb-7">
          <BrandLogo size={68} className="shadow-glow rounded-2xl" />
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight bg-gradient-to-r from-brand-500 to-accent-400 bg-clip-text text-transparent">
            ConnectX
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
            Connect Instantly. Chat Freely.
          </p>
          <button
            type="button"
            onClick={() => setShowManual(true)}
            className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-brand-500/10 border border-brand-500/25 text-brand-600 dark:text-brand-400 text-xs font-semibold hover:bg-brand-500/15 transition"
          >
            <BookOpen className="w-3.5 h-3.5" /> Welcome &amp; User Manual (All Features)
          </button>
        </div>

        <div className="bg-white/90 dark:bg-obsidian-900/90 backdrop-blur-2xl border border-zinc-200/80 dark:border-white/10 rounded-[28px] p-6 shadow-2xl">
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

          {emailConfirmedNotice && (
            <div className="mb-4 px-3.5 py-2.5 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-600 dark:text-emerald-400 text-xs font-semibold flex items-center justify-between gap-2">
              <span>{emailConfirmedNotice}</span>
              <button
                type="button"
                onClick={clearEmailConfirmedNotice}
                className="text-[11px] underline shrink-0"
              >
                OK
              </button>
            </div>
          )}
          {error && (
            <div className="mb-4 px-3.5 py-2.5 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-rose-500 text-xs font-medium space-y-2">
              <p>{error}</p>
              {needsConfirmEmail && (
                <button
                  type="button"
                  onClick={handleResendConfirm}
                  className="px-3 py-1 rounded-xl bg-rose-500 text-white text-[11px] font-semibold"
                >
                  Resend Confirmation Email
                </button>
              )}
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
                      onChange={(e) => setUsername(e.target.value.replace(/[^a-zA-Z0-9_]/g, ''))}
                      placeholder="alex_morgan"
                      className="w-full pl-10 pr-4 py-3 rounded-2xl bg-zinc-100 dark:bg-zinc-800/70 border border-transparent focus:border-brand-500 outline-none text-sm"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-zinc-500 mb-1">
                {mode === 'login' ? 'Email or Username' : 'Email'}
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-zinc-400 absolute left-3.5 top-3.5" />
                <input
                  type={mode === 'login' ? 'text' : 'email'}
                  required
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  autoComplete={mode === 'login' ? 'username' : 'email'}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={mode === 'login' ? 'you@example.com or @username' : 'you@example.com'}
                  className="w-full pl-10 pr-4 py-3 rounded-2xl bg-zinc-100 dark:bg-zinc-800/70 border border-transparent focus:border-brand-500 outline-none text-sm"
                />
              </div>
            </div>

            {mode !== 'forgot' && (
              <div>
                <label className="block text-xs font-medium text-zinc-500 mb-1">Password</label>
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
                : 'Send Reset Email'}
            </button>
          </form>

          <div className="mt-4 flex items-center justify-between text-xs text-zinc-500">
            {mode === 'login' ? (
              <div className="flex items-center gap-3">
                <button type="button" onClick={() => setMode('forgot')} className="hover:text-brand-500">
                  Forgot password?
                </button>
                <button
                  type="button"
                  onClick={handleMagicLinkLogin}
                  className="text-brand-500 font-semibold hover:underline"
                >
                  Email Login Link
                </button>
              </div>
            ) : (
              <button type="button" onClick={() => setMode('login')} className="hover:text-brand-500">
                Back to Sign In
              </button>
            )}
            <span className="text-[11px] text-emerald-500 font-medium">Cloud Connected</span>
          </div>
        </div>
      </div>
      {showManual && (
        <UserManualModal
          onClose={closeManual}
          onSelectAuthMode={(m) => {
            setMode(m);
            setError('');
          }}
        />
      )}
    </div>
  );
};
