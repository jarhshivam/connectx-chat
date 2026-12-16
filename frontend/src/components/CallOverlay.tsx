import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Phone, PhoneOff, Video, VideoOff, ShieldAlert } from 'lucide-react';
import { api } from '../lib/api';
import { useSocket } from '../context/SocketContext';
import { Avatar } from './Avatar';

export interface ActiveCallState {
  mode: 'outgoing' | 'incoming' | 'active';
  callId: number | null;
  peer: {
    id: number;
    username: string;
    display_name: string;
    avatar_url?: string | null;
  };
  callType: 'voice' | 'video';
  incomingSdp?: RTCSessionDescriptionInit;
}

interface CallOverlayProps {
  call: ActiveCallState;
  onClose: () => void;
}

export const CallOverlay: React.FC<CallOverlayProps> = ({ call, onClose }) => {
  const { sendEvent, subscribe } = useSocket();
  const [status, setStatus] = useState<'outgoing' | 'incoming' | 'active'>(call.mode);
  const [callId, setCallId] = useState<number | null>(call.callId);
  const [muted, setMuted] = useState(false);
  const [camOff, setCamOff] = useState(call.callType === 'voice');
  const [elapsed, setElapsed] = useState(0);
  const [turnNotice, setTurnNotice] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);

  const cleanupMedia = () => {
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    pcRef.current?.close();
    localStreamRef.current = null;
    pcRef.current = null;
  };

  const createPeerConnection = async () => {
    let iceServers: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }];
    try {
      const res = await api.get('/api/calls/ice-config');
      iceServers = res.data.iceServers;
      if (!res.data.hasTurnServer && res.data.turnNotice) {
        setTurnNotice(res.data.turnNotice);
      }
    } catch {
      // fallback to default STUN
    }

    const pc = new RTCPeerConnection({ iceServers });
    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        sendEvent({
          event: 'call:ice',
          target_user_id: call.peer.id,
          candidate: ev.candidate,
        });
      }
    };
    pc.ontrack = (ev) => {
      const [stream] = ev.streams;
      if (remoteVideoRef.current && call.callType === 'video') {
        remoteVideoRef.current.srcObject = stream;
      }
      if (remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = stream;
      }
    };

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: call.callType === 'video',
    });
    localStreamRef.current = stream;
    if (localVideoRef.current && call.callType === 'video') {
      localVideoRef.current.srcObject = stream;
    }
    stream.getTracks().forEach((track) => pc.addTrack(track, stream));
    pcRef.current = pc;
    return pc;
  };

  // Start outgoing call
  useEffect(() => {
    if (call.mode !== 'outgoing') return;
    let cancelled = false;
    (async () => {
      try {
        const pc = await createPeerConnection();
        if (cancelled) return;
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        sendEvent({
          event: 'call:offer',
          callee_id: call.peer.id,
          call_type: call.callType,
          sdp: offer,
        });
      } catch (err: any) {
        cleanupMedia();
        setMediaError(err?.message || 'Camera or microphone permission is required for calls.');
      }
    })();
    return () => {
      cancelled = true;
      cleanupMedia();
    };
  }, []);

  // Listen for signaling events
  useEffect(() => {
    return subscribe(async (msg) => {
      if (msg.event === 'call:created' && msg.callee_id === call.peer.id) {
        setCallId(msg.call_id);
      } else if (msg.event === 'call:answer' && pcRef.current && msg.sdp) {
        await pcRef.current.setRemoteDescription(new RTCSessionDescription(msg.sdp));
        setStatus('active');
      } else if (msg.event === 'call:ice' && pcRef.current && msg.candidate) {
        try {
          await pcRef.current.addIceCandidate(new RTCIceCandidate(msg.candidate));
        } catch {
          // ignore late ICE
        }
      } else if (msg.event === 'call:reject' || msg.event === 'call:end') {
        cleanupMedia();
        onClose();
      }
    });
  }, [subscribe, call.peer.id, onClose]);

  useEffect(() => {
    if (status !== 'active') return;
    const id = window.setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(id);
  }, [status]);

  const handleAccept = async () => {
    try {
      const pc = await createPeerConnection();
      if (call.incomingSdp) {
        await pc.setRemoteDescription(new RTCSessionDescription(call.incomingSdp));
      }
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      sendEvent({
        event: 'call:answer',
        target_user_id: call.peer.id,
        call_id: callId,
        sdp: answer,
      });
      setStatus('active');
    } catch {
      handleReject();
    }
  };

  const handleReject = () => {
    sendEvent({ event: 'call:reject', target_user_id: call.peer.id, call_id: callId });
    cleanupMedia();
    onClose();
  };

  const handleEnd = () => {
    sendEvent({ event: 'call:end', target_user_id: call.peer.id, call_id: callId });
    cleanupMedia();
    onClose();
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => (t.enabled = !next));
  };

  const toggleCam = () => {
    const next = !camOff;
    setCamOff(next);
    localStreamRef.current?.getVideoTracks().forEach((t) => (t.enabled = !next));
  };

  const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  return (
    <div className="fixed inset-0 z-50 bg-zinc-950/95 backdrop-blur-xl flex flex-col items-center justify-between p-6 text-white safe-top safe-bottom">
      <audio ref={remoteAudioRef} autoPlay playsInline />
      {call.callType === 'video' && (
        <video
          ref={remoteVideoRef}
          autoPlay
          playsInline
          className="absolute inset-0 w-full h-full object-cover opacity-80"
        />
      )}
      {call.callType === 'video' && (
        <video
          ref={localVideoRef}
          autoPlay
          muted
          playsInline
          className="absolute top-14 right-4 w-28 h-40 rounded-2xl object-cover border border-white/20 shadow-xl z-10 bg-zinc-900"
        />
      )}

      <div className="relative z-10 text-center mt-10">
        <Avatar name={call.peer.display_name} src={call.peer.avatar_url} size="xl" />
        <h2 className="mt-4 text-2xl font-bold">{call.peer.display_name}</h2>
        <p className="text-sm text-zinc-300 mt-1">
          {status === 'incoming'
            ? `Incoming ${call.callType} call...`
            : status === 'outgoing'
            ? 'Calling...'
            : fmt(elapsed)}
        </p>
        {turnNotice && (
          <div className="mt-3 mx-auto max-w-xs px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-200 text-xs flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{turnNotice}</span>
          </div>
        )}
        {mediaError && (
          <div className="mt-3 mx-auto max-w-xs px-3 py-2 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-200 text-xs">
            {mediaError}
          </div>
        )}
      </div>

      <div className="relative z-10 flex items-center gap-5 mb-8">
        {status === 'incoming' ? (
          <>
            <button
              onClick={handleReject}
              className="w-16 h-16 rounded-full bg-rose-600 hover:bg-rose-500 flex items-center justify-center shadow-lg transition"
            >
              <PhoneOff className="w-7 h-7" />
            </button>
            <button
              onClick={handleAccept}
              className="w-16 h-16 rounded-full bg-emerald-600 hover:bg-emerald-500 flex items-center justify-center shadow-lg transition animate-pulse"
            >
              <Phone className="w-7 h-7" />
            </button>
          </>
        ) : (
          <>
            <button
              onClick={toggleMute}
              className={`w-14 h-14 rounded-full flex items-center justify-center transition ${
                muted ? 'bg-white text-zinc-900' : 'bg-white/15 hover:bg-white/25'
              }`}
            >
              {muted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
            </button>
            {call.callType === 'video' && (
              <button
                onClick={toggleCam}
                className={`w-14 h-14 rounded-full flex items-center justify-center transition ${
                  camOff ? 'bg-white text-zinc-900' : 'bg-white/15 hover:bg-white/25'
                }`}
              >
                {camOff ? <VideoOff className="w-6 h-6" /> : <Video className="w-6 h-6" />}
              </button>
            )}
            <button
              onClick={handleEnd}
              className="w-16 h-16 rounded-full bg-rose-600 hover:bg-rose-500 flex items-center justify-center shadow-lg transition"
            >
              <PhoneOff className="w-7 h-7" />
            </button>
          </>
        )}
      </div>
    </div>
  );
};
