import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { validateDashboard } from '../lib/validate.mjs';

const publicSnapshotUrl = 'https://lolochen86-jpg.github.io/sports-lab/data/dashboard.json';
export async function createPreviewSnapshot({ builtFile, cacheFile, fetchSnapshot = fetch, warn = console.warn }) {
  const built = JSON.parse(await readFile(builtFile, 'utf8'));
  let current = built;
  try {
    const cached = validateDashboard(JSON.parse(await readFile(cacheFile, 'utf8')));
    if (Date.parse(cached.generatedAt) > Date.parse(built.generatedAt)) current = cached;
  } catch (error) {
    if (error.code !== 'ENOENT') warn(`Ignored previous preview snapshot: ${error.message}`);
  }
  let body = JSON.stringify(current);
  let etag;
  let pending;

  async function refresh() {
    try {
      const response = await fetchSnapshot(publicSnapshotUrl, {
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(6500),
        headers: etag ? { 'If-None-Match': etag } : undefined,
      });
      if (response.status === 304 && etag) return;
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const latest = validateDashboard(await response.json());
      etag = response.headers.get('etag');
      if (Date.parse(latest.generatedAt) <= Date.parse(current.generatedAt)) return;
      current = latest;
      body = JSON.stringify(latest);
    } catch (error) {
      warn(`Sports Lab preview: keeping ${current.generatedAt}. Public snapshot unavailable (${error.message}).`);
      return;
    }

    const partial = `${cacheFile}.${randomUUID()}.tmp`;
    try {
      await mkdir(path.dirname(cacheFile), { recursive: true });
      await writeFile(partial, body);
      await rename(partial, cacheFile);
    } catch (error) {
      warn(`Could not save the preview snapshot for restart: ${error.message}`);
      await rm(partial, { force: true }).catch(() => {});
    }
  }

  return async function readPreviewSnapshot() {
    pending ??= refresh().finally(() => { pending = undefined; });
    await pending;
    return body;
  };
}
