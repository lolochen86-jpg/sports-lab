import { pool } from './fetch.mjs';
import { shiftDate, taipeiDate, team } from './providers.mjs';
import { NBA_ROSTER_TEAMS } from './rosters.mjs';

const source = 'https://www.espn.com/nba/schedule';
const scoreboard = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=';
const easternFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
});
const easternDate = date => easternFormatter.format(new Date(date));
const teamCodes = new Set(NBA_ROSTER_TEAMS.map(code => team(code)));
const gameStates = new Set(['scheduled', 'live', 'final', 'postponed']);
const days = (start, count) => Array.from({ length: count }, (_, i) => shiftDate(start, i));
const scoreboardUrl = date => scoreboard + date.replaceAll('-', '');

function easternDatesForTaipeiDay(date) {
  return [easternDate(`${date}T00:00:00+08:00`), easternDate(`${date}T23:59:59+08:00`)];
}

function parseGame(event, leagueDate) {
  const competition = event?.competitions?.[0];
  const type = competition?.status?.type ?? event?.status?.type;
  if (String(type?.name ?? '').includes('CANCEL')) return false;

  const id = String(event?.id ?? '');
  const start = Date.parse(event?.date);
  const away = team(competition?.competitors?.find(row => row.homeAway === 'away')?.team?.abbreviation ?? '');
  const home = team(competition?.competitors?.find(row => row.homeAway === 'home')?.team?.abbreviation ?? '');
  if (!/^\d+$/.test(id) || !Number.isFinite(start) || easternDate(start) !== leagueDate ||
      competition?.timeValid === false || !teamCodes.has(away) || !teamCodes.has(home) || away === home) return null;

  const status = String(type?.name ?? '').includes('POSTPON') ? 'postponed'
    : type?.completed ? 'final'
    : type?.state === 'in' ? 'live'
    : type?.state === 'pre' ? 'scheduled' : null;
  if (!status) return null;
  return {
    id, league: 'NBA', away, home, startAt: new Date(start).toISOString(),
    date: taipeiDate(start), leagueDate, status, reference: `https://www.espn.com/nba/game/_/gameId/${id}`,
    neutralSite: typeof competition.neutralSite === 'boolean' ? competition.neutralSite : null,
  };
}

function extractDay(body, date) {
  const data = JSON.parse(body);
  if (!data.leagues?.some?.(league => league?.abbreviation === 'NBA') || !Array.isArray(data.events)) {
    throw new Error('ESPN 賽程欄位無法驗證');
  }
  const games = new Map();
  const repeated = new Set();
  let pendingCount = 0;
  for (const event of data.events) {
    const game = parseGame(event, date);
    if (game === false) continue;
    if (game && !games.has(game.id) && !repeated.has(game.id)) {
      games.set(game.id, game);
    } else {
      pendingCount++;
      if (game) {
        games.delete(game.id);
        repeated.add(game.id);
      }
    }
  }
  return { games: [...games.values()], pendingCount };
}

async function collectEasternDay(client, date) {
  const url = scoreboardUrl(date);
  const receipt = { date, source: url, status: 'unavailable', observedAt: null, sha256: null, pendingCount: 0, gameCount: 0 };
  try {
    const response = await client.get({ id: `espn-NBA-${date}`, provider: 'espn', url, ttlMs: 180_000 });
    receipt.observedAt = Number.isFinite(Date.parse(response.observedAt)) ? response.observedAt : null;
    receipt.sha256 = response.sha256 ?? null;
    if (response.stale || !response.body || !receipt.observedAt) throw new Error(response.error ?? '賽程來源未取得');
    const { games, pendingCount } = extractDay(response.body, date);
    receipt.gameCount = games.length;
    receipt.pendingCount = pendingCount;
    if (pendingCount) receipt.reason = `${pendingCount} 場開賽時間、球隊或狀態待確認`;
    else receipt.status = 'ok';
    return { receipt, games };
  } catch (error) {
    receipt.reason = error.message;
    return { receipt, games: [] };
  }
}

