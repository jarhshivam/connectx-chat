import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || 'https://dmkiyotmllrgunulcggw.supabase.co';
const SUPABASE_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_5wx2K3Iq4Q4CxSo-HKOhjw_G3adkLAp';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storage: window.localStorage,
  },
});

export function formatApiError(err: any, fallback = 'Something went wrong.'): string {
  const raw =
    typeof err === 'string'
      ? err
      : typeof err?.message === 'string'
      ? err.message
      : typeof err?.error_description === 'string'
      ? err.error_description
      : '';

  if (!raw) return fallback;
  const lower = raw.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'Incorrect email/username or password. Please check and try again.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Email not confirmed yet. Check your inbox/spam or tap Resend Confirmation.';
  }
  if (lower.includes('user already registered') || lower.includes('already been registered')) {
    return 'An account with this email already exists. Please Sign In instead.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Too many attempts. Please wait a minute and try again.';
  }
  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return 'Network error. Please check your internet connection and try again.';
  }
  return raw;
}
