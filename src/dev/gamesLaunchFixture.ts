export function createGamesLaunchFetch(library: string | null): typeof fetch {
  const startedAt = Date.now();
  return async (input, init) => {
    const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
    const url = new URL(input instanceof Request ? input.url : input.toString(), window.location.origin);
    if (method !== 'GET') return Response.json({ error: 'Preview only. No Raspberry Pi power request was sent.' }, { status: 403 });
    if (url.pathname === '/api/system') return Response.json({
      startedAt, shutdownEnabled: true, shutdownPending: false, rebootEnabled: true, rebootPending: false,
      gamingDrive: 'ready',
    });
    if (url.pathname === '/api/games-library') return Response.json({
      library: library === 'unavailable' ? null : {
        directPlay: true, systems: 3, games: 12584, favoriteCount: 6, partial: library === 'partial',
        favorites: [
          { id: 'jungle', name: 'Jungle Quest', system: 'snes', image: '/assets/arcade-preview-jungle.jpg' },
          { id: 'fighting', name: 'Nebula Assault', system: 'arcade', image: '/assets/arcade-preview-space.jpg' },
          { id: 'racing', name: 'Sunset Circuit', system: 'megadrive', image: '/assets/arcade-preview-racing.jpg' },
          { id: 'jungle-2', name: 'Temple Runaway', system: 'megadrive', image: '/assets/arcade-preview-jungle.jpg' },
          { id: 'fighting-2', name: 'Star Patrol', system: 'snes', image: '/assets/arcade-preview-space.jpg' },
          { id: 'racing-2', name: 'Desert Drift', system: 'arcade', image: '/assets/arcade-preview-racing.jpg' },
        ],
        systemList: [
          { id: 'arcade', name: 'Arcade', games: 7040, image: '/assets/arcade-preview-cabinet.jpg' },
          { id: 'megadrive', name: 'Sega Genesis', games: 3104, image: '/assets/arcade-preview-console.jpg' },
          { id: 'snes', name: 'Super Nintendo', games: 2440, image: '/assets/arcade-preview-classic.jpg' },
        ],
      },
    });
    return Response.json({ error: 'Not available in preview.' }, { status: 404 });
  };
}
