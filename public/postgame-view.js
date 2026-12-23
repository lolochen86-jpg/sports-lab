import {loadPostgamePeriods} from './postgame-periods.js';

const number = new Intl.NumberFormat('zh-TW', {maximumFractionDigits: 1});
const pct = probability => number.format(100 * probability) + '%';
let periodArchive;
async function archivedPeriods(id) {
  periodArchive ??= fetch('./data/nba-period-history.json',{signal:AbortSignal.timeout(4000)})
    .then(r=>r.ok?r.json():{}).catch(()=>{periodArchive=null; return {};});
  return (await periodArchive)[id];
}

export function postgamePanel(result, game, {esc, shortTeam, teamLogo, fmt, link, avatarMatch}) {
  if (!result) return '';
  const heading = '<h2>賽後對照</h2>';
  if (result.status !== 'final') return `<section class="home-panel postgame-panel" data-postgame-state="unverified">${heading}${avatarMatch ?? ''}<p>終場比分待核對。</p></section>`;
  const team = code => esc(shortTeam(code));
  const scoreTeam = (code, score, side) => `<div class="postgame-team">
    <span class="postgame-logo" aria-hidden="true">${teamLogo(code)}</span>
    <span><small>${side}</small><b>${team(code)}</b></span><strong>${score}</strong>
  </div>`;
  const score = `<div class="postgame-scoreline" aria-label="終場比分">
    ${scoreTeam(game.away, result.awayScore, '客隊')}<span class="postgame-final-tag">終場</span>
    ${scoreTeam(game.home, result.homeScore, '主隊')}</div>`;
  const models = result.rows.map(row => {
    const mark = row.correct === null ? '五五波' : row.correct ? '看對勝隊' : '看錯勝隊';
    const label = esc(row.label);
    const pick = row.pick ? `看好 ${team(row.pick)}` : '雙方同率';
    return `<li class="postgame-model" data-model="${esc(row.id)}">
      <div class="postgame-model-title"><strong>${label}</strong><small>${pick}</small>
        <b class="postgame-call" data-result="${String(row.correct)}">${mark}</b></div>
      <div class="postgame-odds"><span>${team(game.away)} ${pct(row.awayWinProbability)}</span>
        <span class="postgame-track" aria-hidden="true"><i style="width:${row.awayWinProbability * 100}%"></i></span>
        <span>${team(game.home)} ${pct(row.homeWinProbability)}</span></div>
      ${Number.isFinite(row.marginError) ? `<div class="postgame-estimate"><span>預估比分（客–主） <b>${number.format(row.expectedAway)}–${number.format(row.expectedHome)}</b></span>
        <span>分差誤差 <b>${number.format(row.marginError)} 分</b></span></div>` : ''}
    </li>`;
  }).join('');
  const origins = result.rows.map(row => {
    const times = row.id === 'drop'
      ? `來源更新 ${fmt(row.generatedAt)}${row.observedAt ? ' · 本站取得 ' + fmt(row.observedAt) : ''}`
      : `模型產生 ${fmt(row.generatedAt)}`;
    return `<li>${esc(row.label)} · ${times}${row.sourceUrl ? ' · ' + link(row.sourceUrl,'模型來源') : ''}</li>`;
  });
  for (const source of result.finalSources) {
    origins.push(`<li>${link(source.url, String(source.provider).toUpperCase())} · 終場紀錄 ${fmt(source.observedAt)}</li>`);
  }
  return `<section class="home-panel postgame-panel" data-postgame-state="final">
    <div class="postgame-head">${heading}<small>${fmt(game.startAt)} 開賽</small></div>
    ${avatarMatch ? `<div class="postgame-scoreline postgame-arena">${avatarMatch}</div>` : score}
    <h3>賽前勝率</h3>
    ${models ? `<ul class="postgame-models">${models}</ul>` : '<p class="postgame-empty">本場沒有可核對的賽前預測存檔。</p>'}
    <div class="postgame-periods" aria-live="polite"><h3>逐節分差</h3><p>讀取逐節比分中…</p></div>
    <details class="postgame-evidence"><summary>資料時間與來源</summary>
      <p>時間為台灣時間。分差誤差採用預估主隊分差與實際主隊分差的絕對差。</p><ul>${origins.join('')}</ul>
    </details>
  </section>`;
}

const periodTitle = period => period <= 4 ? `Q${period}` : `OT${period - 4}`;
const lead = margin => margin === 0 ? '平手' : `${margin > 0 ? '領先' : '落後'} ${Math.abs(margin)} 分`;

// Show the winner's largest single-period swing from that team's perspective.
function biggestPeriod(periods, homeWon, winningName) {
  let margin = 0, best = null;
  for (const period of periods) {
    const swing = homeWon ? period.home - period.away : period.away - period.home;
    if (!best || swing > best.swing) best = {period:period.period, swing, before:margin, after:margin + swing};
    margin += swing;
  }
  return `${winningName}在 ${periodTitle(best.period)} 淨勝 ${best.swing} 分，從${lead(best.before)}到${lead(best.after)}。`;
}

export async function fillPostgamePeriods(container, game, {esc, shortTeam, fmt, link}) {
  const result = await loadPostgamePeriods(game,{archive:archivedPeriods});
  if (!container.isConnected) return;
  const heading = '<h3>逐節分差</h3>';
  if (result.status !== 'available') {
    container.innerHTML = heading + `<p class="postgame-empty">${esc(result.reason || '逐節比分未能核對。')}</p>`;
    return;
  }
  const away = esc(shortTeam(game.away)), home = esc(shortTeam(game.home));
  const scale = Math.max(1, ...result.periods.map(period => Math.abs(period.home - period.away)));
  const rows = result.periods.map(({period,away: a,home: h}) => {
    const diff = h - a;
    const leader = diff === 0 ? '平手' : `${diff > 0 ? home : away} +${Math.abs(diff)}`;
    const title = periodTitle(period);
    return `<tr class="postgame-period"><th scope="row">${title}</th><td>${a}–${h}</td>
      <td><span class="postgame-diff" aria-hidden="true"><i data-side="${diff > 0 ? 'home' : 'away'}" style="width:${50 * Math.abs(diff) / scale}%"></i></span></td>
      <td>${leader}</td></tr>`;
  }).join('');
  const homeWon = game.homeScore > game.awayScore;
  container.innerHTML = `${heading}<p class="postgame-swing">${biggestPeriod(result.periods, homeWon, homeWon ? home : away)}</p>
    <table class="postgame-period-table" aria-label="單節比分與分差">
    <thead><tr><th scope="col">節次</th><th scope="col">${away}–${home}</th><th scope="col">分差</th><th scope="col">單節淨勝</th></tr></thead>
    <tbody>${rows}</tbody></table>
    <small>${link(result.sourceUrl,'ESPN 逐節比分')} · 取得 ${fmt(result.observedAt)}</small>`;
}
