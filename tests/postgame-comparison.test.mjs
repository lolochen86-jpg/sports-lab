import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPostgameComparison } from '../public/postgame-comparison.js';

const sha = 'a'.repeat(64);
const startAt = '2026-11-12T00:00:00Z', generatedAt = '2026-11-11T18:00:00Z';
const finalAt = '2026-11-12T04:00:00Z', now = Date.parse('2026-12-09T10:00:00Z');
const event = {league: 'NBA', home: 'IND', away: 'WAS', startAt};
const final = {status: 'final', awayScore: 104, homeScore: 100};
const receipt = {...event, ...final, stale: false, sourceId: '123', observedAt: finalAt, provider: 'espn',
  sha256: sha, reference: 'https://www.espn.com/nba/game/_/gameId/123'};
const game = {...event, ...final, id: 'NBA-WAS-IND-20261112000000000', observations: [receipt]};
const common = {...event, gameId: game.id, homeWinProbability: 0.6, awayWinProbability: 0.4};
const drop = {...common, status: 'available', provider: 'The Drop Coverage', sourceUrl: 'https://thedropcoverage.com/data/games.json',
  sourceUpdatedAt: generatedAt, observedAt: '2026-11-11T19:00:00Z', sourceHash: sha, sourceEventId: '123',
  slateDate: '2026-11-11', expectedAway: 103, expectedHome: 106};
const box = 'https://www.boxscorelab.com/downloads/';
const teamModel = {...common, status: 'experimental', generatedAt, observedAt: '2026-11-11T17:59:30Z',
  historyThrough: '2026-11-10', historyCutoff: '2026-11-11',
  sourceReceipts: [{url: box + '2026-27-team-game-results.csv', sha256: sha, observedAt: generatedAt}]};
const elo = {...teamModel, model: 'nba-elo-dobson-v1', modelSource: 'https://github.com/nicidob/nba_elo',
  historicalDataSource: box, eloHome: 1500, eloAway: 1600, homeAdvantage: 100, scoreDataObservedAt: generatedAt,
  homeWinProbability: 0.5, awayWinProbability: 0.5};
const terms = ['home', 'away'].flatMap(side =>
  ['point_diff','efg','ast_to','ftr','offensive_rebounds','defensive_rebounds'].map(name =>
    ({name: side + '_' + name, team: event[side], featureValue: 0, coefficient: 1, product: 0})));
const nordberg = {...teamModel, model: 'nordberg-last10-logit-refit-v1', source: 'https://github.com/tylernordberg0/nba-game-predictor',
  dataSource: box, dataObservedAt: generatedAt, trainingCutoff: '2026-04-12',
  homeWinProbability: 0.5, awayWinProbability: 0.5, trace: {intercept: 0, linearScore: 0, terms}};
const espnScores = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=20261110';
const legacy = {...common, model: 'nba-recent-scores-baseline-v1', status: 'experimental', generatedAt, calibrated: false,
  historyHash: sha, historySources: [{url: espnScores, sha256: sha, observedAt: generatedAt}],
  expectedAway: 111.1, expectedHome: 107.5};
function compare(change = {}, snapshot = {}, asOf = now) {
  const g = {...game, ...change};
  return buildPostgameComparison(g, {games: [g], ...snapshot}, asOf);
}

test('compares each archived model against its own matchup, keeping published probabilities and scores distinct', () => {
  const result = compare({}, {
    retainedExternalPredictions: [drop], retainedEloForecasts: [elo],
    retainedNordbergForecasts: [nordberg], legacyResearchPredictions: [legacy]
  });
  assert.equal(result.status, 'final');
  assert.equal(result.winner, 'WAS');
  assert.equal(result.actualHomeMargin, -4);
  assert.equal(result.finalSources[0].url, receipt.reference);
  assert.equal(result.rows.length, 4);
  const byId = Object.fromEntries(result.rows.map(row => [row.id, row]));
  assert.deepEqual([byId.drop.generatedAt, byId.drop.observedAt], [drop.sourceUpdatedAt, drop.observedAt]);
  assert.deepEqual([byId.drop.pick, byId.drop.correct, byId.drop.marginError], ['IND', false, 7]);
  assert.equal(byId.legacy.marginError, 0.4);
  for (const row of [byId.elo, byId.nordberg]) {
    assert.deepEqual([row.pick, row.correct, row.expectedAway, row.expectedHome, row.marginError], [null, null, null, null, null]);
  }
});

