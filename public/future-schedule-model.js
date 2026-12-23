import { teamPower } from './team-power.js';
import { taipeiDay } from './today-predictions.js';

const dayMs = 86_400_000;
const scheduleStatuses = new Set(['scheduled', 'live', 'final']);
const nbaDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
});

function calendarDate(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const ms = Date.parse(`${date}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === date;
}

function addDay(date, amount) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + amount * dayMs).toISOString().slice(0, 10);
}

function coveredDates(receipts, asOf) {
  return new Set((receipts ?? []).filter(receipt => {
    if (receipt?.status !== 'ok' || !calendarDate(receipt.date)) return false;
    if (!receipt.observedAt) return true;
    const observed = Date.parse(receipt.observedAt);
    return Number.isFinite(observed) && observed <= asOf;
  }).map(receipt => receipt.date));
}

function sourceGame(row) {
  if (!row || row.league !== 'NBA' || !row.id || !row.away || !row.home || row.away === row.home ||
      !calendarDate(row.leagueDate) || !scheduleStatuses.has(row.status)) return null;
  const tip = Date.parse(row.startAt);
  return { ...row, id: String(row.id), tip, taipeiDate: row.timeKnown !== false && Number.isFinite(tip) ? taipeiDay(tip) : null };
}

function historyGames(analysis, coverage, unavailable, now) {
  if (!['available', 'stale'].includes(analysis?.status) || analysis.league !== 'NBA') return [];
  // Only known regular-season results, tied to their verified scoreboard date.
  // Farther-back receipts bridge a bye or break without inventing a previous game.
  const days = new Map();
  for (const receipt of analysis.sources ?? []) {
    if (!calendarDate(receipt?.day) || !receipt.url || !/^[a-f0-9]{64}$/i.test(receipt.sha256 ?? '')) continue;
    const observed = Date.parse(receipt.observedAt);
    if (Number.isFinite(observed) && observed <= now) {
      days.set(receipt.day, observed);
      // A fetched current-day scoreboard is not proof that the whole day was played.
      if (receipt.day < nbaDate.format(observed) && !unavailable.has(receipt.day)) coverage.add(receipt.day);
    }
  }
  return (analysis.games ?? []).flatMap(game => {
    const tip = Date.parse(game.date);
    if (!Number.isFinite(tip) || tip >= now) return [];
    const leagueDate = nbaDate.format(tip);
    if (!(tip < days.get(leagueDate))) return [];
    const row = sourceGame({ ...game, league: 'NBA', status: 'final', leagueDate, startAt: game.date });
    return row ? [row] : [];
  });
}

function restDays(previous, game, covered, now) {
  if (!previous || (previous.status === 'scheduled' && (!Number.isFinite(previous.tip) || previous.tip < now))) return null;
  if (previous.leagueDate >= game.leagueDate) return null;
  const gap = (Date.parse(game.leagueDate) - Date.parse(previous.leagueDate)) / dayMs;
  for (let offset = 0; offset <= gap; offset++) {
    if (!covered.has(addDay(previous.leagueDate, offset))) return null;
  }
  return gap - 1;
}

export function buildFutureSchedule(snapshot, now = Date.now()) {
  const currentTime = Number(now);
  const today = taipeiDay(currentTime);
  const days = today ? Array.from({ length: 7 }, (_, i) => addDay(today, i)) : [];
  const source = snapshot?.futureSchedule;
  const observed = Date.parse(source?.observedAt);
  const usable = Number.isFinite(observed) && observed <= currentTime;
  const taipeiCoverage = usable ? coveredDates(source.coverage, currentTime) : new Set();
  const knownDays = days.filter(date => taipeiCoverage.has(date));
  const missingDays = days.filter(date => !taipeiCoverage.has(date));
  const stale = usable && (source.stale === true || currentTime - observed >= dayMs);
  const base = {
    days, startDate: days[0] ?? null, endDate: days.at(-1) ?? null, knownDays, missingDays, stale,
    source: source?.source ?? null, observedAt: usable ? source.observedAt : null,
    status: 'unavailable', gamesCount: 0, undatedGamesCount: 0,
    opponentStrengthSource: null, opponentStrengthObservedAt: null, opponentStrengthWindow: null, rows: [],
  };
  if (!usable || !today) return base;

  const byId = new Map();
  const coverage = coveredDates(source.leagueCoverage, currentTime);
  const sourceRows = [...(source.restGames ?? []), ...(source.games ?? [])].map(sourceGame).filter(Boolean);
  const unavailable = new Set((source.leagueCoverage ?? []).filter(receipt => receipt?.status !== 'ok').map(receipt => receipt?.date));
  const active = new Set(days);
  const displayed = game => game.status === 'scheduled' && game.tip > currentTime && active.has(game.taipeiDate);
  const historical = snapshot.opponentAnalysis;
  for (const game of sourceRows) byId.set(game.id, game);
  for (const game of historyGames(historical, coverage, unavailable, currentTime)) {
    const first = byId.get(game.id);
    if (!first || (first.tip === game.tip && first.home === game.home && first.away === game.away && !displayed(first))) {
      byId.set(game.id, game);
    }
  }

  const timeline = [...byId.values()].sort((a, b) => a.leagueDate.localeCompare(b.leagueDate) ||
    (Number.isFinite(a.tip) ? a.tip : 0) - (Number.isFinite(b.tip) ? b.tip : 0) || a.id.localeCompare(b.id));
  const power = new Map(teamPower(snapshot, currentTime).map(row => [row.code, row.score]));
  const previous = new Map();
  const teams = new Map();
  const gamesCount = timeline.filter(displayed).length;
  const minimumLeagueDate = nbaDate.format(Date.parse(`${today}T00:00:00+08:00`));
  const maximumLeagueDate = nbaDate.format(Date.parse(`${days.at(-1)}T23:59:59+08:00`));
  const relevantLeagueDate = date => date >= minimumLeagueDate && date <= maximumLeagueDate;
  const undatedGamesCount = (source.leagueCoverage ?? []).reduce((sum, receipt) =>
    sum + (relevantLeagueDate(receipt?.date) && Number.isSafeInteger(receipt.pendingCount) && receipt.pendingCount > 0 ? receipt.pendingCount : 0), 0);

  for (const game of timeline) {
    for (const [code, opponent, home] of [[game.away, game.home, false], [game.home, game.away, true]]) {
      if (displayed(game)) {
        const games = teams.get(code) ?? [];
        const rest = restDays(previous.get(code), game, coverage, currentTime);
        games.push({ id: game.id, opponent, home, taipeiDate: game.taipeiDate, leagueDate: game.leagueDate,
          startAt: game.startAt, status: game.status, reference: game.reference ?? null, neutralSite: game.neutralSite === true,
          opponentStrength: power.get(opponent) ?? null, restDays: rest, b2b: rest === null ? null : rest === 0 });
        teams.set(code, games);
      }
      previous.set(code, game);
    }
  }

  const rows = [...teams].map(([team, games]) => {
    const strengths = games.map(game => game.opponentStrength).filter(Number.isFinite);
    const rest = games.map(game => game.restDays).filter(Number.isFinite);
    const homeGames = games.filter(game => game.home).length;
    return {
      team, games, gamesCount: games.length, homeGames, awayGames: games.length - homeGames,
      opponentStrength: strengths.length ? strengths.reduce((sum, score) => sum + score, 0) / strengths.length : null,
      opponentStrengthCount: strengths.length, restKnownCount: rest.length,
      backToBackCount: rest.filter(days => days === 0).length, minRestDays: rest.length ? Math.min(...rest) : null,
    };
  }).sort((a, b) => a.team.localeCompare(b.team));

  return {
    ...base, gamesCount, undatedGamesCount, rows,
    status: missingDays.length || undatedGamesCount ? (knownDays.length || gamesCount || undatedGamesCount ? 'partial' : 'unavailable') : 'ready',
    opponentStrengthSource: power.size ? historical.sources?.at(-1)?.url ?? null : null,
    opponentStrengthObservedAt: power.size ? historical.observedAt : null,
    opponentStrengthWindow: power.size ? historical.window ?? null : null,
  };
}
