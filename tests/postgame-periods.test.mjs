import assert from 'node:assert/strict';
import {espnGames} from '../lib/providers.mjs';
import test from 'node:test';
import {loadPostgamePeriods} from '../public/postgame-periods.js';

// ESPN final 401909928, Utah at New Orleans, 2026-11-04 US Eastern.
function fixture() {
  const id = '401909928';
  const startAt = '2026-11-05T01:00Z';
  const receipt = {
    provider:'espn', league:'NBA', away:'UTA', home:'NOP', startAt, sourceId:id,
    reference:`https://www.espn.com/nba/game/_/gameId/${id}`,
  };
  const game = {
    league:'NBA', status:'final', startAt, away:'UTA', home:'NOP', awayScore:113, homeScore:120,
    comparison:'matched_websites', conflicts:[], observations:[receipt],
  };
  const status = {period:5, type:{name:'STATUS_FINAL', completed:true, state:'post'}};
  const side = (homeAway, abbreviation, score, values) => ({
    homeAway, team:{abbreviation}, score:String(score),
    linescores:values.map((value, i) => ({period:i + 1, value, displayValue:String(value)})),
  });
  const event = {
    id, status, date:startAt, competitions:[{
      id, date:startAt, status, competitors:[
        side('home', 'NO', 120, [24,18,28,34,16]),
        side('away', 'UTAH', 113, [24,13,43,24,9]),
      ],
    }],
  };
  return {game, doc:{leagues:[{slug:'nba'}], events:[event]}, event};
}

const now = () => Date.parse('2026-12-09T10:00:00Z');
const options = doc => ({now, fetcher:async () => ({ok:true, json:async () => doc})});

test('scheduled ESPN ingestion retains verified periods for offline viewing and rejects mismatched archived totals',async()=>{
  const {game,doc}=fixture();
  const [observation]=espnGames(JSON.stringify(doc),{league:'NBA'});
  assert.equal(observation.periods.length,5);
  const observedAt='2026-11-05T05:00:00Z';
  game.observations=[{...observation,provider:'espn',observedAt,stale:false}];
  let requests=0;
  const fetcher=async()=>{requests++;return {ok:false};};
  const result=await loadPostgamePeriods(game,{now,fetcher});
  assert.equal(result.periods[4].home,16);
  assert.equal(requests,0);
  delete game.observations[0].periods;
  const entry={...observation,observedAt,sourceUrl:observation.reference};
  const saved=await loadPostgamePeriods(game,{now,fetcher,archive:async()=>entry});
  assert.deepEqual(saved.periods,result.periods);
  const invalid=await loadPostgamePeriods({...game,awayScore:99},{now,fetcher,archive:async()=>entry});
  assert.equal(invalid.status,'unavailable');
  assert.equal(requests,1);
});

test('loads actual numbered periods including overtime for the verified NBA event and provides its source', async () => {
  const {game, doc} = fixture();
  doc.events[0].competitions[0].competitors[1].linescores.reverse();
  let url;
  const result = await loadPostgamePeriods(game, {
    now, fetcher:async (requested, options) => {
      url = requested;
      assert.equal(options.credentials, 'omit');
      assert.ok(options.signal instanceof AbortSignal);
      return {ok:true, json:async () => doc};
    },
  });
  assert.equal(url, 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=20261104');
  assert.equal(result.sourceUrl, game.observations[0].reference);
  assert.equal(result.observedAt, new Date(now()).toISOString());
  assert.equal(result.status, 'available');
  assert.deepEqual(result.periods.map(p => [p.period, p.away, p.home]), [
    [1,24,24], [2,13,18], [3,43,28], [4,24,34], [5,9,16],
  ]);
});

test('suppresses game details before a reliable final or valid source identity is available', async () => {
  for (const change of [
    game => {game.status = 'live';},
    game => {game.homeScore = null;},
    game => {game.awayScore = game.homeScore;},
    game => {game.conflicts = ['score'];},
    game => {game.comparison = 'stale_only';},
    game => {game.observations.push({...game.observations[0]});},
    game => {game.observations[0].startAt = '2026-11-06T01:00Z';},
    game => {game.observations[0].away = 'BOS';},
    game => {game.observations[0].reference = 'https://example.org/';},
    game => {game.observations = {};},
  ]) {
    const {game} = fixture();
    change(game);
    let requested = false;
    const result = await loadPostgamePeriods(game, {now, fetcher:() => {requested = true;}});
    assert.equal(result.status, 'unavailable');
    assert.equal(requested, false);
  }
});

test('never renders a partial chart or zero-fills gaps when the remote scoreboard does not reconcile', async () => {
  for (const change of [
    ({doc}) => {doc.leagues[0].slug = 'wnba';},
    ({doc,event}) => {doc.events.push(event);},
    ({event}) => {event.id = '1';},
    ({event}) => {event.competitions[0].id = '1';},
    ({event}) => {event.status.type.completed = false;},
    ({event}) => {event.competitions[0].date = '2026-11-05T03:00Z';},
    ({event}) => {event.competitions[0].competitors[0].homeAway = 'away';},
    ({event}) => {event.competitions[0].competitors[0].team.abbreviation = 'LAL';},
    ({event}) => {event.competitions[0].competitors[0].score = '121';},
    ({event}) => {event.competitions[0].competitors[0].linescores[0].value = null;},
    ({event}) => {event.competitions[0].competitors[0].linescores[0].displayValue = '0';},
    ({event}) => {event.competitions[0].competitors[0].linescores[0].period = 2;},
    ({event}) => {event.competitions[0].competitors[1].linescores.pop();},
    ({event}) => {event.competitions[0].status.period = 4;},
    ({event}) => {
      const lines = event.competitions[0].competitors[0].linescores;
      Object.assign(lines[3], {value:35,displayValue:'35'});
      Object.assign(lines[4], {value:15,displayValue:'15'}); // Q4 no longer ends tied.
    },
  ]) {
    const input = fixture();
    change(input);
    const result = await loadPostgamePeriods(input.game, options(input.doc));
    assert.equal(result.status, 'unavailable');
    assert.equal(result.periods, undefined);
  }
});

test('accepts regulation finals and preserves an actual zero-scoring period', async () => {
  const {game, doc, event} = fixture();
  const match = event.competitions[0];
  match.status.period = 4;
  for (const s of match.competitors) s.linescores.pop();
  Object.assign(match.competitors[0].linescores[0], {value:0, displayValue:'0'});
  game.homeScore = 80;
  game.awayScore = 104;
  match.competitors[0].score = '80';
  match.competitors[1].score = '104';
  const result = await loadPostgamePeriods(game, options(doc));
  assert.equal(result.status, 'available');
  assert.equal(result.periods.length, 4);
  assert.equal(result.periods[0].home, 0);
});

test('failed ESPN reads leave the final available to the caller with no period data', async () => {
  const {game} = fixture();
  const error = await loadPostgamePeriods(game, {now, fetcher:async () => {throw new Error('timeout');}});
  const http = await loadPostgamePeriods(game, {now, fetcher:async () => ({ok:false})});
  for (const result of [error, http]) {
    assert.equal(result.status, 'unavailable');
    assert.equal(result.periods, undefined);
  }
});
