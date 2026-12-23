import { selectEloPrediction } from './elo-prediction.js?v=20261111';
import { selectNordberg } from './nordberg-prediction.js?v=20261111';

const eastern = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit'
});
const dropSource = 'https://thedropcoverage.com/data/games.json';
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value);
const list = value => Array.isArray(value) ? value : [];
const timestamp = value => typeof value === 'string' ? Date.parse(value) : NaN;
const sameSides = (a, b) => a?.league === b.league && a.away === b.away && a.home === b.home;
const sameStart = (a, b) => timestamp(a.startAt) === timestamp(b.startAt);
const sameForecast = (p, g) => sameSides(p, g) && sameStart(p, g) && p.gameId === g.id;
const finalPoints = value => Number.isSafeInteger(value) && value >= 0;
const forecastPoints = value => Number.isFinite(value) && value >= 0;
const hasOdds = p => [p.homeWinProbability, p.awayWinProbability].every(n => Number.isFinite(n) && n >= 0 && n <= 1) &&
  Math.abs(p.homeWinProbability + p.awayWinProbability - 1) < 1e-8;

function safeUrl(raw) {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && !u.username && !u.password ? u.href : null;
  } catch { return null; }
}

function finalReceipts(game, snapshot, start, now) {
  if (!game.id || !game.home || !game.away || game.home === game.away || !(start < now) ||
      !finalPoints(game.awayScore) || !finalPoints(game.homeScore) || game.awayScore === game.homeScore ||
      game.comparison === 'conflict' || game.comparison === 'stale_only' || game.conflicts?.length) return [];
  const date = eastern.format(start);
  // Current and historical arrays can legitimately contain copies of the same game.
  const games = [...list(snapshot.games), ...list(snapshot.historicalGames)];
  if (games.some(g => (g?.id === game.id && (!sameSides(g, game) || !sameStart(g, game))) ||
      (sameSides(g, game) && sameStart(g, game) && (g.id !== game.id ||
        (g.status === 'final' && finalPoints(g.awayScore) && finalPoints(g.homeScore) &&
        (g.homeScore !== game.homeScore || g.awayScore !== game.awayScore)))))) return [];
  const ambiguousDay = games.some(g => sameSides(g, game) && !sameStart(g, game) &&
    Number.isFinite(timestamp(g.startAt)) && eastern.format(timestamp(g.startAt)) === date);
  const newEvidence = list(game.observations).filter(o =>
    sameSides(o, game) && o.stale === false && o.status === 'final' &&
    (o.startAt ? sameStart(o, game) : !ambiguousDay && o.date === date) &&
    timestamp(o.observedAt) > start && timestamp(o.observedAt) <= now);
  if (newEvidence.some(o => finalPoints(o.awayScore) && finalPoints(o.homeScore) &&
      (o.awayScore !== game.awayScore || o.homeScore !== game.homeScore))) return [];
  const sources = new Map();
  for (const o of newEvidence) {
    const url = safeUrl(o.reference) || safeUrl(o.sourceUrl);
    if (o.awayScore !== game.awayScore || o.homeScore !== game.homeScore || !o.provider || !digest(o.sha256) || !url) continue;
    const earlier = sources.get(o.provider);
    if (!earlier || timestamp(earlier.observedAt) < timestamp(o.observedAt)) {
      sources.set(o.provider, {provider: o.provider, url, observedAt: o.observedAt});
    }
  }
  return [...sources.values()];
}

function modelReceipt(r, published) {
  const url = safeUrl(r?.url);
  return url && digest(r.sha256) && timestamp(r.observedAt) <= published;
}

function validTeamModel(record, game, now, selector, dataTime) {
  const generated = timestamp(record.generatedAt);
  const receipts = list(record.sourceReceipts);
  return Number.isFinite(generated) && record.historyThrough < record.historyCutoff &&
    record.historyCutoff <= eastern.format(generated) && record.historyThrough < eastern.format(timestamp(game.startAt)) &&
    timestamp(record[dataTime]) <= generated && receipts.length > 0 &&
    receipts.every(r => modelReceipt(r, generated) && generated - timestamp(r.observedAt) <= 36 * 3600000 &&
      r.url.startsWith('https://www.boxscorelab.com/downloads/')) &&
    !!selector(game, [], [record], now).prediction;
}

