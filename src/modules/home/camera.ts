const endpoint = '/api/home-assistant?camera-feed=';
const headers = { 'X-Daylight-Home': '1' };

export function deliveryImage(at: number) {
  return endpoint + 'delivery&at=' + at;
}

export async function collectDelivery(at: number) {
  const response = await fetch(endpoint + 'collect&at=' + at, { method: 'POST', headers, signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error('Could not mark package collected');
}

async function negotiate(peer: RTCPeerConnection, signal: AbortSignal) {
  peer.addTransceiver('video', { direction: 'recvonly' });
  peer.addTransceiver('audio', { direction: 'recvonly' });
  await peer.setLocalDescription(await peer.createOffer());
  if (peer.iceGatheringState !== 'complete') await new Promise<void>((resolve) => {
    const timer = window.setTimeout(resolve, 1200);
    peer.onicegatheringstatechange = () => {
      if (peer.iceGatheringState === 'complete') { clearTimeout(timer); resolve(); }
    };
  });
  signal.throwIfAborted();
  const response = await fetch(endpoint + 'webrtc', {
    method: 'POST', headers, signal, body: peer.localDescription!.sdp,
  });
  if (!response.ok || !response.body) throw new Error('Camera unavailable');
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  const candidates: RTCIceCandidateInit[] = [];
  let buffer = '';
  while (!signal.aborted) {
    const { done, value } = await reader.read();
    if (done) throw new Error('Disconnected');
    const messages = (buffer + value).split('\n');
    buffer = messages.pop()!;
    for (const line of messages) {
      const { answer, candidate } = JSON.parse(line);
      if (answer) await peer.setRemoteDescription({ type: 'answer', sdp: answer });
      if (candidate) candidates.push(candidate);
      if (peer.remoteDescription) for (const item of candidates.splice(0)) await peer.addIceCandidate(item);
    }
  }
}

type Viewer = { video: HTMLVideoElement; failed: () => void };
function startSession() {
  const peer = new RTCPeerConnection({ iceServers: [] });
  const controller = new AbortController();
  const viewers = new Set<Viewer>();
  const stream = new MediaStream();
  peer.ontrack = ({ track }) => { if (track.kind === 'video') stream.addTrack(track); };
  function fail() {
    if (!controller.signal.aborted) for (const viewer of viewers) viewer.failed();
  }
  peer.onconnectionstatechange = () => { if (peer.connectionState === 'failed') fail(); };
  void negotiate(peer, controller.signal).catch(fail);
  return { viewers, stream, close() { controller.abort(); peer.close(); } };
}

let session: ReturnType<typeof startSession> | undefined;
export function watchCamera(video: HTMLVideoElement, failed: () => void) {
  const current = session ??= startSession();
  const viewer = { video, failed };
  current.viewers.add(viewer);
  video.srcObject = current.stream;
  return () => {
    video.srcObject = null;
    current.viewers.delete(viewer);
    if (!current.viewers.size) {
      current.close();
      session = undefined;
    }
  };
}

export function cameraFrame(video: HTMLVideoElement) {
  if (!video.videoWidth || video.readyState < 2) return;
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 960 / Math.max(video.videoWidth, video.videoHeight));
  canvas.width = video.videoWidth * scale;
  canvas.height = video.videoHeight * scale;
  canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export function captureDelivery(at: number) {
  const video = document.createElement('video');
  video.muted = video.autoplay = video.playsInline = true;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  const stop = watchCamera(video, () => controller.abort());
  // A detached muted video can remain paused despite autoplay in Chromium.
  void video.play().catch(() => controller.abort());
  controller.signal.addEventListener('abort', () => { clearTimeout(timeout); stop(); }, { once: true });
  const sample = document.createElement('canvas');
  sample.width = sample.height = 32;
  const context = sample.getContext('2d', { willReadFrequently: true });
  // A camera can emit a blank frame before the first usable keyframe.
  function capture() {
    if (controller.signal.aborted) return;
    context?.drawImage(video, 0, 0, 32, 32);
    const pixels = context?.getImageData(0, 0, 32, 32).data;
    if (!pixels || !pixels.some((value, index) => index % 4 !== 3 && value > 12)) {
      video.requestVideoFrameCallback(capture);
      return;
    }
    cameraFrame(video)?.toBlob((blob) => {
      if (!blob || controller.signal.aborted) return;
      void fetch(deliveryImage(at), { method: 'POST', headers, body: blob, signal: controller.signal })
        .catch(() => {}).finally(() => controller.abort());
    }, 'image/jpeg', 0.85);
  }
  video.requestVideoFrameCallback(capture);
  return () => controller.abort();
}
