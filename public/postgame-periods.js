import {teams} from './localization.js';

const scoreboard = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=';
const nbaDay = new Intl.DateTimeFormat('en-CA', {timeZone:'America/New_York', year:'numeric', month:'2-digit', day:'2-digit'});
const unavailable = reason => ({status:'unavailable', reason});
const club = code => teams.NBA[code]?.en;
const isFinal = status => status?.type?.completed === true && status.type.state === 'post' && status.type.name === 'STATUS_FINAL';

function integer(value) {
  if (typeof value !== 'number' && !(typeof value === 'string' && /^\d+$/.test(value))) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : null;
}

function espnFixture(game, now) {
  const tip = Date.parse(game?.startAt);
  if (game?.league !== 'NBA' || game.status !== 'final' || !Number.isFinite(tip) || tip >= now ||
      game.conflicts?.length || ['stale_only','conflict'].includes(game.comparison) ||
      !club(game.away) || !club(game.home) || club(game.away) === club(game.home) ||
      integer(game.homeScore) === null || integer(game.awayScore) === null ||
      Number(game.homeScore) === Number(game.awayScore)) return null;
  if (!Array.isArray(game.observations)) return null;
  const receipts = game.observations.filter(row => row?.provider === 'espn');
  if (receipts.length !== 1) return null;
  const receipt = receipts[0];
  const id = String(receipt.sourceId ?? '');
  if (!/^\d+$/.test(id) || receipt.league !== 'NBA' || Date.parse(receipt.startAt) !== tip ||
      !club(receipt.away) || club(receipt.away) !== club(game.away) || club(receipt.home) !== club(game.home) ||
      receipt.reference !== `https://www.espn.com/nba/game/_/gameId/${id}`) return null;
  // The NBA scoreboard is indexed by US Eastern game day, including late West Coast tips.
  return {id, url:scoreboard + nbaDay.format(tip).replaceAll('-', ''), link:receipt.reference, tip};
}

function periodScores(side, expectedFinal) {
  const lines = side.linescores;
  if (!Array.isArray(lines) || lines.length < 4 || integer(side.score) !== Number(expectedFinal)) return null;
  const scores = [];
  for (const line of lines) {
    const period = integer(line?.period);
    const value = integer(line?.value);
    if (period === null || period < 1 || period > lines.length || scores[period - 1] !== undefined ||
        value === null || (line.displayValue != null && integer(line.displayValue) !== value)) return null;
    scores[period - 1] = value;
  }
  return scores.reduce((sum, score) => sum + score, 0) === Number(expectedFinal) ? scores : null;
}

export function verifiedPeriods(doc, game, fixture) {
  if (!Array.isArray(doc?.leagues) || !doc.leagues.some(league => league?.slug === 'nba') ||
      !Array.isArray(doc.events)) return null;
  const matching = doc.events.filter(event => event && String(event.id) === fixture.id);
  const event = matching[0];
  if (matching.length !== 1 || !isFinal(event.status) || Date.parse(event.date) !== fixture.tip ||
      !Array.isArray(event.competitions) || event.competitions.length !== 1) return null;
  const match = event.competitions[0];
  if (!match || String(match.id) !== fixture.id || Date.parse(match.date) !== fixture.tip || !isFinal(match.status) ||
      !Array.isArray(match.competitors) || match.competitors.length !== 2) return null;
  const away = match.competitors.find(side => side?.homeAway === 'away');
  const home = match.competitors.find(side => side?.homeAway === 'home');
  if (club(away?.team?.abbreviation) !== club(game.away) || club(home?.team?.abbreviation) !== club(game.home)) return null;
  const a = periodScores(away, game.awayScore);
  const h = periodScores(home, game.homeScore);
  if (!a || !h || a.length !== h.length || (match.status.period != null && integer(match.status.period) !== a.length)) return null;
  let awayTotal = 0, homeTotal = 0;
  for (let i = 0; i < a.length; i++) {
    if (i >= 4 && awayTotal !== homeTotal) return null;
    awayTotal += a[i];
    homeTotal += h[i];
  }
  return a.map((away, index) => ({period:index + 1, away, home:h[index]}));
}

function storedPeriods(record, game, fixture, now) {
  if (!record || record.sourceUrl !== fixture.link || Date.parse(record.startAt) !== fixture.tip ||
      record.away !== game.away || record.home !== game.home ||
      !(Date.parse(record.observedAt) >= fixture.tip && Date.parse(record.observedAt) <= now) ||
      !Array.isArray(record.periods) || record.periods.length < 4) return null;
  let away = 0, home = 0;
  for (const [i,row] of record.periods.entries()) {
    if (row?.period !== i+1 || !Number.isSafeInteger(row.away) || !Number.isSafeInteger(row.home) ||
        row.away<0 || row.home<0 || (i>=4 && away!==home)) return null;
    away+=row.away; home+=row.home;
  }
  return away===Number(game.awayScore) && home===Number(game.homeScore) ?
    {status:'available',periods:record.periods,sourceUrl:fixture.link,observedAt:record.observedAt} : null;
}

export async function loadPostgamePeriods(game, {fetcher = fetch, now = Date.now, archive} = {}) {
  const fixture = espnFixture(game, now());
  if (!fixture) return unavailable('缺少可核對的 ESPN 場次或終場比分');
  const source=game.observations.find(o=>o.provider==='espn');
  const captured=source.status==='final' && source.stale===false &&
    Number(source.awayScore)===Number(game.awayScore) && Number(source.homeScore)===Number(game.homeScore) &&
    storedPeriods({...source,sourceUrl:source.reference},game,fixture,now());
  if (captured) return captured;
  if (archive) {
    try {
      const saved=storedPeriods(await archive(fixture.id),game,fixture,now());
      if (saved) return saved;
    } catch { /* Individual ESPN lookup is still available if the local archive is offline. */ }
  }
  try {
    const response = await fetcher(fixture.url, {signal:AbortSignal.timeout(8000), credentials:'omit', redirect:'error'});
    if (!response.ok) return unavailable('ESPN 逐節資料暫時無法讀取');
    const periods = verifiedPeriods(await response.json(), game, fixture);
    if (!periods) return unavailable('逐節資料未齊或與本場終場比分不符');
    return {status:'available', periods, sourceUrl:fixture.link, observedAt:new Date(now()).toISOString()};
  } catch {
    return unavailable('ESPN 逐節資料暫時無法讀取');
  }
}
