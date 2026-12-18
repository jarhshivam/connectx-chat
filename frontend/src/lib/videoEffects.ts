export type VideoEffectId =
  | 'none'
  | 'hide_bg'
  | 'privacy_blur'
  | 'warm'
  | 'cool'
  | 'noir'
  | 'vivid'
  | 'sepia'
  | 'night';

export interface VideoEffectOption {
  id: VideoEffectId;
  label: string;
  badge: string;
}

export const VIDEO_EFFECTS: VideoEffectOption[] = [
  { id: 'none', label: 'Normal', badge: 'Off' },
  { id: 'hide_bg', label: 'Hide BG', badge: 'Focus' },
  { id: 'privacy_blur', label: 'Frosted BG', badge: 'Blur' },
  { id: 'warm', label: 'Warm', badge: 'Glow' },
  { id: 'cool', label: 'Cool', badge: 'HD' },
  { id: 'noir', label: 'B&W', badge: 'Noir' },
  { id: 'vivid', label: 'Vivid', badge: 'Pop' },
  { id: 'sepia', label: 'Retro', badge: 'Warm' },
  { id: 'night', label: 'Night+', badge: 'Low-light' },
];

export interface VideoProcessorHandle {
  stream: MediaStream;
  setEffect: (effect: VideoEffectId) => void;
  stop: () => void;
}

/**
 * Processes a raw camera MediaStream on an offscreen canvas in real time
 * so WebRTC peers see live color filters and portrait background-hide effects.
 */
export function createVideoEffectProcessor(
  rawStream: MediaStream,
  initialEffect: VideoEffectId = 'none'
): VideoProcessorHandle {
  const video = document.createElement('video');
  video.srcObject = rawStream;
  video.muted = true;
  video.playsInline = true;
  video.play().catch(() => {});

  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = 640;
  const ctx = canvas.getContext('2d', { willReadFrequently: false });

  const blurCanvas = document.createElement('canvas');
  blurCanvas.width = 160;
  blurCanvas.height = 213;
  const blurCtx = blurCanvas.getContext('2d');

  let currentEffect: VideoEffectId = initialEffect;
  let rafId = 0;
  let stopped = false;

  const getCssFilter = (fx: VideoEffectId): string => {
    switch (fx) {
      case 'warm':
        return 'saturate(1.25) sepia(0.18) brightness(1.06)';
      case 'cool':
        return 'saturate(1.1) hue-rotate(12deg) contrast(1.08)';
      case 'noir':
        return 'grayscale(1) contrast(1.25)';
      case 'vivid':
        return 'saturate(1.55) contrast(1.12)';
      case 'sepia':
        return 'sepia(0.8) contrast(1.05)';
      case 'night':
        return 'brightness(1.38) contrast(1.15) saturate(1.1)';
      default:
        return 'none';
    }
  };

  const renderFrame = () => {
    if (stopped) return;
    if (ctx && video.readyState >= 2) {
      const vw = video.videoWidth || 480;
      const vh = video.videoHeight || 640;
      if (canvas.width !== vw || canvas.height !== vh) {
        canvas.width = vw;
        canvas.height = vh;
        blurCanvas.width = Math.max(80, Math.round(vw / 4));
        blurCanvas.height = Math.max(100, Math.round(vh / 4));
      }

      const w = canvas.width;
      const h = canvas.height;

      if (currentEffect === 'hide_bg' || currentEffect === 'privacy_blur') {
        // Draw heavily blurred / obscured background first
        if (blurCtx) {
          blurCtx.filter = currentEffect === 'privacy_blur' ? 'blur(12px) brightness(0.7)' : 'blur(7px) brightness(0.82)';
          blurCtx.drawImage(video, 0, 0, blurCanvas.width, blurCanvas.height);
          ctx.filter = 'none';
          ctx.drawImage(blurCanvas, 0, 0, w, h);
        } else {
          ctx.fillStyle = '#09090b';
          ctx.fillRect(0, 0, w, h);
        }

        // Draw sharp oval portrait region in the center
        ctx.save();
        ctx.beginPath();
        const rx = currentEffect === 'privacy_blur' ? w * 0.30 : w * 0.36;
        const ry = currentEffect === 'privacy_blur' ? h * 0.36 : h * 0.42;
        ctx.ellipse(w / 2, h * 0.48, rx, ry, 0, 0, Math.PI * 2);
        ctx.clip();
        ctx.filter = 'contrast(1.04) brightness(1.04)';
        ctx.drawImage(video, 0, 0, w, h);
        ctx.restore();

        // Soft feathered studio vignette around the portrait
        const grad = ctx.createRadialGradient(
          w / 2,
          h * 0.48,
          Math.min(rx, ry) * 0.72,
          w / 2,
          h * 0.48,
          Math.max(w, h) * 0.65
        );
        grad.addColorStop(0, 'rgba(9,9,11,0)');
        grad.addColorStop(1, currentEffect === 'privacy_blur' ? 'rgba(9,9,11,0.72)' : 'rgba(9,9,11,0.45)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      } else {
        ctx.filter = getCssFilter(currentEffect);
        ctx.drawImage(video, 0, 0, w, h);
      }
    }
    rafId = window.requestAnimationFrame(renderFrame);
  };

  rafId = window.requestAnimationFrame(renderFrame);

  const canvasStream = canvas.captureStream(24);
  const outStream = new MediaStream([
    ...rawStream.getAudioTracks(),
    ...canvasStream.getVideoTracks(),
  ]);

  return {
    stream: outStream,
    setEffect: (fx: VideoEffectId) => {
      currentEffect = fx;
    },
    stop: () => {
      stopped = true;
      window.cancelAnimationFrame(rafId);
      canvasStream.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
    },
  };
}
