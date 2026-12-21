// The console shares its origin with the kiosk. Only handle console launches.
// Always load the current release and never cache authenticated responses.
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.mode !== 'navigate') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname !== '/' ||
      !['manage', 'edit'].includes(url.searchParams.get('view'))) return;

  event.respondWith(fetch(request).catch(() => new Response(`<!doctype html>
    <html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Daylight offline</title>
    <style>
      body { color-scheme:light dark; background:Canvas; color:CanvasText; font:16px/1.5 system-ui;
        margin:20vh auto; padding:24px; max-width:26rem }
      a { display:inline-block; background:#005dbb; color:white; text-decoration:none;
        padding:12px 24px; border-radius:32px }
    </style>
    <h1>Daylight is offline</h1><p>Check that the Pi is on and your phone is connected to your home network.</p>
    <a href="/?view=manage">Try again</a></html>`, {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  })));
});
