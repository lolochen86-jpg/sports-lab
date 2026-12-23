import {nordbergCard,selectNordberg} from './nordberg-prediction.js?v=20261111';
import {eloPredictionCard,selectEloPrediction} from './elo-prediction.js?v=20261111';
import {playerImpactCard} from './player-impact.js?v=player-zh-20261111';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const taipeiDate=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'});
const day=v=>{const d=new Date(v);return Number.isFinite(d.getTime())?taipeiDate.format(d):null;};
const time=v=>Number.isFinite(Date.parse(v))?new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(v)):'未提供';
const nextDay=t=>Math.floor((t+8*3600000)/86400000)*86400000-8*3600000+86400000;
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const percent=x=>finite(x)&&x>=0&&x<=1?`${(100*x).toFixed(1)}%`:'—';
const score=x=>finite(x)&&x>=0?x.toFixed(1):'—';
const providerUrl=raw=>{try{const u=new URL(raw);return u.protocol==='https:'&&!u.username&&!u.password&&['thedropcoverage.com','www.thedropcoverage.com'].includes(u.hostname)?u.href:null;}catch{return null;}};

// Select only identity-matched source records; never present an earlier own-model prediction as current.
export function selectPredictionDisplay(games,external,archived,league,now,retainedExternal=[]){
 const ts=Number(now),today=day(ts),tomorrow=day(nextDay(ts));if(!Number.isFinite(ts)||!today)return [];
 const eligible=(games??[]).filter(g=>g.league===league&&Number.isFinite(Date.parse(g.startAt))&&(day(g.startAt)===today||(day(g.startAt)===tomorrow&&Date.parse(g.startAt)>ts)));
 const counts=new Map();for(const g of eligible)counts.set(g.id,(counts.get(g.id)??0)+1);
 const identity=(p,g)=>p.gameId===g.id&&p.league===g.league&&p.away===g.away&&p.home===g.home&&Date.parse(p.startAt)===Date.parse(g.startAt);
 return eligible.map(g=>{
  const start=Date.parse(g.startAt),unique=counts.get(g.id)===1;
  const candidates=unique?(external??[]).filter(p=>identity(p,g)):[];
  const row=candidates.length===1?candidates[0]:null;
  const espnIds=new Set((g.observations??[]).filter(o=>o.provider==='espn'&&!o.stale&&o.league===g.league&&o.away===g.away&&o.home===g.home&&Date.parse(o.startAt)===start&&/^\d+$/.test(String(o.sourceId??''))).map(o=>String(o.sourceId)));
  const valid=p=>{const updated=Date.parse(p?.sourceUpdatedAt),observed=Date.parse(p?.observedAt);return espnIds.size===1&&/^\d+$/.test(String(p?.sourceEventId??''))&&espnIds.has(String(p.sourceEventId))&&p?.status==='available'&&Number.isFinite(updated)&&Number.isFinite(observed)&&updated<=observed&&observed-updated<8*3600000&&observed<=ts&&updated<start&&observed<start&&finite(p.homeWinProbability)&&p.homeWinProbability>=0&&p.homeWinProbability<=1&&finite(p.awayWinProbability)&&p.awayWinProbability>=0&&p.awayWinProbability<=1&&Math.abs(p.homeWinProbability+p.awayWinProbability-1)<1e-8&&!!providerUrl(p.sourceUrl);};
  // A live record must be a unique, unstarted and scheduled match.
  const stale=!!(row&&((ts-Date.parse(row.sourceUpdatedAt))>=8*3600000||(ts-Date.parse(row.observedAt))>=8*3600000));
  const current=!!(row&&g.status==='scheduled'&&g.comparison!=='conflict'&&g.comparison!=='stale_only'&&!(g.conflicts??[]).length&&start>ts&&valid(row)&&!stale);
  // Historical external results must have been collected before the match, never recreated after tipoff.
  const saved=unique&&start<=ts&&['scheduled','live','final'].includes(g.status)&&g.comparison!=='conflict'&&g.comparison!=='stale_only'&&!(g.conflicts??[]).length?(retainedExternal??[]).filter(p=>identity(p,g)&&valid(p)).sort((a,b)=>Date.parse(b.observedAt)-Date.parse(a.observedAt))[0]:null;
  const past=unique&&start<=ts&&['scheduled','live','final'].includes(g.status)&&g.comparison!=='conflict'&&g.comparison!=='stale_only'&&!(g.conflicts??[]).length?(archived??[]).filter(p=>p.status==='experimental'&&p.calibrated===false&&typeof p.historyHash==='string'&&p.historyHash&&identity(p,g)&&Number.isFinite(Date.parse(p.generatedAt))&&Date.parse(p.generatedAt)<start).sort((a,b)=>Date.parse(b.generatedAt)-Date.parse(a.generatedAt))[0]:null;
  return {game:g,forecast:current?row:saved?{...saved,archivedPregame:true}:null,reason:row?.status==='pending'?String(row.reason??'來源資料不足'):candidates.length>1?'來源資料重複、待確認':stale?'來源資料超過 8 小時，等待更新':null,archive:past?{...past,archivedPregame:true}:null};
 }).sort((a,b)=>Date.parse(a.game.startAt)-Date.parse(b.game.startAt));
}
export function externalPredictionCard(forecast,reason,options={}){
 if(!forecast)return `<section class="provider-prediction-notice"><strong>外部預測暫不可用</strong><p>${esc(reason??'來源尚未提供可核對的賽前資料')}</p><a href="https://thedropcoverage.com/" target="_blank" rel="noopener noreferrer">查看 The Drop Coverage ↗</a></section>`;
 const gamePage=providerUrl(forecast.referenceUrl),source=providerUrl(forecast.sourceUrl),provider=source?`<a href="${esc(source)}" target="_blank" rel="noopener noreferrer">The Drop Coverage ↗</a>`:'The Drop Coverage';
 const outs=arr=>Array.isArray(arr)?arr.length?arr.map(value=>{const name=typeof value==='string'?value:String(value?.name??'');const zh=options.playerName?.({name},forecast.league);return zh?`${esc(zh)} / ${esc(name)}`:esc(name);}).join('、'):'無列出':'未提供';
 return `<section class="provider-prediction-notice"><h3>${forecast.archivedPregame?'外部賽前存檔 / Archived':'外部研究預測 / The Drop Coverage'}</h3><div class="prediction-values"><div><span>客隊勝率</span><strong>${percent(forecast.awayWinProbability)}</strong><small>預估得分 ${score(forecast.expectedAway)}</small></div><div><span>主隊勝率</span><strong>${percent(forecast.homeWinProbability)}</strong><small>預估得分 ${score(forecast.expectedHome)}</small></div></div><p>來源：${provider} · 來源檔案更新 ${esc(time(forecast.sourceUpdatedAt))} · 網站取得 ${esc(time(forecast.observedAt))}（台灣時間）${gamePage?` · <a href="${esc(gamePage)}" target="_blank" rel="noopener noreferrer">來源賽事頁 ↗</a>`:''}</p><details><summary>來源列出的缺陣球員</summary><p>客隊：${outs(forecast.awayOut)}<br>主隊：${outs(forecast.homeOut)}</p><p>以來源檔案時間為準，仍須核對最新出賽狀態。</p></details><p>來源作者表示：球隊比分及勝率僅供參考，尚未納入其公開成績評分。傷病是否納入球隊模型未確認；逐節比分與完整公式未提供。</p></section>`;
}
const clock = new Intl.DateTimeFormat('zh-TW', {timeZone:'Asia/Taipei', hour:'2-digit', minute:'2-digit', hourCycle:'h23'});
const statusLabel = {scheduled:'未開賽',live:'進行中',final:'已完賽',postponed:'延期',unknown:'未確認',conflict:'待核對'};

