import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Maximize2,
  Mic,
  MicOff,
  PhoneOff,
  PictureInPicture2,
  SwitchCamera,
  Users,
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
import { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import {
  applySenderBitrateLimits,
  createOptimizedPeerConnection,
  getOptimizedMediaStream,
  optimizeSdpForVoice,
} from '../lib/webrtc';
import { useAuth } from '../context/AuthContext';
import { Avatar } from './Avatar';

export interface GroupCallState {
  roomId: string;
  title: string;
  callType: 'voice' | 'video';
}

interface PeerStream {
  userId: string;
  displayName: string;
  avatarUrl?: string | null;
  stream: MediaStream | null;
}

interface GroupCallOverlayProps {
  call: GroupCallState;
  minimized?: boolean;
  onMinimizeChange?: (minimized: boolean) => void;
  onClose: () => void;
}

const RemoteTile: React.FC<{
  peer: PeerStream;
  callType: 'voice' | 'video';
  speakerOn: boolean;
}> = ({ peer, callType, speakerOn }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (videoRef.current && peer.stream) {
      videoRef.current.srcObject = peer.stream;
      videoRef.current.play().catch(() => {});
    }
    if (audioRef.current && peer.stream) {
      audioRef.current.srcObject = peer.stream;
      audioRef.current.muted = !speakerOn;
      audioRef.current.play().catch(() => {});
    }
  }, [peer.stream, speakerOn]);

  const hasVideo =
    callType === 'video' && peer.stream && peer.stream.getVideoTracks().some((t) => t.enabled);

  return (
    <div className="relative rounded-2xl overflow-hidden bg-zinc-900 border border-white/10 flex items-center justify-center min-h-[160px] h-full">
      <audio ref={audioRef} autoPlay playsInline />
      {hasVideo ? (
        <video ref={videoRef} autoPlay muted playsInline className="w-full h-full object-cover" />
      ) : (
        <div className="flex flex-col items-center gap-2 p-4">
          <Avatar name={peer.displayName} src={peer.avatarUrl} size="lg" />
          <span className="text-xs text-zinc-400">Connected</span>
        </div>
      )}
      <div className="absolute bottom-2 left-2 px-2.5 py-1 rounded-xl bg-black/55 backdrop-blur-md text-xs font-medium">
        {peer.displayName}
      </div>
    </div>
  );
};

