import test from 'node:test';
import assert from 'node:assert/strict';
import { createFutureGameIdentity } from '../public/future-game-identity.js';

const now = Date.parse('2026-12-03T00:00:00Z');
const startAt = '2026-12-03T01:00:00.000Z';
const matchup = { league: 'NBA', away: 'BKN', home: 'GSW', startAt };
const espn = { ...matchup, provider: 'espn', sourceId: '401910001', stale: false, observedAt: '2026-12-02T23:30:00Z' };
const espnUrl = id => `https://www.espn.com/nba/game/_/gameId/${id}`;
const future = { ...matchup, id: espn.sourceId, status: 'scheduled', reference: espnUrl(espn.sourceId) };
const game = { ...matchup, id: 'NBA-BKN-GSW-20261203010000000', status: 'scheduled', comparison: 'matched_websites', conflicts: [], observations: [espn] };

function fixture({ games = [game], historicalGames = [], schedule = {} } = {}) {
  return { games, historicalGames, futureSchedule: { provider: 'ESPN', observedAt: '2026-12-02T23:00:00Z', games: [future], ...schedule } };
}

const identity = options => createFutureGameIdentity(fixture(options), now);

test('bidirectional links tolerate known team aliases and equivalent timezone representations', () => {
  const old = { ...game, status: 'final', observations: [{ ...espn, status: 'final', away: 'BRK', home: 'GS', startAt: '2026-12-02T20:00:00-05:00' }] };
  const links = identity({ games: [], historicalGames: [old] });
  assert.equal(links.matchId(future.id), game.id);
  assert.deepEqual(links.futureGame(game.id), future);
  assert.equal(links.matchId('401910002'), null);
  assert.equal(links.futureGame('unknown'), null);
});

test('rejects a mismatching start, team alignment, league or source', () => {
  for (const patch of [
    { startAt: '2026-12-03T01:04:00Z' }, { home: 'BKN', away: 'GSW' }, { league: 'MLB' }, { home: 'not-a-team' },
    { id: '401910002', reference: espnUrl('401910002') }, { reference: 'https://elsewhere.test/' },
  ]) assert.equal(identity({ schedule: { games: [{ ...future, ...patch }] } }).matchId(future.id), null);
  for (const patch of [{ startAt: '2026-12-03T01:04:00Z' }, { away: 'LAL' }, { league: 'MLB' }, { provider: 'cbs' }]) {
    const links = identity({ games: [{ ...game, observations: [{ ...espn, ...patch }] }] });
    assert.equal(links.matchId(future.id), null);
  }
});

test('ambiguous internal IDs, provider IDs and exact matchup records fail closed', () => {
  const second = { ...game, id: 'another-game' };
  const newId = '401910002';
  const duplicateMatchup = { ...second, observations: [{ ...espn, sourceId: newId }] };
  for (const games of [
    [game, { ...second, id: game.id, league: 'MLB' }],
    [game, { ...second, startAt: '2026-12-03T01:04:00Z' }],
    [game, duplicateMatchup],
    [{ ...game, observations: [espn, espn] }],
    [{ ...game, observations: [espn, { ...espn, sourceId: newId }] }],
  ]) assert.equal(identity({ games }).matchId(future.id), null);
  for (const duplicate of [future, { ...future, id: newId, reference: espnUrl(newId) }]) {
    assert.equal(identity({ schedule: { games: [future, duplicate] } }).matchId(future.id), null);
  }
});

test('stale, future-dated and contradictory evidence does not make a link', () => {
  for (const schedule of [
    { observedAt: '2026-12-02T00:00:00Z' }, { observedAt: '2026-12-03T00:01:00Z' }, { stale: true }, { provider: 'CBS' },
  ]) assert.equal(identity({ schedule }).matchId(future.id), null);
  for (const patch of [
    { comparison: 'stale_only' }, { comparison: 'conflict' }, { status: 'conflict' }, { conflicts: ['status'] },
    { observations: [{ ...espn, stale: true }] }, { observations: [{ ...espn, stale: undefined }] },
    { observations: [{ ...espn, observedAt: '2026-12-03T00:01:00Z' }] }, { observations: [{ ...espn, observedAt: null }] },
  ]) assert.equal(identity({ games: [{ ...game, ...patch }] }).futureGame(game.id), null);
});
