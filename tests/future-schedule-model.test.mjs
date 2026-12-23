import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFutureSchedule } from '../public/future-schedule-model.js';
import { teamPower } from '../public/team-power.js';

const now = Date.parse('2026-11-28T01:00:00Z');
const days = ['2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'];
const receipt = (date, status = 'ok') => ({ date, status });
const game = (id, startAt, leagueDate, away, home, status = 'scheduled') => ({
  id, startAt, leagueDate, away, home, status, league: 'NBA',
});
const schedule = (games = [], options = {}) => ({ futureSchedule: {
  source: 'https://www.espn.com/nba/schedule', observedAt: '2026-11-28T00:50:00Z',
  coverage: days.map(date => receipt(date)),
  leagueCoverage: ['2026-11-26', '2026-11-27', ...days].map(date => receipt(date)),
  games, ...options,
} });
const rowOf = (model, team) => model.rows.find(row => row.team === team);

test('seven Taipei dates, remaining today, no postponed or eighth-day games', () => {
  const data = schedule([
    game('before', '2026-11-28T00:30:00Z', '2026-11-27', 'BKN', 'MIA', 'final'),
    game('today', '2026-11-28T02:00:00Z', '2026-11-27', 'NYK', 'LAL'),
    game('last', '2026-12-04T15:59:59Z', '2026-12-04', 'NYK', 'MIA'),
    game('eighth', '2026-12-04T16:00:00Z', '2026-12-04', 'NYK', 'IND'),
    game('postponed', '2026-12-01T00:00:00Z', '2026-11-30', 'BKN', 'IND', 'postponed'),
  ]);
  const model = buildFutureSchedule(data, now);
  assert.deepEqual(model.days, days);
  assert.deepEqual(model.knownDays, days);
  assert.deepEqual(model.missingDays, []);
  assert.equal(model.status, 'ready');
  assert.equal(model.gamesCount, 2);
  assert.deepEqual(rowOf(model, 'NYK').games.map(game => [game.id, game.taipeiDate]), [['today', days[0]], ['last', days[6]]]);
  assert.equal(rowOf(model, 'NYK').awayGames, 2);
  assert.equal(rowOf(model, 'LAL').homeGames, 1);
  assert.equal(rowOf(model, 'BKN'), undefined);
});

test('rest follows NBA dates over Taipei midnight and carries scheduled games forward', () => {
  const data = schedule([
    game('first', '2026-11-28T23:00:00Z', '2026-11-28', 'NYK', 'LAL'),
    game('second', '2026-11-29T23:00:00Z', '2026-11-29', 'DEN', 'NYK'),
    game('third', '2026-12-02T00:00:00Z', '2026-12-01', 'NYK', 'MIA'),
  ], {restGames: [game('played', '2026-11-28T00:00:00Z', '2026-11-27', 'NYK', 'IND', 'final')]});
  const row = rowOf(buildFutureSchedule(data, now), 'NYK');
  assert.deepEqual(row.games.map(game => game.restDays), [0, 0, 1]);
  assert.deepEqual(row.games.map(game => game.b2b), [true, true, false]);
  assert.equal(row.backToBackCount, 2);
  assert.equal(row.restKnownCount, 3);
  assert.equal(row.minRestDays, 0);
});

test('missing coverage and unverified elapsed games produce unknown rest, including pending date totals', () => {
  const data = schedule([
    game('one', '2026-11-28T23:00:00Z', '2026-11-28', 'NYK', 'MIA'),
    game('two', '2026-12-01T23:00:00Z', '2026-12-01', 'NYK', 'MIA'),
  ], {
    restGames: [
      game('old', '2026-11-27T00:00:00Z', '2026-11-26', 'NYK', 'BKN', 'final'),
      game('unclear', '2026-11-28T00:00:00Z', '2026-11-27', 'NYK', 'LAL'),
    ],
    leagueCoverage: ['2026-11-26', '2026-11-27', ...days].map(date => date === '2026-11-30'
      ? {...receipt(date, 'unavailable'), pendingCount: 1} : receipt(date)),
    coverage: days.map(date => receipt(date, date === '2026-11-30' ? 'unavailable' : 'ok')),
  });
  const model = buildFutureSchedule(data, now);
  const row = rowOf(model, 'NYK');
  assert.deepEqual(row.games.map(game => game.restDays), [null, null]);
  assert.deepEqual(row.games.map(game => game.b2b), [null, null]);
  assert.equal(row.restKnownCount, 0);
  assert.equal(model.status, 'partial');
  assert.equal(model.undatedGamesCount, 1);
  assert.deepEqual(model.missingDays, ['2026-11-30']);
});