export const GroupCallOverlay: React.FC<GroupCallOverlayProps> = ({
  call,
  minimized: controlledMinimized,
  onMinimizeChange,
  onClose,
}) => {
  const { user } = useAuth();
  const [internalMinimized, setInternalMinimized] = useState(false);
  const isMinimized = controlledMinimized ?? internalMinimized;
  const setMinimized = (val: boolean) => {
    setInternalMinimized(val);
    onMinimizeChange?.(val);
  };
  const [peers, setPeers] = useState<PeerStream[]>([]);
  const [muted, setMuted] = useState(false);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [camOff, setCamOff] = useState(call.callType === 'voice');
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [elapsed, setElapsed] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeEffect, setActiveEffect] = useState<VideoEffectId>('none');
  const [showEffectsBar, setShowEffectsBar] = useState(false);

  const localStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<VideoProcessorHandle | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const iceConfigRef = useRef<RTCConfiguration>({
    iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }],
    iceTransportPolicy: 'all',
  });
  const channelRef = useRef<RealtimeChannel | null>(null);

  const cleanup = useCallback(() => {
    processorRef.current?.stop();
    processorRef.current = null;
    pcsRef.current.forEach((pc) => pc.close());
    pcsRef.current.clear();
    pendingIceRef.current.clear();
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    if (channelRef.current) {
      supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    }
  }, []);

  const getOrCreatePeer = useCallback(
    (peerId: string, displayName: string, avatarUrl?: string | null) => {
      const existing = pcsRef.current.get(peerId);
      if (existing) return existing;

      const pc = createOptimizedPeerConnection(
        iceConfigRef.current.iceServers || [],
        iceConfigRef.current.iceTransportPolicy || 'all'
      );
      pcsRef.current.set(peerId, pc);

      localStreamRef.current?.getTracks().forEach((t) => {
        if (localStreamRef.current) pc.addTrack(t, localStreamRef.current);
      });
      applySenderBitrateLimits(pc).catch(() => {});

      pc.onicecandidate = (ev) => {
        if (ev.candidate && channelRef.current && user) {
          channelRef.current.send({
            type: 'broadcast',
            event: 'mesh',
            payload: {
              kind: 'ice',
              from: user.id,
              to: peerId,
              candidate: ev.candidate,
            },
          });
        }
      };

      pc.ontrack = (ev) => {
        const [stream] = ev.streams;
        if (!stream) return;
        setPeers((prev) => {
          const found = prev.some((p) => p.userId === peerId);
          if (found) {
            return prev.map((p) => (p.userId === peerId ? { ...p, stream } : p));
          }
          return [...prev, { userId: peerId, displayName, avatarUrl, stream }];
        });
      };

      pc.oniceconnectionstatechange = () => {
        if (pc.iceConnectionState === 'disconnected') {
          try {
            pc.restartIce();
          } catch {
            // ignore
          }
        }
      };

      setPeers((prev) =>
        prev.some((p) => p.userId === peerId)
          ? prev
          : [...prev, { userId: peerId, displayName, avatarUrl, stream: null }]
      );

      return pc;
    },
    [user]
  );

  useEffect(() => {
    if (!user) return;
    let active = true;

    (async () => {
      try {
        try {
          const { data } = await supabase.functions.invoke('get-ice-config');
          if (data?.iceServers) {
            iceConfigRef.current = {
              iceServers: data.iceServers,
              iceTransportPolicy: data.iceTransportPolicy || 'all',
            };
          }
        } catch {
          // use STUN fallback
        }

        const stream = await getOptimizedMediaStream(call.callType === 'video', 'user');
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        localStreamRef.current = stream;
        if (localVideoRef.current && call.callType === 'video') {
          localVideoRef.current.srcObject = stream;
        }

        const ch = supabase.channel(`connectx-room-${call.roomId}`, {
          config: { presence: { key: user.id }, broadcast: { self: false } },
        });
        channelRef.current = ch;

        ch.on('presence', { event: 'sync' }, async () => {
          const state = ch.presenceState();
          const remoteIds = Object.keys(state).filter((id) => id !== user.id);

          // Remove departed peers
          pcsRef.current.forEach((pc, pid) => {
            if (!remoteIds.includes(pid)) {
              pc.close();
              pcsRef.current.delete(pid);
              setPeers((prev) => prev.filter((p) => p.userId !== pid));
            }
          });

          // Connect to new peers (deterministic initiator: user.id < pid)
          for (const pid of remoteIds) {
            const meta: any = state[pid]?.[0] || {};
            const isNew = !pcsRef.current.has(pid);
            const pc = getOrCreatePeer(pid, meta.displayName || 'Participant', meta.avatarUrl);
            if (isNew && user.id < pid) {
              const rawOffer = await pc.createOffer();
              const offer: RTCSessionDescriptionInit = {
                type: rawOffer.type,
                sdp: optimizeSdpForVoice(rawOffer.sdp),
              };
              await pc.setLocalDescription(offer);
              ch.send({
                type: 'broadcast',
                event: 'mesh',
                payload: {
                  kind: 'offer',
                  from: user.id,
                  fromName: user.profile.display_name,
                  fromAvatar: user.profile.avatar_url,
                  to: pid,
                  sdp: offer,
                },
              });
            }
          }
        });

        ch.on('broadcast', { event: 'mesh' }, async ({ payload }) => {
          if (!payload || payload.to !== user.id) return;
          const pid = payload.from as string;

          if (payload.kind === 'offer') {
            const pc = getOrCreatePeer(pid, payload.fromName || 'Participant', payload.fromAvatar);
            await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
            const queued = pendingIceRef.current.get(pid) || [];
            for (const c of queued) {
              await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
            }
            pendingIceRef.current.delete(pid);
            const rawAnswer = await pc.createAnswer();
            const answer: RTCSessionDescriptionInit = {
              type: rawAnswer.type,
              sdp: optimizeSdpForVoice(rawAnswer.sdp),
            };
            await pc.setLocalDescription(answer);
            ch.send({
              type: 'broadcast',
              event: 'mesh',
              payload: { kind: 'answer', from: user.id, to: pid, sdp: answer },
            });
          } else if (payload.kind === 'answer') {
            const pc = pcsRef.current.get(pid);
            if (pc) {
              await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
              const queued = pendingIceRef.current.get(pid) || [];
              for (const c of queued) {
                await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
              }
              pendingIceRef.current.delete(pid);
            }
          } else if (payload.kind === 'ice') {
            const pc = pcsRef.current.get(pid);
            if (pc && pc.remoteDescription) {
              await pc.addIceCandidate(new RTCIceCandidate(payload.candidate)).catch(() => {});
            } else {
              const arr = pendingIceRef.current.get(pid) || [];
              arr.push(payload.candidate);
              pendingIceRef.current.set(pid, arr);
            }
          }
        });

        ch.subscribe(async (st) => {
          if (st === 'SUBSCRIBED') {
            await ch.track({
              userId: user.id,
              displayName: user.profile.display_name,
              avatarUrl: user.profile.avatar_url,
            });
          }
        });
      } catch (err: any) {
        setErrorMsg(err?.message || 'Microphone/camera permission required for conference calls.');
      }
    })();

    return () => {
      active = false;
      cleanup();
    };
  }, [call.callType, call.roomId, cleanup, getOrCreatePeer, user]);

  useEffect(() => {
    const id = window.setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(id);
  }, []);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => (t.enabled = !next));
  };

  const applyVideoEffect = useCallback(async (fx: VideoEffectId) => {
    setActiveEffect(fx);
    const raw = localStreamRef.current;
    if (!raw || call.callType !== 'video') return;

    if (fx === 'none') {
      processorRef.current?.stop();
      processorRef.current = null;
      const rawTrack = raw.getVideoTracks()[0];
      pcsRef.current.forEach((pc) => {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender && rawTrack) sender.replaceTrack(rawTrack).catch(() => {});
      });
      if (localVideoRef.current) localVideoRef.current.srcObject = raw;
      return;
    }

    if (!processorRef.current) {
      processorRef.current = createVideoEffectProcessor(raw, fx);
    } else {
      processorRef.current.setEffect(fx);
    }
    const processedTrack = processorRef.current.stream.getVideoTracks()[0];
    pcsRef.current.forEach((pc) => {
      const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
      if (sender && processedTrack) sender.replaceTrack(processedTrack).catch(() => {});
    });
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
    if (call.callType !== 'video') return;
    const nextMode = facingMode === 'user' ? 'environment' : 'user';
    try {
      processorRef.current?.stop();
      processorRef.current = null;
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
        pcsRef.current.forEach((pc) => {
          const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
          if (sender && procTrack) sender.replaceTrack(procTrack).catch(() => {});
        });
        if (localVideoRef.current) localVideoRef.current.srcObject = proc.stream;
      } else {
        pcsRef.current.forEach((pc) => {
          const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
          if (sender && newTrack) sender.replaceTrack(newTrack).catch(() => {});
        });
        if (localVideoRef.current) localVideoRef.current.srcObject = combined;
      }
    } catch {
      setErrorMsg('Unable to switch camera.');
    }
  };

  // Keep screen awake during conference call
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

  const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  const gridCols = peers.length <= 1 ? 'grid-cols-1' : peers.length <= 4 ? 'grid-cols-2' : 'grid-cols-3';

  return (
    <div
      className={
        isMinimized
          ? 'fixed bottom-24 right-3 z-50 w-64 rounded-2xl bg-slate-900/95 backdrop-blur-xl border border-brand-500/50 shadow-2xl p-3 text-white'
          : 'fixed inset-0 z-50 bg-gradient-to-br from-slate-900 via-emerald-950 to-slate-900 flex flex-col justify-between p-4 text-white safe-top safe-bottom'
      }
    >
      {isMinimized && (
        <div className="flex items-center justify-between gap-2">
          <div onClick={() => setMinimized(false)} className="flex items-center gap-2 min-w-0 cursor-pointer">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-bold truncate">{call.title}</p>
              <p className="text-[10px] text-emerald-400 font-mono">
                {peers.length + 1} in call • {fmt(elapsed)}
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
              title="Expand conference"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                cleanup();
                onClose();
              }}
              className="p-1.5 rounded-full bg-rose-600"
              title="Leave conference"
            >
              <PhoneOff className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Header */}
      <div className={isMinimized ? 'hidden' : 'flex items-center justify-between'}>
        <div>
          <h2 className="font-bold text-base">{call.title}</h2>
          <p className="text-xs text-zinc-400 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5" />
            {peers.length + 1} in conference • {fmt(elapsed)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMinimized(true)}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20"
            title="Minimize to chat while in conference"
          >
            <PictureInPicture2 className="w-4 h-4" />
          </button>
          {call.callType === 'video' && (
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className="w-20 h-28 rounded-2xl object-cover border border-white/25 bg-zinc-900"
            />
          )}
        </div>
      </div>

      {!isMinimized && errorMsg && (
        <div className="my-2 px-3.5 py-2 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-200 text-xs text-center">
          {errorMsg}
        </div>
      )}

      {/* Participant Grid (kept mounted while minimized so audio/video streams stay live) */}
      <div className={isMinimized ? 'hidden' : `flex-1 my-3 grid ${gridCols} gap-2.5 overflow-y-auto`}>
        {peers.length === 0 ? (
          <div className="flex flex-col items-center justify-center text-zinc-400 text-sm">
            <Users className="w-10 h-10 mb-2 opacity-50 animate-pulse" />
            <p>Waiting for other participants to join...</p>
          </div>
        ) : (
          peers.map((p) => (
            <RemoteTile key={p.userId} peer={p} callType={call.callType} speakerOn={speakerOn} />
          ))
        )}
      </div>

      {!isMinimized && call.callType === 'video' && showEffectsBar && (
        <div className="w-full max-w-md mx-auto mb-2 px-3 py-2 rounded-2xl bg-black/65 backdrop-blur-xl border border-white/15 flex items-center gap-2 overflow-x-auto no-scrollbar">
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

      {/* Bottom Controls */}
      <div className={isMinimized ? 'hidden' : 'mx-auto flex items-center gap-3.5 bg-black/50 backdrop-blur-xl px-5 py-3.5 rounded-3xl border border-white/10'}>
        <button
          onClick={toggleMute}
          className={`w-12 h-12 rounded-full flex items-center justify-center ${
            muted ? 'bg-white text-zinc-900' : 'bg-white/15'
          }`}
        >
          {muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
        </button>
        <button
          onClick={() => setSpeakerOn(!speakerOn)}
          className={`w-12 h-12 rounded-full flex items-center justify-center ${
            !speakerOn ? 'bg-white text-zinc-900' : 'bg-white/15'
          }`}
        >
          {speakerOn ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
        </button>
        {call.callType === 'video' && (
          <>
            <button
              onClick={toggleCam}
              className={`w-12 h-12 rounded-full flex items-center justify-center ${
                camOff ? 'bg-white text-zinc-900' : 'bg-white/15'
              }`}
            >
              {camOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
            </button>
            <button
              onClick={switchCamera}
              className="w-12 h-12 rounded-full bg-white/15 flex items-center justify-center"
              title="Flip Front/Back Camera"
            >
              <SwitchCamera className="w-5 h-5" />
            </button>
            <button
              onClick={() => setShowEffectsBar((v) => !v)}
              className={`w-12 h-12 rounded-full flex items-center justify-center ${
                activeEffect !== 'none' || showEffectsBar ? 'bg-brand-600 text-white' : 'bg-white/15'
              }`}
              title="Camera Filters & Hide Background"
            >
              <Wand2 className="w-5 h-5" />
            </button>
          </>
        )}
        <button
          onClick={() => {
            cleanup();
            onClose();
          }}
          className="w-14 h-14 rounded-full bg-rose-600 hover:bg-rose-500 flex items-center justify-center"
        >
          <PhoneOff className="w-6 h-6" />
        </button>
      </div>
    </div>
  );
};
