import { mkdtemp, realpath, rm, stat, symlink, writeFile } from 'node:fs/promises';
import type { ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { createGamesArtwork } from './games-artwork.ts';

it('serves only cataloged raster artwork by opaque ID and invalidates it on refresh', async () => {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'games-art-')));
  try {
    const path = join(dir, 'art.png');
    const bytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2]);
    await writeFile(path, bytes);
    const device = (await stat(path)).dev;
    const adapter = createGamesArtwork();
    const result = adapter.catalog({ favorites: [{ id: 'one', name: 'One', system: 'nes', artwork: { path, device } }] });
    const image = result.favorites?.[0].image;
    expect(image).toMatch(/^\/api\/games-artwork\?id=[a-f0-9]{32}$/);
    expect(JSON.stringify(result)).not.toContain(path);
    const id = image!.split('=')[1];
    function mockResponse() {
      const response = { writeHead: vi.fn(), end: vi.fn() };
      response.writeHead.mockReturnValue(response);
      return response;
    }
    const response = mockResponse();
    await adapter.serve(id, response as unknown as ServerResponse);
    expect(response.writeHead).toHaveBeenCalledWith(200, expect.objectContaining({ 'Content-Type': 'image/png' }));
    expect(response.end).toHaveBeenCalledWith(bytes);
    const unknown = mockResponse();
    await adapter.serve(path, unknown as unknown as ServerResponse);
    expect(unknown.writeHead).toHaveBeenCalledWith(404);
    await rm(path);
    await symlink('/etc/passwd', path);
    const linked = mockResponse();
    await adapter.serve(id, linked as unknown as ServerResponse);
    expect(linked.writeHead).toHaveBeenCalledWith(404);
    adapter.clear();
    const cleared = mockResponse();
    await adapter.serve(id, cleared as unknown as ServerResponse);
    expect(cleared.writeHead).toHaveBeenCalledWith(404);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
