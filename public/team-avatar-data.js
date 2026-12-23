import {selectEloPrediction} from './elo-prediction.js';
import {selectNordberg} from './nordberg-prediction.js';
import {selectPredictionDisplay} from './prediction-provider.js';
import {buildPostgameComparison} from './postgame-comparison.js';

const aliases = {
  NBA: {GS:'GSW', NO:'NOP', NY:'NYK', PHO:'PHX', SA:'SAS', UTAH:'UTA', WSH:'WAS'},
  MLB: {AZ:'ARI', OAK:'ATH', CHW:'CWS', KCR:'KC', SDP:'SD', SFG:'SF', TBR:'TB', WAS:'WSH', WSN:'WSH'},
};
export const teamCode = (code, league) => aliases[league]?.[code] ?? code;
const count = value => Number.isSafeInteger(value) && value >= 0;
const list = value => Array.isArray(value) ? value : [];
const day = new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'});

function seasonOf(game) {
  const years = new Set(list(game.observations).filter(o => o.league === game.league && o.away === game.away &&
    o.home === game.home && Number.isInteger(o.seasonYear)).map(o => o.seasonYear));
  if (years.size) return years.size === 1 ? [...years][0] : null;
  const date = new Date(game.startAt);
  const month = date.getUTCMonth() + 1, year = date.getUTCFullYear();
  if (game.league === 'MLB') return month >= 3 && month <= 11 ? year : null;
  return month >= 10 ? year + 1 : month <= 6 ? year : null;
}

function readStandings(snapshot, league, now) {
  const nba = league === 'NBA', table = nba ? snapshot.nbaConferenceStandings : snapshot.leaderboards?.standings;
  const year = Number(nba ? table?.seasonYear : table?.season);
  const observed = Date.parse(table?.observedAt);
  const byTeam = new Map();
  const mlbIds = new Map(list(snapshot.mlbRosterDatabase?.teams).map(t => [String(t.teamId), t.team]));
  const rows = nba ? list(table?.groups).flatMap(group => list(group.rows)) : list(table?.rows);
  if (Number.isInteger(year) && Number.isFinite(observed) && observed <= now) {
    for (const row of rows) {
      const code = teamCode(nba ? row.team : mlbIds.get(String(row.teamId)), league);
      if (!code || !count(row.wins) || !count(row.losses) || (!nba && Number(row.season) !== year)) continue;
      byTeam.set(code, byTeam.has(code) ? null : row);
    }
  }
  const records = [...byTeam.values()].filter(Boolean);
  const maxWins = records.length === 30 ? Math.max(...records.map(t => t.wins)) : null;
  return {byTeam, year, maxWins, observed, stale: table?.stale || now - observed > 86400000};
}

function chooseForecast(game, snapshot, now, comparison) {
  if (comparison) {
    for (const id of ['elo', 'nordberg', 'drop', 'legacy']) {
      const row = comparison?.rows.find(r => r.id === id);
      if (row) return {label:row.label, forecast:row};
    }
    return null;
  }
  const elo = selectEloPrediction(game,snapshot.eloForecasts,snapshot.retainedEloForecasts,now).prediction;
  if (elo) return {label:'球隊 Elo',forecast:elo};
  const recent = selectNordberg(game,snapshot.nordbergForecasts,snapshot.retainedNordbergForecasts,now).prediction;
  if (recent) return {label:'近 10 場模型',forecast:recent};
  const external = selectPredictionDisplay([game],snapshot.externalPredictions,[],game.league,now,snapshot.retainedExternalPredictions)[0]?.forecast;
  return external ? {label:'The Drop Coverage',forecast:external} : null;
}

export function createAvatarWallData(snapshot, league, now = Date.now()) {
  const standings = readStandings(snapshot, league, Number(now));
  return game => {
    const comparison = buildPostgameComparison(game,snapshot,now);
    const forecast = chooseForecast(game,snapshot,now,comparison);
    const seasonMatches = standings.year === seasonOf(game);
    function side(team, sideKey) {
      const row = seasonMatches ? standings.byTeam.get(teamCode(team, league)) : null;
      const wins = row?.wins ?? null, losses = row?.losses ?? null;
      const winProbability = forecast?.forecast[sideKey+'WinProbability'] ?? null;
      const expression = winProbability === null ? 'unknown' : Math.abs(winProbability - .5) < 1e-8 ? 'even' :
        winProbability > .5 ? 'favored' : 'underdog';
      return {code:team,wins,losses,heightFactor:row && wins+losses > 0 ? wins/(wins+losses) : null,
        buildFactor:row && standings.maxWins > 0 ? wins/standings.maxWins : null,expression,winProbability};
    }
    const away = side(game.away,'away'), home = side(game.home,'home');
    const haveRecord = away.wins !== null || home.wins !== null;
    return {away,home,modelLabel:forecast?.label ?? null,scoreDisputed:comparison?.status==='unverified',
      recordLabel:haveRecord ? '例行賽戰績截至 '+day.format(standings.observed)+(standings.stale?' · 舊資料':'') : '本季戰績待補'};
  };
}
