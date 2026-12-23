import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collectFutureSchedule, validateFutureSchedule } from '../lib/future-schedule.mjs';
import { validateDashboard } from '../lib/validate.mjs';

const observedAt = '2026-11-28T05:00:00.000Z';

function event(id, date, { away = 'GS', home = 'LAL', timeValid = true, final = false } = {}) {
  return { id, date, competitions: [{
    timeValid, neutralSite: false,
    status: { type: { state: final ? 'post' : 'pre', completed: final } },
    competitors: [{ homeAway: 'away', team: { abbreviation: away } }, { homeAway: 'home', team: { abbreviation: home } }],
  }] };
}

const receipt = (events, params = {}) => ({
  body: JSON.stringify({ leagues: [{ abbreviation: 'NBA' }], events }),
  observedAt, sha256: '0'.repeat(64), ...params,
});

test('collects seven Taipei days across month boundary and keeps only verified identities and times', async () => {
  const requested = [];
  const payloads = {
    '20261126': receipt([event('99', '2026-11-27T02:00Z', { final: true })]),
    '20261127': receipt([event('100', '2026-11-28T02:00Z', { final: true })]),
    '20261202': receipt([event('101', '2026-12-03T01:30Z')]),
    '20261203': receipt([
      event('102', '2026-12-04T03:00Z'),
      event('103', '2026-12-03T05:00Z', { away: 'TBD', home: 'TBD', timeValid: false }),
      event('104', '2026-12-05T00:30Z'), // The wrong Eastern day.
    ]),
    '20261204': receipt([event('105', '2026-12-05T02:30Z')]),
  };
  const client = { get: async job => {
    const query = new URL(job.url).searchParams.get('dates');
    requested.push(query);
    return payloads[query] ?? receipt([]);
  } };
  const result = await collectFutureSchedule(client, { date: '2026-11-28' });
  assert.deepEqual(requested.sort(), ['20261126','20261127','20261128','20261129','20261130','20261201','20261202','20261203','20261204']);
  assert.deepEqual(result.coverage.map(row => row.status), ['ok','ok','ok','ok','ok','unavailable','unavailable']);
  assert.equal(result.leagueCoverage.find(row => row.date === '2026-11-29').gameCount, 0);
  assert.equal(result.leagueCoverage.find(row => row.date === '2026-12-03').pendingCount, 2);
  assert.equal(result.observedAt, observedAt);
  assert.deepEqual(result.games.map(game => [game.id, game.away, game.date, game.leagueDate]), [
    ['100','GSW','2026-11-28','2026-11-27'], ['101','GSW','2026-12-03','2026-12-02'], ['102','GSW','2026-12-04','2026-12-03'],
  ]);
  assert.equal(result.restGames[0].id, '99');
  assert.equal(validateFutureSchedule(result), result);

  const dashboard = { schemaVersion: 1, timeZone: 'Asia/Taipei', generatedAt: observedAt,
    targetDates: ['2026-11-28','2026-11-29'], collection: { status: 'success' }, sources: [], games: [], injuries: [], forecasts: [] };
  assert.equal(validateDashboard(dashboard), dashboard);
  assert.equal(validateDashboard({ ...dashboard, futureSchedule: result }).targetDates.length, 2);
  const falseCoverage = structuredClone(result);
  falseCoverage.coverage[5].status = 'ok';
  assert.throws(() => validateDashboard({ ...dashboard, futureSchedule: falseCoverage }), /未來賽程格式/);
  const wrongZone = structuredClone(result);
  wrongZone.games[0].leagueDate = '2026-11-28';
  assert.throws(() => validateFutureSchedule(wrongZone), /未來賽程格式/);
});

test('timeouts, stale responses and malformed sources never establish empty-day coverage', async () => {
  const partial = await collectFutureSchedule({ get: async job => {
    if (job.id.endsWith('2026-11-27')) throw new Error('逾時');
    if (job.id.endsWith('2026-11-28')) return receipt([], { stale: true });
    if (job.id.endsWith('2026-11-29')) return { ...receipt([]), body: '{"events":[]}' };
    return receipt([]);
  } }, { date: '2026-11-28' });
  assert.deepEqual(partial.coverage.slice(0, 3).map(row => row.status), ['unavailable','unavailable','unavailable']);
  assert.equal(partial.coverage[3].status, 'ok');
  assert.equal(partial.games.length, 0);
  assert.doesNotThrow(() => validateFutureSchedule(partial));

  const unavailable = await collectFutureSchedule({ get: async () => ({ error: 'HTTP 503' }) }, { date: '2026-11-28' });
  assert.ok(unavailable.coverage.every(row => row.status === 'unavailable'));
  assert.equal(unavailable.observedAt, null);
  assert.doesNotThrow(() => validateFutureSchedule(unavailable));
});
