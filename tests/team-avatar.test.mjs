import test from 'node:test';
import assert from 'node:assert/strict';
import {createAvatarWallData} from '../public/team-avatar-data.js';
import {renderAvatarMatch} from '../public/avatar-match-wall.js';
import {renderTeamAvatar} from '../public/team-avatar.js';

const now = Date.parse('2026-12-14T08:00Z');
const tip = '2026-12-15T00:00Z';
const game = {league:'NBA',away:'GS',home:'BOS',startAt:tip,status:'scheduled',id:'match-1'};
const other = Array.from({length:28},(_,i)=>({team:'T'+i,wins:12,losses:10}));
const rows = [{team:'GSW',wins:8,losses:2},{team:'BOS',wins:10,losses:10},...other];
const observedAt = '2026-12-14T07:00Z';
function standings(rows) { return {nbaConferenceStandings:{seasonYear:2027,observedAt,groups:[{rows}]}}; }
const opts = {awayName:'勇士',homeName:'塞爾提克',timeLabel:'08:00',statusLabel:'未開賽',linkHref:'#game/match-1'};

test('height reflects win percentage while build reflects wins across the entire league',()=>{
  const match=createAvatarWallData(standings(rows),'NBA',now)(game);
  assert.equal(match.away.heightFactor,.8);
  assert.equal(match.home.heightFactor,.5);
  assert.equal(match.away.buildFactor,8/12);
  assert.equal(match.home.buildFactor,10/12);
  assert.equal(match.away.expression,'unknown');
  assert.match(match.recordLabel,/2026\/12\/14/);
});

test('historical matchup cannot inherit a different season or ambiguous club total',()=>{
  const match=createAvatarWallData(standings(rows),'NBA',now)({...game,startAt:'2025-12-14T10:00Z'});
  assert.equal(match.away.wins,null);
  const invalid=createAvatarWallData(standings([...rows,rows[0]]),'NBA',now)(game);
  assert.equal(invalid.away.wins,null);
  assert.equal(invalid.home.buildFactor,null);
  const zero=createAvatarWallData(standings([{team:'BOS',wins:0,losses:0}]),'NBA',now)(game);
  assert.equal(zero.home.wins,0);
  assert.equal(zero.home.heightFactor,null);
});

test('MLB matches official team IDs and aliases, and renders baseball uniforms',()=>{
  const snapshot={mlbRosterDatabase:{teams:[{team:'AZ',teamId:109},{team:'SD',teamId:135}]},
    leaderboards:{standings:{observedAt,season:'2026',rows:[{teamId:109,wins:8,losses:4,season:2026},{teamId:135,wins:3,losses:7,season:2026}]}}};
  const g={...game,league:'MLB',away:'ARI',home:'SDP',startAt:'2026-09-15T18:00Z'};
  const m=createAvatarWallData(snapshot,'MLB',now)(g);
  assert.equal(m.away.heightFactor,8/12);
  assert.equal(m.home.wins,3);
  assert.equal(m.home.buildFactor,null);
  assert.equal(m.away.expression,'unknown');
  const html=renderAvatarMatch(g,m,opts);
  assert.equal((html.match(/class="team-avatar"/g)??[]).length,2);
  assert.notEqual(renderTeamAvatar({league:'MLB',code:'BOS'}),renderTeamAvatar({league:'NBA',code:'BOS'}));
});

test('expressions use pregame odds, support an even matchup and never infer a pick from the final',()=>{
  const forecast={league:'NBA',gameId:game.id,model:'nba-elo-dobson-v1',status:'experimental',
    modelSource:'https://github.com/nicidob/nba_elo',historicalDataSource:'https://www.boxscorelab.com/downloads/',
    observedAt,generatedAt:observedAt,startAt:tip,historyThrough:'2026-12-12',away:'GS',home:'BOS',
    eloAway:1500,eloHome:1500,homeAdvantage:0,awayWinProbability:.5,homeWinProbability:.5};
  const data={...standings(rows),eloForecasts:[forecast]};
  const model=createAvatarWallData(data,'NBA',now);
  assert.equal(model(game).away.expression,'even');
  const final={...game,status:'final',awayScore:109,homeScore:98};
  const unarchived=createAvatarWallData(data,'NBA',Date.parse(tip)+86400000)(final);
  assert.equal(unarchived.home.expression,'unknown');
  assert.equal(unarchived.away.expression,'unknown');
  const html=renderAvatarMatch({...final,comparison:'conflict'},unarchived,opts);
  assert.doesNotMatch(html,/class="arena-score"/);
  assert.doesNotMatch(renderAvatarMatch(game,model(game),{...opts,linkHref:null}),/class="arena-link"/);
});
