import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { root, build } from './build.mjs';
import { createPreviewSnapshot } from './preview-snapshot.mjs';
import { SourceClient } from '../lib/fetch.mjs';
import { collectFutureSchedule, validateFutureSchedule } from '../lib/future-schedule.mjs';
import { taipeiDate } from '../lib/providers.mjs';

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

export async function serve(port = 4180, { followPublic = false } = {}) {
  await build();
  const base = path.join(root, 'dist');
  const dashboard = path.join(base, 'data', 'dashboard.json');
  const previewSnapshot = followPublic ? await createPreviewSnapshot({
    builtFile: dashboard,
    cacheFile: path.join(root, '.tmp', 'preview-dashboard.json'),
  }) : null;
  const scheduleRequests = new Map();
  async function fillPreviewSchedule(body) {
    const snapshot = JSON.parse(body);
    const date = taipeiDate(new Date());
    const existing = snapshot.futureSchedule?.startDate === date ? snapshot.futureSchedule : null;
    const covered = schedule => schedule?.coverage?.filter(day => day.status === 'ok').length ?? 0;
    if (covered(existing) === 7) return body;
    if (!scheduleRequests.has(date)) {
      const client = new SourceClient({
        directory: path.join(root, '.tmp', 'preview-schedule-cache'),
        timeoutMs: 2750,
        deadline: Date.now() + 7800,
      });
      scheduleRequests.set(date, collectFutureSchedule(client, { date }).then(validateFutureSchedule).finally(() => scheduleRequests.delete(date)));
    }
    try {
      const latest = await scheduleRequests.get(date);
      return covered(latest) >= covered(existing) ? JSON.stringify({ ...snapshot, futureSchedule: latest }) : body;
    } catch (error) {
      console.warn(`Sports Lab preview schedule unavailable: ${error.message}`);
      return body;
    }
  }
  const server = http.createServer(async (req, res) => {
    try {
      const request = new URL(req.url, 'http://localhost');
      const urlPath = decodeURIComponent(request.pathname);
      const file = path.resolve(base, '.' + (urlPath === '/' ? '/index.html' : urlPath));
      if (!file.startsWith(base + path.sep) || !['GET', 'HEAD'].includes(req.method) || urlPath.includes('\\')) {
        res.writeHead(403).end();
        return;
      }
      let body;
      if (file === dashboard && previewSnapshot) {
        body = await previewSnapshot();
        if (req.method === 'GET' && request.searchParams.get('include') === 'future-schedule') body = await fillPreviewSchedule(body);
      } else {
        if (!(await stat(file)).isFile()) throw new Error('Not a file');
        body = await readFile(file);
      }
      res.writeHead(200, {
        'Content-Type': types[path.extname(file)] ?? 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-cache',
      });
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch {
      res.writeHead(404).end('Not Found');
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  console.log(`Sports Lab: http://127.0.0.1:${server.address().port}/${followPublic ? ' (following GitHub Pages data)' : ''}`);
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const followPublic = process.argv.includes('--follow-public');
  await serve(Number(process.env.PORT ?? (followPublic ? 4194 : 4180)), { followPublic });
}
