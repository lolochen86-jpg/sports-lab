import { teams } from './localization.js';

const maxScheduleAgeMs = 86_400_000;
const retiredCodes = { BRK: 'BKN', CHO: 'CHA' };
const rows = value => Array.isArray(value) ? value : [];
const espnId = value => /^\d+$/.test(String(value ?? '')) ? String(value) : null;

function nbaTeam(code) {
  const abbr = typeof code === 'string' ? code.trim().toUpperCase() : '';
  return teams.NBA[retiredCodes[abbr] ?? abbr]?.en;
}

function matchup(game) {
  if (game?.league !== 'NBA') return null;
  const home = nbaTeam(game.home);
  const away = nbaTeam(game.away);
  const start = Date.parse(game.startAt);
  return home && away && home !== away && Number.isFinite(start) ? `${start}|${away}|${home}` : null;
}

function markUnique(index, key, value) {
  if (key) index.set(key, index.has(key) ? null : value);
}

export function createFutureGameIdentity(snapshot, now = Date.now()) {
  const matches = new Map();
  const futureGames = new Map();
  const result = {
    matchId: futureId => matches.get(espnId(futureId)) ?? null,
    futureGame: matchId => futureGames.get(matchId) ?? null,
  };
  const schedule = snapshot?.futureSchedule;
  const observed = Date.parse(schedule?.observedAt);
  if (schedule?.provider !== 'ESPN' || schedule.stale || !Number.isFinite(observed) ||
      !Number.isFinite(now) || observed > now || now - observed >= maxScheduleAgeMs) return result;

  const byCoreId = new Map();
  const byCoreMatchup = new Map();
  const byEspnId = new Map();
  for (const game of [...rows(snapshot.games), ...rows(snapshot.historicalGames)]) {
    if (typeof game?.id !== 'string' || !game.id.trim()) continue;
    markUnique(byCoreId, game.id, game);
    if (game.league !== 'NBA') continue;
    markUnique(byCoreMatchup, matchup(game), game);
    for (const receipt of rows(game.observations).filter(o => o?.provider === 'espn')) {
      markUnique(byEspnId, espnId(receipt.sourceId), { game, receipt });
    }
  }

  const byFutureId = new Map();
  const byFutureMatchup = new Map();
  for (const future of rows(schedule.games)) {
    markUnique(byFutureId, espnId(future?.id), future);
    markUnique(byFutureMatchup, matchup(future), future);
  }
  for (const [id, future] of byFutureId) {
    const pair = byEspnId.get(id);
    const key = matchup(future);
    if (!pair || !key || byFutureMatchup.get(key) !== future ||
        future.reference !== `https://www.espn.com/nba/game/_/gameId/${id}`) continue;
    const { game, receipt } = pair;
    const receiptTime = Date.parse(receipt.observedAt);
    if (byCoreId.get(game.id) !== game || byCoreMatchup.get(key) !== game ||
        game.status === 'conflict' || ['conflict', 'stale_only'].includes(game.comparison) || rows(game.conflicts).length ||
        receipt.stale !== false || !Number.isFinite(receiptTime) || receiptTime > now || matchup(receipt) !== key ||
        rows(game.observations).filter(o => o?.provider === 'espn').length !== 1) continue;
    matches.set(id, game.id);
    futureGames.set(game.id, future);
  }

  return result;
}
