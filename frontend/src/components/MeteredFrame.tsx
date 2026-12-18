import React, { useEffect, useRef, useState } from 'react';
import { MessageSquare, PhoneOff, Users, Video } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

declare global {
  interface Window {
    MeteredFrame?: any;
  }
}

interface MeteredFrameProps {
  roomURL?: string;
  onClose?: () => void;
}

export const MeteredFrame: React.FC<MeteredFrameProps> = ({
  roomURL = 'connectox.metered.live/connectx-room',
  onClose,
}) => {
  const { user } = useAuth();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const frameRef = useRef<any>(null);

  const [chatOpen, setChatOpen] = useState(false);
  const [participantCount, setParticipantCount] = useState(1);
  const [lastEvent, setLastEvent] = useState<string>('Connecting to Metered room...');
  const [joined, setJoined] = useState(false);

  useEffect(() => {
    let mounted = true;

    const initFrame = () => {
      if (!mounted || !containerRef.current || !window.MeteredFrame) return;

      const frame = new window.MeteredFrame();
      frameRef.current = frame;

      const cleanUrl = roomURL.replace(/^https?:\/\//, '').trim();
      const displayName = user?.profile?.display_name || user?.username || 'ConnectX User';

      frame.init(
        {
          roomURL: cleanUrl,
          width: '100%',
          height: '100%',
          autoJoin: true,
          name: displayName,
          joinVideoOn: true,
          joinAudioOn: true,
          disableChat: false,
          showInviteBox: false,
        },
        containerRef.current
      );

      frame.on('ready', () => {
        if (!mounted) return;
        setLastEvent('Room ready, auto-joining...');
      });

      frame.on('meetingJoined', () => {
        if (!mounted) return;
        setJoined(true);
        setLastEvent(`Joined ${cleanUrl}`);
      });

      frame.on('onlineParticipants', (list: any[]) => {
        if (!mounted) return;
        setParticipantCount(Array.isArray(list) ? list.length : 1);
      });

      frame.on('participantJoined', (p: any) => {
        if (!mounted) return;
        setParticipantCount((c) => c + 1);
        setLastEvent(`${p?.name || 'Someone'} joined`);
      });

      frame.on('participantLeft', (p: any) => {
        if (!mounted) return;
        setParticipantCount((c) => Math.max(1, c - 1));
        setLastEvent(`${p?.name || 'Someone'} left`);
      });

      frame.on('meetingLeft', () => {
        if (!mounted) return;
        onClose?.();
      });
    };

    if (window.MeteredFrame) {
      initFrame();
    } else {
      const script = document.createElement('script');
      script.src = 'https://cdn.metered.ca/sdk/frame/1.4.3/sdk-frame.min.js';
      script.async = true;
      script.onload = initFrame;
      document.head.appendChild(script);
    }

    return () => {
      mounted = false;
      try {
        frameRef.current?.leave?.();
      } catch {
        // ignore cleanup error
      }
      frameRef.current = null;
    };
  }, [roomURL, user?.profile?.display_name, user?.username, onClose]);

  const handleToggleChat = () => {
    if (!frameRef.current) return;
    if (chatOpen) {
      frameRef.current.closeChat?.();
      setChatOpen(false);
    } else {
      frameRef.current.openChat?.();
      setChatOpen(true);
    }
  };

  const handleLeave = () => {
    try {
      frameRef.current?.leave?.();
    } catch {
      // ignore
    }
    onClose?.();
  };

  return (
    <div className="fixed inset-0 z-50 bg-zinc-950 text-white flex flex-col safe-top safe-bottom">
      <header className="px-4 py-2.5 border-b border-zinc-800 flex items-center justify-between gap-2 bg-zinc-900">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Video className="w-4 h-4 text-brand-400 shrink-0" />
            <h2 className="font-bold text-sm truncate">Metered Video Room</h2>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-zinc-800 text-[11px] text-zinc-300">
              <Users className="w-3 h-3" /> {participantCount}
            </span>
          </div>
          <p className="text-[11px] text-zinc-400 truncate">
            {joined ? lastEvent : lastEvent}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleToggleChat}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
              chatOpen ? 'bg-brand-600 text-white' : 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            {chatOpen ? 'Hide Chat' : 'Toggle Chat'}
          </button>
          <button
            type="button"
            onClick={handleLeave}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold"
          >
            <PhoneOff className="w-3.5 h-3.5" />
            Leave
          </button>
        </div>
      </header>

      <div ref={containerRef} className="flex-1 w-full h-full bg-zinc-950" />
    </div>
  );
};