test('historical scoreboard receipts can establish the previous played game', () => {
  const source = 'https://www.espn.com/nba/scoreboard';
  const data = schedule([game('next', '2026-11-28T23:00:00Z', '2026-11-28', 'BKN', 'MIA')], {
    leagueCoverage: days.map(date => receipt(date)),
  });
  data.opponentAnalysis = {league:'NBA', status:'available',
    games: [{id:'prev', date:'2026-11-28T00:00:00Z', away:'BKN', home:'NYK', awayScore:99, homeScore:100}],
    sources: [{url:source, day:'2026-11-27', sha256:'a'.repeat(64), observedAt:'2026-11-28T00:59:00Z'}],
  };
  // Fetch time still belongs to the NBA 11/27 calendar day, so it cannot prove completeness.
  assert.equal(rowOf(buildFutureSchedule(data, now), 'BKN').games[0].restDays, null);
  data.opponentAnalysis.sources[0].observedAt = '2026-11-28T06:00:00Z';
  assert.equal(rowOf(buildFutureSchedule(data, Date.parse('2026-11-28T06:01:00Z')), 'BKN').games[0].restDays, 0);
});

test('opponent SRS uses existing calculation and unknown opponents do not enter the average', () => {
  const codes = ['ATL','BOS','BKN','CHA','CHI','CLE','DAL','DEN','DET','GSW','HOU','IND','LAC','LAL','MEM','MIA','MIL','MIN','NOP','NYK','OKC','ORL','PHI','PHX','POR','SAC','SAS','TOR','UTA','WAS'];
  const data = schedule([
    game('known', '2026-11-28T23:00:00Z', '2026-11-28', 'NYK', 'LAL'),
    game('unknown', '2026-11-29T23:00:00Z', '2026-11-29', 'NYK', 'UNK'),
  ]);
  data.leaderboards = {nba:{seasonYear:2027}};
  data.opponentAnalysis = {
    league:'NBA', status:'available', seasonYear:2027, observedAt:'2026-11-28T00:51:00Z',
    window:{startDate:'2026-10-29',endDate:'2026-11-27',days:30},
    games: codes.flatMap((home, index) => [7, 13, 16, 23].map(rotation => ({
      home, away:codes[(index + rotation) % codes.length], homeScore:100 + index, awayScore:98,
    }))),
    sources: [{url:'https://www.espn.com/nba/scoreboard',day:'2026-11-27'}],
  };
  const prior = teamPower(data, now).find(row => row.code === 'LAL');
  assert.ok(prior && Number.isFinite(prior.score));
  const model = buildFutureSchedule(data, now);
  const row = rowOf(model, 'NYK');
  assert.equal(row.opponentStrengthCount, 1);
  assert.equal(row.opponentStrength, prior.score);
  assert.deepEqual(row.games.map(game => game.opponentStrength), [prior.score, null]);
  assert.deepEqual(model.opponentStrengthWindow, data.opponentAnalysis.window);
  data.opponentAnalysis.stale = true;
  assert.equal(rowOf(buildFutureSchedule(data, now), 'NYK').opponentStrength, null);
});

test('old snapshots do not fake coverage and stale source is labeled without shifting window dates', () => {
  const missing = buildFutureSchedule({}, now);
  assert.equal(missing.status, 'unavailable');
  assert.deepEqual(missing.missingDays, days);
  const stale = buildFutureSchedule(schedule([], {observedAt:'2026-11-27T00:00:00Z'}), now);
  assert.equal(stale.status, 'ready');
  assert.equal(stale.stale, true);
  assert.equal(stale.gamesCount, 0);
  assert.equal(buildFutureSchedule(schedule([], {observedAt:'2026-11-29T00:00:00Z'}), now).status, 'unavailable');
});
