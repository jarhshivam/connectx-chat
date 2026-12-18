import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Phone,
  PhoneOff,
  PictureInPicture2,
  ShieldCheck,
  Signal,
  SwitchCamera,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  Wand2,
} from 'lucide-react';
import {
  createVideoEffectProcessor,
  VIDEO_EFFECTS,
  VideoEffectId,
  VideoProcessorHandle,
} from '../lib/videoEffects';
import { supabase } from '../lib/supabase';
import {
  applySenderBitrateLimits,
  createOptimizedPeerConnection,
  getOptimizedMediaStream,
  measureNetworkQuality,
  NetworkQuality,
  optimizeSdpForVoice,
} from '../lib/webrtc';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { nativeNotifications } from '../lib/nativeNotifications';
import { Avatar } from './Avatar';

export interface ActiveCallState {
  mode: 'outgoing' | 'incoming' | 'active';
  callId: number | null;
  peer: {
    id: string;
    username: string;
    display_name: string;
    avatar_url?: string | null;
  };
  callType: 'voice' | 'video';
  incomingSdp?: RTCSessionDescriptionInit;
}

type ConnectionUiState =
  | 'Calling...'
  | 'Ringing...'
  | 'Ringing • Incoming call...'
  | 'Connecting...'
  | 'Establishing secure connection...'
  | 'Connected'
  | 'Reconnecting...'
  | 'Connection failed';

interface CallOverlayProps {
  call: ActiveCallState;
  minimized?: boolean;
  onMinimizeChange?: (minimized: boolean) => void;
  onClose: () => void;
}

