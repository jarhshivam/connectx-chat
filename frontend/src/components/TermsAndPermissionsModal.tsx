import React, { useState } from 'react';
import { Camera, CheckCircle2, FileText, MapPin, Mic, ShieldCheck, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { profileToUser } from '../lib/chatService';
import { UserProfile } from '../types';

interface TermsAndPermissionsModalProps {
  onClose?: () => void;
  requireAccept?: boolean;
}

export const TermsAndPermissionsModal: React.FC<TermsAndPermissionsModalProps> = ({
  onClose,
  requireAccept = false,
}) => {
  const { user, setUser } = useAuth();
  const [locGranted, setLocGranted] = useState(Boolean(user?.profile.location_consent));
  const [mediaGranted, setMediaGranted] = useState(Boolean(user?.profile.media_consent));
  const [agreed, setAgreed] = useState(Boolean(user?.profile.terms_accepted));
  const [saving, setSaving] = useState(false);

  const requestLocation = () => {
    if (!navigator.geolocation) {
      setLocGranted(true);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      () => setLocGranted(true),
      () => setLocGranted(false)
    );
  };

  const requestCameraMic = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
      stream.getTracks().forEach((t) => t.stop());
      setMediaGranted(true);
    } catch {
      try {
        const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true });
        audioOnly.getTracks().forEach((t) => t.stop());
        setMediaGranted(true);
      } catch {
        setMediaGranted(false);
      }
    }
  };

  const handleSave = async () => {
    if (!user || (requireAccept && !agreed)) return;
    setSaving(true);
    try {
      const { data } = await supabase
        .from('profiles')
        .update({
          terms_accepted: agreed,
          terms_accepted_at: agreed ? new Date().toISOString() : null,
          location_consent: locGranted,
          media_consent: mediaGranted,
        })
        .eq('id', user.id)
        .select('*')
        .single();
      if (data) setUser(profileToUser(data as UserProfile));
      onClose?.();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-5 w-full max-w-md max-h-[88vh] flex flex-col space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-base flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-brand-500" /> Terms & App Permissions
          </h3>
          {!requireAccept && onClose && (
            <button onClick={onClose} className="p-1 text-zinc-400">
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <div className="overflow-y-auto space-y-3 pr-1 text-xs text-zinc-600 dark:text-zinc-300">
          <div className="p-3.5 rounded-2xl bg-zinc-100 dark:bg-zinc-800/80 space-y-1.5 leading-relaxed">
            <p className="font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-brand-500" /> ConnectX Terms & Privacy
            </p>
            <p>1. Your messages, media, and calls are transmitted over encrypted TLS/DTLS channels.</p>
            <p>2. <strong>Location Access</strong> is used only when you explicitly share your location in a chat.</p>
            <p>3. <strong>Camera & Microphone</strong> are used only during voice/video calls and voice notes.</p>
            <p>4. <strong>Media & Storage</strong> access is used only to upload/download files you choose.</p>
            <p>5. Abuse, spam, or harassment may result in account suspension by moderators.</p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between p-3 rounded-2xl bg-zinc-100 dark:bg-zinc-800/60">
              <div className="flex items-center gap-2.5">
                <MapPin className="w-4 h-4 text-rose-500" />
                <div>
                  <p className="font-semibold text-zinc-900 dark:text-white">Location Access</p>
                  <p className="text-[11px] text-zinc-500">For sharing live map pins in chat</p>
                </div>
              </div>
              <button
                type="button"
                onClick={requestLocation}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold ${
                  locGranted ? 'bg-emerald-500/15 text-emerald-500' : 'bg-brand-600 text-white'
                }`}
              >
                {locGranted ? 'Allowed ✓' : 'Allow'}
              </button>
            </div>

            <div className="flex items-center justify-between p-3 rounded-2xl bg-zinc-100 dark:bg-zinc-800/60">
              <div className="flex items-center gap-2.5">
                <div className="flex -space-x-1">
                  <Camera className="w-4 h-4 text-brand-500" />
                  <Mic className="w-4 h-4 text-accent-500" />
                </div>
                <div>
                  <p className="font-semibold text-zinc-900 dark:text-white">Camera & Microphone</p>
                  <p className="text-[11px] text-zinc-500">For voice/video calls & voice notes</p>
                </div>
              </div>
              <button
                type="button"
                onClick={requestCameraMic}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold ${
                  mediaGranted ? 'bg-emerald-500/15 text-emerald-500' : 'bg-brand-600 text-white'
                }`}
              >
                {mediaGranted ? 'Allowed ✓' : 'Allow'}
              </button>
            </div>
          </div>

          <label className="flex items-start gap-2.5 p-2 cursor-pointer">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              className="mt-0.5 rounded text-brand-600"
            />
            <span>
              I agree to the <strong>ConnectX Terms & Conditions</strong> and consent to the selected permissions.
            </span>
          </label>
        </div>

        <button
          type="button"
          disabled={saving || (requireAccept && !agreed)}
          onClick={handleSave}
          className="w-full py-3 rounded-2xl bg-gradient-to-r from-brand-600 to-accent-500 text-white font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-50"
        >
          <CheckCircle2 className="w-4 h-4" />
          {saving ? 'Saving...' : 'Continue'}
        </button>
      </div>
    </div>
  );
};
