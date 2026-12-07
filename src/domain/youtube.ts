const videoIdPattern = /^[A-Za-z0-9_-]{11}$/;

export function isYouTubeVideoId(value: string) {
  return videoIdPattern.test(value);
}

export function youtubeVideoId(link: string) {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return;
  }
  if (url.protocol !== 'https:' || url.port || url.username || url.password) return;
  const segments = url.pathname.split('/').slice(1);
  let id: string | null | undefined;
  if (url.hostname === 'youtu.be' && segments.length === 1) {
    id = segments[0];
  } else if (['www.youtube.com', 'youtube.com', 'm.youtube.com'].includes(url.hostname)) {
    if (url.pathname === '/watch') id = url.searchParams.get('v');
    else if (segments.length === 2 && ['shorts', 'live'].includes(segments[0])) id = segments[1];
  }
  return id && isYouTubeVideoId(id) ? id : undefined;
}