export const CallOverlay: React.FC<CallOverlayProps> = ({
  call,
  minimized: controlledMinimized,
  onMinimizeChange,
  onClose,
}) => {
  const { user } = useAuth();
  const { connected: signalingConnected, sendEvent, subscribe } = useSocket();

  const [internalMinimized, setInternalMinimized] = useState(false);
  const isMinimized = controlledMinimized ?? internalMinimized;
  const setMinimized = (val: boolean) => {
    setInternalMinimized(val);
    onMinimizeChange?.(val);
  };

  const [status, setStatus] = useState<'outgoing' | 'incoming' | 'active'>(call.mode);
  const [connLabel, setConnLabel] = useState<ConnectionUiState>(
    call.mode === 'incoming' ? 'Ringing • Incoming call...' : 'Calling...'
  );
  const [callId, setCallId] = useState<number | null>(call.callId);
  const [muted, setMuted] = useState(false);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [camOff, setCamOff] = useState(call.callType === 'voice');
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [fullscreen, setFullscreen] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [turnVerified, setTurnVerified] = useState(false);
  const [netQuality, setNetQuality] = useState<NetworkQuality>('good');
  const [callError, setCallError] = useState<string | null>(null);
  const [activeEffect, setActiveEffect] = useState<VideoEffectId>('none');
  const [showEffectsBar, setShowEffectsBar] = useState(false);
  const [hasRemoteVideo, setHasRemoteVideo] = useState(false);
  const [swapMainView, setSwapMainView] = useState(false);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<VideoProcessorHandle | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const pendingCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const hasTurnRef = useRef(false);

  const cleanupMedia = useCallback(() => {
    nativeNotifications.dismissIncomingCall();
    processorRef.current?.stop();
    processorRef.current = null;
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    pcRef.current?.close();
    localStreamRef.current = null;
    remoteStreamRef.current = null;
    pcRef.current = null;
    pendingCandidatesRef.current = [];
  }, []);

  const flushPendingCandidates = useCallback(async () => {
    const pc = pcRef.current;
    if (!pc || !pc.remoteDescription) return;
    while (pendingCandidatesRef.current.length > 0) {
      const cand = pendingCandidatesRef.current.shift();
      if (cand) {
        await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
      }
    }
  }, []);

  const attachRemoteStreams = useCallback(() => {
    const stream = remoteStreamRef.current;
    if (!stream) return;
    // Video element is muted to prevent double-audio/echo on Android WebView;
    // remoteAudioRef handles all audio output cleanly.
    if (remoteVideoRef.current && call.callType === 'video') {
      remoteVideoRef.current.srcObject = stream;
      remoteVideoRef.current.muted = true;
      remoteVideoRef.current.play().catch(() => {});
      setHasRemoteVideo(stream.getVideoTracks().length > 0);
    }
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = stream;
      remoteAudioRef.current.muted = !speakerOn;
      remoteAudioRef.current.play().catch(() => {});
    }
  }, [call.callType, speakerOn]);

  const fetchIceConfig = useCallback(async () => {
    const fallback: { iceServers: RTCIceServer[]; iceTransportPolicy: RTCIceTransportPolicy } = {
      iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }],
      iceTransportPolicy: 'all',
    };
    try {
      const customTurnUrl = localStorage.getItem('connectx_turn_url')?.trim();
      const customTurnUser = localStorage.getItem('connectx_turn_user')?.trim();
      const customTurnPass = localStorage.getItem('connectx_turn_pass')?.trim();

      if (customTurnUrl && customTurnUser && customTurnPass) {
        hasTurnRef.current = true;
        return {
          iceServers: [
            ...fallback.iceServers,
            { urls: customTurnUrl.split(',').map((s) => s.trim()), username: customTurnUser, credential: customTurnPass },
          ],
          iceTransportPolicy: 'all' as RTCIceTransportPolicy,
        };
      }

      const { data, error } = await supabase.functions.invoke('get-ice-config');
      if (error || !data?.iceServers) {
        hasTurnRef.current = false;
        return fallback;
      }
      hasTurnRef.current = Boolean(data.hasTurnServer);
      return {
        iceServers: data.iceServers as RTCIceServer[],
        iceTransportPolicy: (data.iceTransportPolicy || 'all') as RTCIceTransportPolicy,
      };
    } catch {
      hasTurnRef.current = false;
      return fallback;
    }
  }, []);

  const createPeerConnection = useCallback(async () => {
    const iceCfg = await fetchIceConfig();
    const pc = createOptimizedPeerConnection(iceCfg.iceServers, iceCfg.iceTransportPolicy);

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        if (ev.candidate.type === 'relay' && hasTurnRef.current) {
          setTurnVerified(true);
        }
        sendEvent({
          event: 'call:ice',
          target_user_id: call.peer.id,
          candidate: ev.candidate,
        });
      }
    };

    pc.onicecandidateerror = (ev: any) => {
      if (hasTurnRef.current && String(ev?.url || '').startsWith('turn')) {
        setTurnVerified(false);
        setCallError('TURN server unreachable. Check TURN_SERVER_URL and credentials.');
      }
    };

    pc.oniceconnectionstatechange = () => {
      const st = pc.iceConnectionState;
      if (st === 'checking') {
        setConnLabel('Establishing secure connection...');
      } else if (st === 'connected' || st === 'completed') {
        setConnLabel('Connected');
        setStatus('active');
        setCallError(null);
      } else if (st === 'disconnected') {
        setConnLabel('Reconnecting...');
        try {
          pc.restartIce();
        } catch {
          // ignore
        }
      } else if (st === 'failed') {
        setConnLabel('Connection failed');
        setCallError(
          hasTurnRef.current
            ? 'Connection failed even with TURN. Check network stability.'
            : 'Direct P2P failed (strict NAT/4G/5G). Try Wi-Fi or add TURN in Settings.'
        );
      }
    };

    pc.ontrack = (ev) => {
      let stream = ev.streams?.[0];
      if (!stream) {
        if (!remoteStreamRef.current) {
          remoteStreamRef.current = new MediaStream();
        }
        if (!remoteStreamRef.current.getTracks().some((t) => t.id === ev.track.id)) {
          remoteStreamRef.current.addTrack(ev.track);
        }
        stream = remoteStreamRef.current;
      } else {
        remoteStreamRef.current = stream;
      }
      if (ev.track.kind === 'video') {
        setHasRemoteVideo(true);
      }
      attachRemoteStreams();
    };

    let stream: MediaStream;
    try {
      stream = await getOptimizedMediaStream(call.callType === 'video', 'user');
    } catch (mediaErr: any) {
      if (mediaErr?.name === 'NotAllowedError' || mediaErr?.name === 'PermissionDeniedError') {
        throw new Error('Microphone/camera permission denied. Allow permissions in Android Settings.');
      }
      if (mediaErr?.name === 'NotFoundError') {
        throw new Error('No microphone or camera device found.');
      }
      throw new Error(mediaErr?.message || 'Unable to access microphone/camera.');
    }

    localStreamRef.current = stream;
    if (localVideoRef.current && call.callType === 'video') {
      localVideoRef.current.srcObject = stream;
      localVideoRef.current.play().catch(() => {});
    }
    stream.getTracks().forEach((track) => pc.addTrack(track, stream));
    await applySenderBitrateLimits(pc);
    pcRef.current = pc;
    return pc;
  }, [attachRemoteStreams, call.callType, call.peer.id, fetchIceConfig, sendEvent]);

  // Outgoing call setup
  useEffect(() => {
    if (call.mode !== 'outgoing' || !user) return;
    if (!signalingConnected) {
      setCallError('Signaling server disconnected. Reconnecting...');
    }
    let cancelled = false;
    (async () => {
      try {
        const pc = await createPeerConnection();
        if (cancelled) return;
        const rawOffer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: call.callType === 'video',
        });
        const offer: RTCSessionDescriptionInit = {
          type: rawOffer.type,
          sdp: optimizeSdpForVoice(rawOffer.sdp),
        };
        await pc.setLocalDescription(offer);

        const { data: row } = await supabase
          .from('calls')
          .insert({
            caller_id: user.id,
            callee_id: call.peer.id,
            call_type: call.callType,
            status: 'ringing',
            offer_sdp: offer,
          })
          .select('id')
          .single();
        const cid = row?.id ?? null;
        setCallId(cid);

        sendEvent({
          event: 'call:incoming',
          target_user_id: call.peer.id,
          call_id: cid,
          call_type: call.callType,
          caller: {
            id: user.id,
            username: user.username,
            display_name: user.profile.display_name,
            avatar_url: user.profile.avatar_url,
          },
          sdp: offer,
        });
      } catch (err: any) {
        cleanupMedia();
        setConnLabel('Connection failed');
        setCallError(err?.message || 'Could not start call.');
      }
    })();
    return () => {
      cancelled = true;
      cleanupMedia();
    };
  }, []);

  // Signaling listener
  useEffect(() => {
    return subscribe(async (msg) => {
      if (msg.event === 'call:ringing' && status === 'outgoing') {
        setConnLabel('Ringing...');
      } else if (msg.event === 'call:answer' && pcRef.current && msg.sdp && pcRef.current.signalingState !== 'stable') {
        setConnLabel('Connecting...');
        await pcRef.current.setRemoteDescription(new RTCSessionDescription(msg.sdp));
        await flushPendingCandidates();
        setStatus('active');
      } else if (msg.event === 'call:ice' && msg.candidate) {
        if (pcRef.current && pcRef.current.remoteDescription) {
          await pcRef.current.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
        } else {
          pendingCandidatesRef.current.push(msg.candidate);
        }
      } else if (msg.event === 'call:reject' || msg.event === 'call:end') {
        cleanupMedia();
        onClose();
      }
    });
  }, [cleanupMedia, flushPendingCandidates, onClose, subscribe]);

  // 35s timeout if call stays ringing
  useEffect(() => {
    if (status === 'active') return;
    const timer = window.setTimeout(() => {
      setConnLabel('Connection failed');
      setCallError('No answer or connection timed out.');
    }, 35000);
    return () => clearTimeout(timer);
  }, [status]);

  // Call duration + network quality monitor
  useEffect(() => {
    if (status !== 'active') return;
    const id = window.setInterval(async () => {
      setElapsed((e) => e + 1);
      if (pcRef.current) {
        setNetQuality(await measureNetworkQuality(pcRef.current));
      }
    }, 1000);
    return () => clearInterval(id);
  }, [status]);

  const handleAccept = async () => {
    try {
      nativeNotifications.dismissIncomingCall();
      setConnLabel('Connecting...');
      const pc = await createPeerConnection();
      if (call.incomingSdp) {
        await pc.setRemoteDescription(new RTCSessionDescription(call.incomingSdp));
        await flushPendingCandidates();
      }
      const rawAnswer = await pc.createAnswer();
      const answer: RTCSessionDescriptionInit = {
        type: rawAnswer.type,
        sdp: optimizeSdpForVoice(rawAnswer.sdp),
      };
      await pc.setLocalDescription(answer);
      if (callId) {
        await supabase.from('calls').update({ status: 'active', answer_sdp: answer }).eq('id', callId);
      }
      sendEvent({
        event: 'call:answer',
        target_user_id: call.peer.id,
        call_id: callId,
        sdp: answer,
      });
      setStatus('active');
    } catch (err: any) {
      setConnLabel('Connection failed');
      setCallError(err?.message || 'Failed to accept call.');
    }
  };

  const handleReject = async () => {
    if (callId) {
      await supabase.from('calls').update({ status: 'rejected', ended_at: new Date().toISOString() }).eq('id', callId);
    }
    sendEvent({ event: 'call:reject', target_user_id: call.peer.id, call_id: callId });
    cleanupMedia();
    onClose();
  };

  const handleEnd = async () => {
    if (callId) {
      await supabase
        .from('calls')
        .update({
          status: status === 'active' ? 'ended' : 'missed',
          ended_at: new Date().toISOString(),
          duration_seconds: elapsed,
        })
        .eq('id', callId);
    }
    sendEvent({ event: 'call:end', target_user_id: call.peer.id, call_id: callId });
    cleanupMedia();
    onClose();
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => (t.enabled = !next));
  };

  const toggleSpeaker = () => {
    const next = !speakerOn;
    setSpeakerOn(next);
    if (remoteAudioRef.current) remoteAudioRef.current.muted = !next;
  };

  const applyVideoEffect = useCallback(async (fx: VideoEffectId) => {
    setActiveEffect(fx);
    const raw = localStreamRef.current;
    if (!raw || call.callType !== 'video') return;
    const sender = pcRef.current?.getSenders().find((s) => s.track?.kind === 'video');

    if (fx === 'none') {
      processorRef.current?.stop();
      processorRef.current = null;
      const rawTrack = raw.getVideoTracks()[0];
      if (sender && rawTrack) await sender.replaceTrack(rawTrack).catch(() => {});
      if (localVideoRef.current) localVideoRef.current.srcObject = raw;
      return;
    }

    if (!processorRef.current) {
      processorRef.current = createVideoEffectProcessor(raw, fx);
    } else {
      processorRef.current.setEffect(fx);
    }
    const processedTrack = processorRef.current.stream.getVideoTracks()[0];
    if (sender && processedTrack) {
      await sender.replaceTrack(processedTrack).catch(() => {});
    }
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = processorRef.current.stream;
    }
  }, [call.callType]);

  const toggleCam = () => {
    const next = !camOff;
    setCamOff(next);
    localStreamRef.current?.getVideoTracks().forEach((t) => (t.enabled = !next));
    processorRef.current?.stream.getVideoTracks().forEach((t) => (t.enabled = !next));
  };

  const switchCamera = async () => {
    if (call.callType !== 'video' || !pcRef.current) return;
    const nextMode = facingMode === 'user' ? 'environment' : 'user';
    try {
      processorRef.current?.stop();
      processorRef.current = null;
      // Stop existing hardware video track first so Android cameras don't conflict
      localStreamRef.current?.getVideoTracks().forEach((t) => t.stop());

      let newStream: MediaStream;
      try {
        newStream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { exact: nextMode }, width: { ideal: 640 }, height: { ideal: 480 } },
        });
      } catch {
        newStream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: nextMode, width: { ideal: 640 }, height: { ideal: 480 } },
        });
      }

      const newTrack = newStream.getVideoTracks()[0];
      const audioTracks = localStreamRef.current?.getAudioTracks() || [];
      const combined = new MediaStream([...audioTracks, newTrack]);
      localStreamRef.current = combined;
      setFacingMode(nextMode);
      setCamOff(false);

      if (activeEffect !== 'none') {
        const proc = createVideoEffectProcessor(combined, activeEffect);
        processorRef.current = proc;
        const procTrack = proc.stream.getVideoTracks()[0];
        const sender = pcRef.current.getSenders().find((s) => s.track?.kind === 'video');
        if (sender && procTrack) await sender.replaceTrack(procTrack);
        if (localVideoRef.current) localVideoRef.current.srcObject = proc.stream;
      } else {
        const sender = pcRef.current.getSenders().find((s) => s.track?.kind === 'video');
        if (sender && newTrack) await sender.replaceTrack(newTrack);
        if (localVideoRef.current) localVideoRef.current.srcObject = combined;
      }
    } catch {
      setCallError('Unable to switch camera on this device.');
    }
  };

  // Keep screen awake during active/incoming call
  useEffect(() => {
    let sentinel: any = null;
    const navAny = navigator as any;
    if (navAny?.wakeLock?.request) {
      navAny.wakeLock.request('screen').then((s: any) => {
        sentinel = s;
      }).catch(() => {});
    }
    return () => {
      sentinel?.release?.().catch(() => {});
    };
  }, []);

  // Incoming call: blinking alert + vibration + synthesized ringtone loop
  useEffect(() => {
    if (status !== 'incoming') return;
    let ctx: AudioContext | null = null;
    const playRingBurst = () => {
      try {
        navigator.vibrate?.([450, 220, 450]);
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioCtx) return;
        if (!ctx) ctx = new AudioCtx();
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        const now = ctx.currentTime;
        [0, 0.28].forEach((offset) => {
          if (!ctx) return;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(offset === 0 ? 660 : 880, now + offset);
          gain.gain.setValueAtTime(0.001, now + offset);
          gain.gain.exponentialRampToValueAtTime(0.16, now + offset + 0.03);
          gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.24);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + offset);
          osc.stop(now + offset + 0.25);
        });
      } catch {
        // ignore audio/vibrate blocks
      }
    };
    playRingBurst();
    const timer = window.setInterval(playRingBurst, 2200);
    return () => {
      window.clearInterval(timer);
      navigator.vibrate?.(0);
      ctx?.close?.().catch(() => {});
    };
  }, [status]);

  // Outgoing call: gentle ringback tone while Ringing...
  useEffect(() => {
    if (status !== 'outgoing' || connLabel !== 'Ringing...') return;
    let ctx: AudioContext | null = null;
    const playRingback = () => {
      try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioCtx) return;
        if (!ctx) ctx = new AudioCtx();
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        const now = ctx.currentTime;
        [440, 480].forEach((freq) => {
          if (!ctx) return;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now);
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.exponentialRampToValueAtTime(0.06, now + 0.05);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.92);
        });
      } catch {
        // ignore
      }
    };
    playRingback();
    const timer = window.setInterval(playRingback, 3000);
    return () => {
      window.clearInterval(timer);
      ctx?.close?.().catch(() => {});
    };
  }, [status, connLabel]);

  const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  return (
    <div
      className={
        isMinimized
          ? call.callType === 'video'
            ? 'fixed bottom-24 right-3 z-50 w-36 h-52 rounded-2xl overflow-hidden bg-gradient-to-br from-slate-900 via-emerald-950 to-slate-900 border-2 border-brand-500/70 shadow-2xl text-white flex flex-col justify-between'
            : 'fixed bottom-24 right-3 z-50 w-64 rounded-2xl bg-slate-900/95 backdrop-blur-xl border border-brand-500/50 shadow-2xl p-3 text-white flex items-center justify-between gap-2'
          : `fixed inset-0 z-50 bg-gradient-to-br from-slate-900 via-emerald-950 to-slate-900 flex flex-col items-center justify-between p-5 text-white safe-top safe-bottom ${
              status === 'incoming' ? 'ring-4 ring-inset ring-emerald-500/70 animate-pulse' : ''
            }`
      }
    >
      <audio ref={remoteAudioRef} autoPlay playsInline />

      {call.callType === 'video' && (
        <video
          ref={remoteVideoRef}
          autoPlay
          muted
          playsInline
          onClick={() => isMinimized && setMinimized(false)}
          className={`${
            swapMainView
              ? 'absolute top-16 right-4 w-28 h-40 rounded-2xl object-cover border border-white/25 shadow-2xl z-20 cursor-pointer'
              : 'absolute inset-0 w-full h-full object-cover'
          } ${hasRemoteVideo ? 'opacity-100' : 'opacity-0 pointer-events-none'} ${isMinimized ? 'cursor-pointer' : ''}`}
        />
      )}

      {call.callType === 'video' && (
        <video
          ref={localVideoRef}
          autoPlay
          muted
          playsInline
          onClick={() => !isMinimized && setSwapMainView((s) => !s)}
          className={
            isMinimized
              ? 'hidden'
              : swapMainView
              ? 'absolute inset-0 w-full h-full object-cover z-10 cursor-pointer'
              : `absolute ${
                  fullscreen ? 'top-4 right-4 w-24 h-36' : 'top-16 right-4 w-28 h-40 landscape:w-40 landscape:h-28'
                } rounded-2xl object-cover border border-white/25 shadow-2xl z-20 bg-slate-900/80 transition-all cursor-pointer`
          }
        />
      )}

      {isMinimized ? (
        call.callType === 'video' ? (
          <>
            <div
              onClick={() => setMinimized(false)}
              className="relative z-10 px-2 py-1.5 bg-gradient-to-b from-black/75 to-transparent flex items-center justify-between cursor-pointer"
            >
              <span className="text-[10px] font-semibold truncate">{call.peer.display_name}</span>
              <span className="text-[10px] text-emerald-400 font-mono">
                {status === 'active' ? fmt(elapsed) : 'Call'}
              </span>
            </div>
            <div className="relative z-10 p-1.5 bg-gradient-to-t from-black/85 to-transparent flex items-center justify-around">
              <button
                type="button"
                onClick={toggleMute}
                className={`p-1.5 rounded-full ${muted ? 'bg-white text-zinc-900' : 'bg-white/20'}`}
                title={muted ? 'Unmute' : 'Mute'}
              >
                {muted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => setMinimized(false)}
                className="p-1.5 rounded-full bg-white/20"
                title="Expand call"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleEnd}
                className="p-1.5 rounded-full bg-rose-600"
                title="End call"
              >
                <PhoneOff className="w-3.5 h-3.5" />
              </button>
            </div>
          </>
        ) : (
          <>
            <div onClick={() => setMinimized(false)} className="flex items-center gap-2 min-w-0 cursor-pointer">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-bold truncate">{call.peer.display_name}</p>
                <p className="text-[10px] text-emerald-400 font-mono">
                  {status === 'active' ? fmt(elapsed) : connLabel}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={toggleMute}
                className={`p-1.5 rounded-full ${muted ? 'bg-white text-zinc-900' : 'bg-white/15'}`}
              >
                {muted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => setMinimized(false)}
                className="p-1.5 rounded-full bg-white/15"
                title="Expand call"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleEnd}
                className="p-1.5 rounded-full bg-rose-600"
                title="End call"
              >
                <PhoneOff className="w-3.5 h-3.5" />
              </button>
            </div>
          </>
        )
      ) : (
        <>
          <div className={`relative z-20 w-full flex items-start justify-between ${fullscreen ? 'opacity-70' : ''}`}>
            <div className="flex items-center gap-3 bg-black/40 backdrop-blur-md px-3.5 py-2 rounded-2xl border border-white/10">
              <Avatar name={call.peer.display_name} src={call.peer.avatar_url} size="sm" />
              <div>
                <h2 className="text-sm font-bold leading-tight">{call.peer.display_name}</h2>
                <p className="text-[11px] text-zinc-300">
                  {status === 'active' ? `${connLabel} • ${fmt(elapsed)}` : connLabel}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {status !== 'incoming' && (
                <button
                  type="button"
                  onClick={() => setMinimized(true)}
                  className="p-2 rounded-xl bg-black/40 backdrop-blur-md border border-white/10 hover:bg-white/15"
                  title="Minimize to chat while calling"
                >
                  <PictureInPicture2 className="w-4 h-4" />
                </button>
              )}
              {status === 'active' && (
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] border ${
                    netQuality === 'good'
                      ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                      : netQuality === 'fair'
                      ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                      : 'bg-rose-500/20 border-rose-500/40 text-rose-300'
                  }`}
                >
                  <Signal className="w-3 h-3" />
                  {netQuality === 'good' ? 'HD' : netQuality === 'fair' ? 'Fair' : 'Weak'}
                </span>
              )}
              {turnVerified && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[11px]">
                  <ShieldCheck className="w-3.5 h-3.5" /> TURN
                </span>
              )}
              {call.callType === 'video' && (
                <button
                  onClick={() => setFullscreen(!fullscreen)}
                  className="p-2 rounded-xl bg-black/40 backdrop-blur-md border border-white/10 hover:bg-white/15"
                >
                  {fullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>
              )}
            </div>
          </div>

          {(call.callType === 'voice' || status !== 'active') && (
            <div className="relative z-10 text-center flex flex-col items-center">
              <div className="relative">
                {status === 'incoming' && (
                  <span className="absolute -inset-3 rounded-full border-4 border-emerald-400/70 animate-ping" />
                )}
                <Avatar name={call.peer.display_name} src={call.peer.avatar_url} size="xl" />
              </div>
              <h2 className="mt-4 text-2xl font-bold">{call.peer.display_name}</h2>
              <p className="text-sm text-zinc-300 mt-1">
                {status === 'active' ? fmt(elapsed) : connLabel}
              </p>
              {callError && (
                <div className="mt-3 mx-auto max-w-xs px-3.5 py-2 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-200 text-xs">
                  {callError}
                </div>
              )}
            </div>
          )}

          {call.callType === 'video' && showEffectsBar && status !== 'incoming' && (
            <div className="relative z-20 w-full max-w-md mx-auto mb-2 px-3 py-2 rounded-2xl bg-black/65 backdrop-blur-xl border border-white/15 flex items-center gap-2 overflow-x-auto no-scrollbar">
              {VIDEO_EFFECTS.map((fx) => (
                <button
                  key={fx.id}
                  type="button"
                  onClick={() => applyVideoEffect(fx.id)}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold shrink-0 transition ${
                    activeEffect === fx.id
                      ? 'bg-brand-600 text-white shadow'
                      : 'bg-white/10 text-zinc-200 hover:bg-white/20'
                  }`}
                >
                  {fx.label}
                </button>
              ))}
            </div>
          )}

          <div className="relative z-20 flex flex-wrap items-center justify-center gap-3.5 mb-4 bg-black/45 backdrop-blur-xl px-5 py-3.5 rounded-3xl border border-white/10">
            {status === 'incoming' ? (
              <>
                <button onClick={handleReject} className="w-16 h-16 rounded-full bg-rose-600 hover:bg-rose-500 flex items-center justify-center shadow-lg transition">
                  <PhoneOff className="w-7 h-7" />
                </button>
                <button onClick={handleAccept} className="w-16 h-16 rounded-full bg-emerald-600 hover:bg-emerald-500 flex items-center justify-center shadow-lg transition animate-pulse">
                  <Phone className="w-7 h-7" />
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={toggleMute}
                  className={`w-12 h-12 rounded-full flex items-center justify-center transition ${
                    muted ? 'bg-white text-zinc-900' : 'bg-white/15 hover:bg-white/25'
                  }`}
                >
                  {muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                </button>
                <button
                  onClick={toggleSpeaker}
                  className={`w-12 h-12 rounded-full flex items-center justify-center transition ${
                    !speakerOn ? 'bg-white text-zinc-900' : 'bg-white/15 hover:bg-white/25'
                  }`}
                >
                  {speakerOn ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
                </button>
                {call.callType === 'video' && (
                  <>
                    <button
                      onClick={toggleCam}
                      className={`w-12 h-12 rounded-full flex items-center justify-center transition ${
                        camOff ? 'bg-white text-zinc-900' : 'bg-white/15 hover:bg-white/25'
                      }`}
                    >
                      {camOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
                    </button>
                    <button
                      onClick={switchCamera}
                      className="w-12 h-12 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center transition"
                      title="Flip Front/Back Camera"
                    >
                      <SwitchCamera className="w-5 h-5" />
                    </button>
                    <button
                      onClick={() => setShowEffectsBar((v) => !v)}
                      className={`w-12 h-12 rounded-full flex items-center justify-center transition ${
                        activeEffect !== 'none' || showEffectsBar
                          ? 'bg-brand-600 text-white'
                          : 'bg-white/15 hover:bg-white/25'
                      }`}
                      title="Camera Filters & Hide Background"
                    >
                      <Wand2 className="w-5 h-5" />
                    </button>
                  </>
                )}
                <button
                  onClick={handleEnd}
                  className="w-14 h-14 rounded-full bg-rose-600 hover:bg-rose-500 flex items-center justify-center shadow-lg transition"
                >
                  <PhoneOff className="w-6 h-6" />
                </button>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
};
