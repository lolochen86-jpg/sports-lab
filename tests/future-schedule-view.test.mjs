import assert from 'node:assert/strict';
import test from 'node:test';
import {renderFutureSchedule} from '../public/future-schedule-view.js';

const names = {LAL: '湖人', BOS: '塞爾提克', PHI: '76 人'};
const model = {
  status: 'ready', startDate: '2026-12-03', endDate: '2026-12-09', gamesCount: 2,
  rows: [
    {
      team:'LAL', gamesCount: 2, opponentStrength: 5, opponentStrengthCount: 2, minRestDays: 0, restKnownCount: 2, backToBackCount: 1,
      games: [
        {opponent:'BOS', home: true, opponentStrength: 8, b2b: true, restDays: 0},
        {opponent:'PHI', home: false, opponentStrength: 2, b2b: false, restDays: 1},
      ],
    },
    {team:'BOS', gamesCount: 1, opponentStrength: 3, opponentStrengthCount: 1, minRestDays: null, restKnownCount: 0, backToBackCount: 0,
      games:[{opponent:'LAL', home: false, opponentStrength: 3, b2b: null, restDays: null}]},
  ],
};

function view(state) {
  return renderFutureSchedule(model, {state, teamName: code => names[code], teamSearchName: code => code === 'LAL' ? '洛杉磯湖人' : names[code]});
}

test('team search finds the team by short name, full name or abbreviation', () => {
  for (const query of ['湖人', '洛杉磯湖人', 'lal', ' ＬＡＬ ']) {
    const html = view({query});
    assert.match(html, /data-future-team="LAL"/);
    assert.doesNotMatch(html, /data-future-team="BOS"/);
    assert.match(html, /role="status">1 隊/);
  }
  const noTeam = view({query:'PHI'});
  assert.doesNotMatch(noTeam, /data-future-team=/);
  assert.match(noTeam, /沒有符合條件的已核對賽程/);
});

test('the back-to-back filter counts only confirmed matches, with the selected team still expanded', () => {
  const html = view({query:'湖人', backToBackOnly:true, sort:'games', openTeams:new Set(['LAL'])});
  assert.match(html, /data-future-b2b aria-pressed="true"/);
  assert.match(html, /data-future-team="LAL" open/);
  assert.match(html, /data-future-sort="games" aria-pressed="true"/);
  assert.match(html, /data-active="true">\s*<strong>1<\/strong><small>場次/);
  assert.match(html, /<strong>\+8\.0<\/strong><small>對手 SRS/);
  assert.match(html, /future-rest future-b2b">背靠背/);
  assert.doesNotMatch(html, /76 人/);
  assert.doesNotMatch(view({query:'BOS', backToBackOnly:true}), /data-future-team=/);
});

test('daily chart counts a matchup once and distinguishes empty dates from unverified dates', () => {
  const first = '2026-12-03';
  const second = '2026-12-04';
  const third = '2026-12-05';
  const dated = {
    ...model,
    days: [first, second, third],
    knownDays: [first, second],
    missingDays: [third],
    rows: model.rows.map(row => ({
      ...row, games: row.games.map((game, index) => ({
        ...game, id: String(index + 1), taipeiDate: index ? third : first,
      })),
    })),
  };
  const html = renderFutureSchedule(dated, {state: {date: third}});
  assert.match(html, /aria-label="2026-12-03 今天 1 場"/);
  assert.match(html, /aria-label="2026-12-04 [^"]+ 0 場"/);
  assert.match(html, /aria-label="2026-12-05 [^"]+ 1 場，部分待核對"/);
  assert.match(html, /data-future-day="2026-12-05" data-covered="false"\s+aria-pressed="true"/);
  assert.match(html, /data-future-team="LAL"/);
  assert.doesNotMatch(html, /data-future-team="BOS"/);
  assert.match(html, /<strong>\+2\.0<\/strong><small>對手 SRS/);
  assert.match(html, /<strong>1 天<\/strong><small>最短休息/);
  assert.doesNotMatch(renderFutureSchedule(dated, {state: {date: third, backToBackOnly: true}}), /data-future-team=/);
  const unknown = renderFutureSchedule({...dated, rows: dated.rows.slice(1)}, {state: {date: third}});
  assert.match(unknown, /aria-label="2026-12-05 [^"]+ 待核對"/);
  assert.match(unknown, /這一天的賽程待核對/);
});