test('reports final only with an attributable, timestamped score; excludes live events and other sports', () => {
  for (const status of ['scheduled', 'live', 'postponed']) assert.equal(compare({status}), null);
  assert.equal(compare({league: 'MLB'}), null);
  for (const change of [{homeScore: null}, {homeScore: '100'}, {homeScore: 104}, {awayScore: -1}, {comparison: 'conflict'},
    {comparison: 'stale_only'}, {observations: []}, {startAt: 'invalid'}]) assert.equal(compare(change).status, 'unverified');
  for (const change of [{stale:true}, {observedAt:startAt}, {observedAt:'2027-01-01'}, {sha256:'missing'},
    {startAt: '2026-11-12T01:00Z'}, {away: 'POR'}, {status: 'live'}]) {
    assert.equal(compare({observations:[{...receipt, ...change}]}).status, 'unverified');
  }
});

test('accepts consistent dated final receipts; conflicting source scores or ambiguous identities block grading', () => {
  const cbs = {...receipt, provider:'cbs', startAt:null, date:'2026-11-11', reference:'https://www.cbssports.com/nba/'};
  assert.equal(compare({observations:[receipt,cbs]}).finalSources.length, 2);
  assert.equal(compare({observations:[receipt,{...cbs, homeScore:101}]}).status, 'unverified');
  assert.equal(compare({}, {historicalGames:[{...game, homeScore:101}]}).status,'unverified');
  assert.equal(compare({}, {historicalGames:[{...game, home:'MIA'}]}).status,'unverified');
  assert.equal(compare({}, {historicalGames:[{...game, id:'other'}]}).status,'unverified');
  assert.equal(compare({observations:[cbs]}, {historicalGames:[{...game,id:'rematch',startAt:'2026-11-12T02:00Z'}]}).status,'unverified');
  assert.equal(compare({}, {historicalGames:[game]}).status,'final');
});

test('excludes mismatched, late, unsigned and stale external data as of issuance; missing prediction is not a miss', () => {
  for (const change of [{sourceUpdatedAt:startAt}, {observedAt:startAt}, {sourceEventId:'456'}, {gameId:'old-id'},
    {away:'IND',home:'WAS'}, {slateDate:'2026-11-12'}, {sourceHash:'bad'}, {sourceUrl:'https://example.com/'},
    {homeWinProbability:.8}, {homeWinProbability:null}, {sourceUpdatedAt:'2026-11-10T18:00:00Z'}]) {
    assert.deepEqual(compare({}, {retainedExternalPredictions:[{...drop,...change}]}).rows, []);
  }
  const r = compare({}, {externalPredictions:[drop], playerImpactScenarios:[elo], researchPredictions:[legacy]});
  assert.equal(r.status,'final');
  assert.deepEqual(r.rows, []);
});

test('selects the newest valid pregame publication; conflicting values at the same time and half picks remain ungraded', () => {
  const newer = {...drop,sourceUpdatedAt:'2026-11-11T21:00Z',observedAt:'2026-11-11T21:30Z',
    homeWinProbability:.2,awayWinProbability:.8,expectedHome:null,expectedAway:null};
  const later = {...drop,observedAt:finalAt};
  const r = compare({}, {retainedExternalPredictions:[newer,later,drop]}).rows[0];
  assert.deepEqual([r.pick,r.correct,r.marginError], ['WAS',true,null]);
  const tie = {...newer, homeWinProbability:.5, awayWinProbability:.5};
  assert.deepEqual(compare({}, {retainedExternalPredictions:[newer,tie,drop]}).rows, []);
  assert.equal(compare({}, {retainedExternalPredictions:[tie]}).rows[0].correct, null);
});

test('requires pre-tip model inputs, original formula and collection receipts, including for legacy forecasts', () => {
  for (const p of [{...elo, eloAway:1450}, {...elo, sourceReceipts:[]}, {...elo, scoreDataObservedAt:startAt},
    {...elo, historyThrough:'2026-11-11'}, {...elo, sourceReceipts:[{...elo.sourceReceipts[0], observedAt:'2026-10-01T00:00Z'}]}]) {
    assert.deepEqual(compare({}, {retainedEloForecasts:[p]}).rows, []);
  }
  assert.deepEqual(compare({}, {retainedNordbergForecasts:[{...nordberg,trace:{...nordberg.trace,terms:[]}}]}).rows, []);
  assert.deepEqual(compare({}, {legacyResearchPredictions:[{...legacy,generatedAt:startAt},
    {...legacy,historySources:[{...legacy.historySources[0],observedAt:finalAt}]}]}).rows, []);
});
