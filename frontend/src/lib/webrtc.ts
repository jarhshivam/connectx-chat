export type NetworkQuality = 'good' | 'fair' | 'poor';

export function createOptimizedPeerConnection(
  iceServers: RTCIceServer[],
  iceTransportPolicy: RTCIceTransportPolicy = 'all'
): RTCPeerConnection {
  return new RTCPeerConnection({
    iceServers,
    iceTransportPolicy,
    bundlePolicy: 'max-bundle',
    rtcpMuxPolicy: 'require',
    iceCandidatePoolSize: 4,
  });
}

export async function getOptimizedMediaStream(
  isVideo: boolean,
  facingMode: 'user' | 'environment' = 'user'
): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1,
      sampleRate: 48000,
    },
    video: isVideo
      ? {
          facingMode,
          width: { ideal: 640, max: 960 },
          height: { ideal: 360, max: 540 },
          frameRate: { ideal: 24, max: 30 },
        }
      : false,
  });
}

/**
 * Enables Opus In-Band Forward Error Correction (FEC) so dropped packets on
 * weak 3G/4G/Wi-Fi networks don't break voice clarity.
 */
export function optimizeSdpForVoice(sdp?: string): string | undefined {
  if (!sdp) return sdp;
  return sdp.replace(/a=fmtp:111 ([^\r\n]+)/g, (_match, params: string) => {
    let updated = params;
    if (!updated.includes('useinbandfec=1')) updated += ';useinbandfec=1';
    if (!updated.includes('usedtx=1')) updated += ';usedtx=1';
    if (!updated.includes('maxaveragebitrate=')) updated += ';maxaveragebitrate=40000';
    return `a=fmtp:111 ${updated}`;
  });
}

/**
 * Caps video bitrate so video never starves voice packets on slow networks,
 * and prioritizes audio RTP senders.
 */
export async function applySenderBitrateLimits(pc: RTCPeerConnection): Promise<void> {
  for (const sender of pc.getSenders()) {
    if (!sender.track) continue;
    try {
      const params = sender.getParameters();
      if (!params.encodings || params.encodings.length === 0) {
        params.encodings = [{}];
      }
      if (sender.track.kind === 'audio') {
        params.encodings[0].maxBitrate = 48_000;
        (params.encodings[0] as any).priority = 'high';
        (params.encodings[0] as any).networkPriority = 'high';
      } else if (sender.track.kind === 'video') {
        params.encodings[0].maxBitrate = 450_000;
        params.encodings[0].maxFramerate = 24;
        (params as any).degradationPreference = 'balanced';
      }
      await sender.setParameters(params);
    } catch {
      // Some WebViews don't support all RTCRtpEncodingParameters fields
    }
  }
}

export async function measureNetworkQuality(pc: RTCPeerConnection): Promise<NetworkQuality> {
  try {
    const stats = await pc.getStats();
    let rttMs = 0;
    let lossRatio = 0;
    stats.forEach((report) => {
      if (report.type === 'candidate-pair' && report.state === 'succeeded' && report.currentRoundTripTime) {
        rttMs = report.currentRoundTripTime * 1000;
      }
      if (report.type === 'remote-inbound-rtp' && typeof report.fractionLost === 'number') {
        lossRatio = Math.max(lossRatio, report.fractionLost);
      }
    });
    if (rttMs > 450 || lossRatio > 0.08) return 'poor';
    if (rttMs > 200 || lossRatio > 0.03) return 'fair';
    return 'good';
  } catch {
    return 'good';
  }
}
