const pageSize = 100;
const maxPages = 5;
const releasesUrl = 'https://api.github.com/repos/NAlbuquerque/daylight/releases';

type Release = { tag: string; notes: string; date?: string };
type Page = { releases: Release[]; more: boolean };

export function createReleaseHistory(requestProvider: typeof fetch) {
  const cache = new Map<number, { data: Page; expires: number }>();
  const pending = new Map<number, Promise<Page>>();

  async function load(page: number): Promise<Page> {
    const response = await requestProvider(`${releasesUrl}?per_page=${pageSize}&page=${page}`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Daylight' },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error('Release history unavailable.');
    const items: unknown = await response.json();
    if (!Array.isArray(items)) throw new Error('Invalid release history.');
    const releases: Release[] = [];
    for (const item of items) {
      if (item?.draft || typeof item?.tag_name !== 'string') continue;
      releases.push({
        tag: item.tag_name,
        notes: typeof item.body === 'string' ? item.body.trim() : '',
        date: typeof item.published_at === 'string' ? item.published_at : undefined,
      });
    }
    const data = { releases, more: items.length === pageSize && !!response.headers.get('link')?.includes('rel="next"') };
    cache.delete(page);
    if (cache.size >= maxPages) cache.delete(cache.keys().next().value!);
    cache.set(page, { data, expires: Date.now() + 5 * 60_000 });
    return data;
  }

  return async (page: number) => {
    const cached = cache.get(page);
    if (cached && cached.expires > Date.now()) return cached.data;
    if (!pending.has(page)) {
      if (pending.size >= maxPages) throw new Error('Release history busy.');
      pending.set(page, load(page).finally(() => pending.delete(page)));
    }
    try {
      return await pending.get(page)!;
    } catch (error) {
      if (cached) return { ...cached.data, stale: true };
      throw error;
    }
  };
}