function probabilityComparison(models, away, home, isPast) {
  const available = models.filter(([,row]) => row);
  if (!available.length) return `<p class="prediction-compact-empty">${isPast ? '無可核對的賽前勝率' : '勝率待更新'}</p>`;
  return `<ul class="prediction-odds" aria-label="${isPast ? '賽前勝率存檔' : '模型勝率'}">${available.map(([label, row]) => {
    const a = row.awayWinProbability;
    const h = row.homeWinProbability;
    return `<li aria-label="${label}：${away} ${percent(a)}，${home} ${percent(h)}">
      <span class="prediction-odds-label">${label}</span><b>${percent(a)}</b>
      <span class="prediction-odds-track" aria-hidden="true"><i style="width:${(a*100).toFixed(4)}%"></i></span>
      <b>${percent(h)}</b>
    </li>`;
  }).join('')}</ul>`;
}

export function renderPredictionDisplay({
  games,external,retainedExternal,archived,eloForecasts=[],retainedEloForecasts=[],
  playerImpactScenarios=[],retainedPlayerImpactScenarios=[],nordbergForecasts=[],retainedNordbergForecasts=[],league,now
}, options={}) {
  const rows = selectPredictionDisplay(games,external,archived,league,now,retainedExternal);
  if (!rows.length) return '<p>今天與明天暫無可確認賽事。</p>';
  const today = day(Number(now));
  const short = (code, l) => esc(options.shortTeam?.(code,l) ?? code);
  const team = (code, l, side) => `<div class="prediction-team" aria-label="${side} ${short(code,l)}">
    ${options.teamLogo?.(code,l) ?? ''}<span class="prediction-team-name"><small>${side}</small><strong>${short(code,l)}</strong></span></div>`;

  const cards = rows.map(({game,forecast,reason,archive},index) => {
    const g = game;
    const date = day(g.startAt);
    const past = Date.parse(g.startAt) <= Number(now);
    const dateHeading = index === 0 || day(rows[index-1].game.startAt) !== date
      ? `<h2 class="prediction-date-heading">${date === today ? '今天' : '明天'} · ${esc(date)}</h2>` : '';
    const {prediction: elo} = selectEloPrediction(g,eloForecasts,retainedEloForecasts,now);
    const {prediction: lastTen} = selectNordberg(g,nordbergForecasts,retainedNordbergForecasts,now);
    const hasScore = Number.isInteger(g.awayScore) && g.awayScore >= 0 &&
      Number.isInteger(g.homeScore) && g.homeScore >= 0 && ['live','final'].includes(g.status) &&
      g.comparison !== 'conflict' && g.comparison !== 'stale_only' && !(g.conflicts ?? []).length;
    const legacy = archive ? `<details class="prediction-history"><summary>自設歷史模型（賽前存檔）</summary>
      <p>未校準的舊模型紀錄。</p>${options.renderArchive?.(archive) ?? '<p>歷史紀錄可在模型研究存檔查看。</p>'}</details>` : '';
    const id = esc(g.id);
    const odds = probabilityComparison([['近 10 場',lastTen],['Elo',elo],['The Drop',forecast]],short(g.away,g.league),short(g.home,g.league),past);
    const faceoff = options.renderMatch?.(g);
    return `${dateHeading}<article class="prediction-card prediction-compact">
      ${faceoff || `<div class="forecast-top"><time datetime="${esc(g.startAt)}">${clock.format(Date.parse(g.startAt))}</time>
      <span>${statusLabel[g.status] ?? '未確認'}</span></div>
      <div class="prediction-compact-teams">
        ${team(g.away,g.league,'客隊')}
        <a href="#game/${encodeURIComponent(g.id)}" class="prediction-compact-score" aria-label="${hasScore ? `比分 ${g.awayScore} : ${g.homeScore}，查看賽事來源` : '查看賽事來源'}">${hasScore ? `<span class="prediction-away">${g.awayScore}</span><span aria-hidden="true" class="prediction-score-separator">–</span><span class="prediction-home">${g.homeScore}</span>` : 'VS'}</a>
        ${team(g.home,g.league,'主隊')}
      </div>${odds}`}
      <details class="prediction-compact-details" data-prediction-details="${id}"${options.openGames?.has(g.id) ? ' open' : ''}>
        <summary>模型、公式與來源</summary>
        ${faceoff ? odds : ''}
        ${playerImpactCard(g,playerImpactScenarios,now,options,retainedPlayerImpactScenarios)}
        ${nordbergCard(g,nordbergForecasts,retainedNordbergForecasts,now,options)}
        ${eloPredictionCard(g,eloForecasts,retainedEloForecasts,now)}
        ${externalPredictionCard(forecast,reason,options)}
        ${legacy}
      </details>
    </article>`;
  }).join('');
  return `<p class="prediction-compact-key"><span class="prediction-away">客隊</span>在左，<span class="prediction-home">主隊</span>在右 · 開賽後顯示賽前存檔</p><div class="prediction-grid prediction-compact-grid">${cards}</div>`;
}
