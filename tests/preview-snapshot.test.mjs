import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createPreviewSnapshot } from '../scripts/preview-snapshot.mjs';

function fixture(generatedAt) {
  return {
    schemaVersion: 1, generatedAt, targetDates: ['2026-11-28', '2026-11-29'], timeZone: 'Asia/Taipei',
    collection: { status: 'success' }, sources: [], games: [], injuries: [], forecasts: [],
  };
}

test('manual preview requests check immediately, deduplicate overlap, and keep last good data on failure', async t => {
  const temp = await mkdtemp(path.join(tmpdir(), 'sports-preview-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const builtFile = path.join(temp, 'built.json');
  const cacheFile = path.join(temp, 'cache', 'dashboard.json');
  const built = fixture('2026-11-28T00:00:00Z');
  const latest = fixture('2026-11-28T06:00:00Z');
  const next = fixture('2026-11-28T07:00:00Z');
  await writeFile(builtFile, JSON.stringify(built));
  const responses = [
    Response.json(latest, { headers: { etag: '"revision"' } }),
    Response.json(next, { headers: { etag: '"next-revision"' } }),
    new Response(null, { status: 304 }),
    Response.json({ generatedAt: '2026-11-28T08:00:00Z' }),
    Response.json(built),
  ];
  const headers = [];
  const warnings = [];
  const read = await createPreviewSnapshot({
    builtFile, cacheFile,
    warn: message => warnings.push(message),
    fetchSnapshot: async (_url, options) => {
      headers.push(options.headers);
      const response = responses.shift();
      if (!response) throw new Error('No connection');
      return response;
    },
  });
  for (const body of await Promise.all([read(), read()])) assert.deepEqual(JSON.parse(body), latest);
  assert.equal(headers.length, 1);
  assert.deepEqual(JSON.parse(await read()), next);
  for (let check = 0; check < 4; check++) {
    assert.deepEqual(JSON.parse(await read()), next);
  }
  assert.deepEqual(headers[1], { 'If-None-Match': '"revision"' });
  assert.equal(warnings.length, 2);
  assert.deepEqual(JSON.parse(await readFile(cacheFile, 'utf8')), next);
  const restarted = await createPreviewSnapshot({
    builtFile, cacheFile, fetchSnapshot: async () => new Response(null, { status: 503 }), warn: () => {},
  });
  assert.deepEqual(JSON.parse(await restarted()), next);
});