function validDrop(p, game) {
  const published = timestamp(p.sourceUpdatedAt), observed = timestamp(p.observedAt);
  if (p.provider !== 'The Drop Coverage' || p.status !== 'available' || p.sourceUrl !== dropSource ||
      !digest(p.sourceHash) || (p.slateDate && p.slateDate !== eastern.format(timestamp(game.startAt))) ||
      !(published <= observed && observed < timestamp(game.startAt) && observed - published < 8 * 3600000)) return false;
  const espnIds = new Set(list(game.observations).filter(o => sameSides(o, game) && sameStart(o, game) &&
    o.provider === 'espn' && o.stale === false && /^\d+$/.test(String(o.sourceId ?? ''))).map(o => String(o.sourceId)));
  return espnIds.size === 1 && espnIds.has(String(p.sourceEventId));
}

function validLegacy(p, game) {
  const receipts = list(p.historySources), published = timestamp(p.generatedAt);
  return p.model === 'nba-recent-scores-baseline-v1' && p.status === 'experimental' && p.calibrated === false &&
    published < timestamp(game.startAt) && digest(p.historyHash) && receipts.length > 0 &&
    receipts.every(r => modelReceipt(r, published) && r.url.startsWith('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?'));
}

function predictionRows(game, snapshot, now, winner, actualMargin) {
  const rows = [];
  function append(id, label, candidates, valid, source, scores = false, clock = 'generatedAt') {
    const records = list(candidates).filter(p => sameForecast(p, game) && !p.stale && hasOdds(p) && valid(p))
      .sort((a, b) => timestamp(b[clock]) - timestamp(a[clock]));
    const p = records[0];
    if (!p) return;
    // Conflicting outputs issued simultaneously cannot be resolved using the final score.
    if (records.some(other => timestamp(other[clock]) === timestamp(p[clock]) &&
        (p.homeWinProbability !== other.homeWinProbability || p.awayWinProbability !== other.awayWinProbability ||
         scores && (p.expectedAway !== other.expectedAway || p.expectedHome !== other.expectedHome)))) return;
    const hasScores = scores && forecastPoints(p.expectedAway) && forecastPoints(p.expectedHome);
    const expectedHomeMargin = hasScores ? Number((p.expectedHome - p.expectedAway).toFixed(6)) : null;
    const pick = p.homeWinProbability === p.awayWinProbability ? null : p.homeWinProbability > p.awayWinProbability ? game.home : game.away;
    rows.push({id, label, generatedAt: p[clock], observedAt: id === 'drop' ? p.observedAt : null,
      sourceUrl: source(p), awayWinProbability: p.awayWinProbability,
      homeWinProbability: p.homeWinProbability, expectedAway: hasScores ? p.expectedAway : null,
      expectedHome: hasScores ? p.expectedHome : null, pick, correct: pick === null ? null : pick === winner,
      expectedHomeMargin, marginError: hasScores ? Number(Math.abs(expectedHomeMargin - actualMargin).toFixed(6)) : null});
  }
  append('drop', 'The Drop Coverage', snapshot.retainedExternalPredictions, p => validDrop(p, game), p => p.sourceUrl, true, 'sourceUpdatedAt');
  append('nordberg', '近 10 場模型', snapshot.retainedNordbergForecasts,
    p => validTeamModel(p, game, now, selectNordberg, 'dataObservedAt'), p => p.source);
  append('elo', '球隊 Elo', snapshot.retainedEloForecasts,
    p => validTeamModel(p, game, now, selectEloPrediction, 'scoreDataObservedAt'), p => p.modelSource);
  append('legacy', '舊版比分模型', [...list(snapshot.legacyResearchPredictions), ...list(snapshot.retainedPredictions)],
    p => validLegacy(p, game), p => p.historySources.at(-1).url, true);
  return rows;
}

export function buildPostgameComparison(game, snapshot = {}, now = Date.now()) {
  if (game?.league !== 'NBA' || game.status !== 'final') return null;
  const finalSources = finalReceipts(game, snapshot, timestamp(game.startAt), Number(now));
  if (!finalSources.length) return {status: 'unverified', rows: []};
  const {away, home, awayScore, homeScore} = game;
  const actualHomeMargin = homeScore - awayScore, winner = actualHomeMargin > 0 ? home : away;
  return {status: 'final', away, home, awayScore, homeScore, winner, actualHomeMargin, finalSources,
    rows: predictionRows(game, snapshot, Number(now), winner, actualHomeMargin)};
}