export async function collectFutureSchedule(client, { date = taipeiDate(new Date()) } = {}) {
  const taipeiDays = days(date, 7);
  const endDate = taipeiDays.at(-1);
  const [first] = easternDatesForTaipeiDay(date);
  const dayRequests = await pool(days(shiftDate(first, -1), 9), day => collectEasternDay(client, day), 4);
  const byDate = new Map(dayRequests.map(({ receipt }) => [receipt.date, receipt]));
  const coverage = taipeiDays.map(date => ({
    date,
    status: easternDatesForTaipeiDay(date).every(day => byDate.get(day)?.status === 'ok') ? 'ok' : 'unavailable',
  }));
  const games = [];
  const restGames = [];
  for (const game of dayRequests.flatMap(day => day.games).sort((a, b) => a.startAt.localeCompare(b.startAt))) {
    if (game.date < date) restGames.push(game);
    else if (game.date <= endDate) games.push(game);
  }
  const leagueCoverage = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  const observedAt = leagueCoverage.filter(row => row.status === 'ok' || row.gameCount > 0)
    .map(row => row.observedAt).sort()[0] ?? null;
  return { provider: 'ESPN', source, observedAt, startDate: date, endDate, coverage, leagueCoverage, games, restGames };
}

export function validateFutureSchedule(value) {
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  const coverageStatus = new Set(['ok', 'unavailable']);
  const error = () => new Error('未來賽程格式、日期或球隊不符');
  if (!value || value.provider !== 'ESPN' || value.source !== source || !datePattern.test(value.startDate ?? '') ||
      !Number.isFinite(Date.parse(value.startDate)) || value.endDate !== shiftDate(value.startDate, 6) ||
      !(value.observedAt === null || Number.isFinite(Date.parse(value.observedAt))) || !Array.isArray(value.coverage) ||
      value.coverage.length !== 7 || !Array.isArray(value.leagueCoverage) || value.leagueCoverage.length !== 9 ||
      !Array.isArray(value.games) || !Array.isArray(value.restGames)) throw error();

  const [first] = easternDatesForTaipeiDay(value.startDate);
  const expectedLeagueDates = days(shiftDate(first, -1), 9);
  const verified = new Set();
  const timestamps = [];
  for (const [i, row] of value.leagueCoverage.entries()) {
    if (row?.date !== expectedLeagueDates[i] || row.source !== scoreboardUrl(row.date) || !coverageStatus.has(row.status) ||
        !Number.isInteger(row.gameCount) || row.gameCount < 0 || !Number.isInteger(row.pendingCount) || row.pendingCount < 0 ||
        ((row.status === 'ok' || row.gameCount > 0) && (!Number.isFinite(Date.parse(row.observedAt)) || !/^[a-f0-9]{64}$/.test(row.sha256 ?? ''))) ||
        (row.status === 'ok' && row.pendingCount !== 0)) throw error();
    if (row.status === 'ok') verified.add(row.date);
    if (row.status === 'ok' || row.gameCount > 0) timestamps.push(row.observedAt);
  }
  if (value.observedAt !== (timestamps.sort()[0] ?? null)) throw error();
  const actualDateStatuses = value.coverage.map((row, i) => {
    const date = shiftDate(value.startDate, i);
    return row?.date === date && row.status === (easternDatesForTaipeiDay(date).every(day => verified.has(day)) ? 'ok' : 'unavailable');
  });
  if (actualDateStatuses.includes(false)) throw error();

  const seen = new Set();
  for (const [results, rest] of [[value.games, false], [value.restGames, true]]) {
    for (const game of results) {
      if (!game || !/^\d+$/.test(game.id) || seen.has(game.id) || game.league !== 'NBA' ||
          !Number.isFinite(Date.parse(game.startAt)) || game.date !== taipeiDate(game.startAt) ||
          game.leagueDate !== easternDate(game.startAt) || !expectedLeagueDates.includes(game.leagueDate) ||
          !teamCodes.has(game.away) || !teamCodes.has(game.home) || game.away === game.home || !gameStates.has(game.status) ||
          game.reference !== `https://www.espn.com/nba/game/_/gameId/${game.id}` ||
          !(game.neutralSite == null || typeof game.neutralSite === 'boolean') ||
          (rest ? game.date >= value.startDate : game.date < value.startDate || game.date > value.endDate)) throw error();
      seen.add(game.id);
    }
  }
  return value;
}
