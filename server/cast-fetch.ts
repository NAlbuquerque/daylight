// yt-cast-receiver 2.1 expects a plain screen ID. YouTube now issues a
// separate secret that must accompany each bind and pairing request.
// Keep credentials in the isolated receiver worker, including on token refresh.
export function castFetch(request: typeof fetch): typeof fetch {
  const screens = new Map<string, { secret: string; token?: string }>();
  return async (input, init) => {
    if (typeof input !== 'string' || !input.startsWith('https://www.youtube.com/api/lounge/')) return request(input, init);
    const url = new URL(input);
    const body = init?.body instanceof URLSearchParams ? init.body : undefined;
    switch (url.pathname) {
      case '/api/lounge/pairing/generate_screen_id': {
        url.searchParams.set('enable_screen_id_secret_generation', 'true');
        const response = await request(url, init);
        const { screenId, screenIdSecret } = await response.json() as { screenId?: string; screenIdSecret?: string };
        if (!screenId || !screenIdSecret) throw new Error('YouTube screen registration failed.');
        if (screens.size >= 8) screens.delete(screens.keys().next().value!);
        screens.set(screenId, { secret: screenIdSecret });
        return new Response(screenId);
      }
      case '/api/lounge/pairing/get_lounge_token_batch': {
        const response = await request(input, init);
        const screen = screens.get(body?.get('screen_ids') ?? '');
        if (screen && response.ok) {
          const data = await response.clone().json() as { screens?: { loungeToken?: string }[] };
          screen.token = data.screens?.[0]?.loungeToken;
        }
        return response;
      }
      case '/api/lounge/pairing/register_pairing_code': {
        const screen = screens.get(body?.get('screen_id') ?? '');
        if (body && screen) addSecret(body, screen.secret);
        break;
      }
      case '/api/lounge/bc/bind': {
        const token = url.searchParams.get('loungeIdToken');
        const screen = [...screens.values()].find((item) => token && item.token === token);
        if (screen) addSecret(url.searchParams, screen.secret);
        break;
      }
    }
    return request(url, { ...init, redirect: 'error' });
  };
}

function addSecret(params: URLSearchParams, secret: string) {
  params.set('screenIdSecret', secret);
  params.set('enforce_screen_id_secret_validation', 'true');
}
