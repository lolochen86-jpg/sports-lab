import {renderTeamAvatar} from './team-avatar.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g,c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const moods = {favored:'看好',underdog:'落於下風',even:'五五波',unknown:'待預測'};

export function renderAvatarMatch(game, match, {awayName,homeName,timeLabel,statusLabel,linkHref}) {
  const disputed = game.comparison === 'conflict' || game.conflicts?.length || match.scoreDisputed;
  const old = game.comparison === 'stale_only';
  const scored = !disputed && !old && ['live','final'].includes(game.status) &&
    !(game.league === 'NBA' && game.status === 'final' && game.awayScore === game.homeScore) &&
    [game.awayScore,game.homeScore].every(n => Number.isSafeInteger(n) && n >= 0);
  const state = disputed ? '待核對' : old ? '舊資料' : !scored && game.status === 'final' ? '終場比分待核對' : statusLabel;
  function athlete(player, name, isHome) {
    const record = player.wins === null ? '戰績待補' : `${player.wins} 勝 ${player.losses} 敗`;
    return `<div class="arena-athlete" data-side="${isHome?'home':'away'}">
      ${renderTeamAvatar({...player,league:game.league,facing:isHome?'left':'right'})}
      <div class="arena-identity"><small>${isHome?'主場':'客場'} · ${esc(player.code)}</small><strong>${esc(name)}</strong>
      <span class="arena-record">${record}</span></div>
      <span class="arena-mood" data-mood="${player.expression}" aria-label="賽前預測：${moods[player.expression]}">${moods[player.expression]}</span>
    </div>`;
  }
  const score = scored ? `<strong class="arena-score" aria-label="客隊 ${game.awayScore} 分，主隊 ${game.homeScore} 分">${game.awayScore}<i>:</i>${game.homeScore}</strong>` : '<strong class="arena-vs" aria-label="對戰">VS</strong>';
  const link = linkHref ? `<a class="arena-link" href="${esc(linkHref)}" aria-label="${esc(awayName)}對${esc(homeName)}，${game.status==='final'&&game.league==='NBA'?'賽後對照':'賽事明細'}">${game.status==='final'&&game.league==='NBA'?'賽後對照':'賽事明細'} <span aria-hidden="true">↗</span></a>` : '';
  return `<article class="arena-match" data-game="${esc(game.id)}" data-league="${esc(game.league)}">
    <header class="arena-meta"><span class="arena-status" data-status="${disputed||old?'unknown':esc(game.status)}"><i></i>${esc(state)}</span>
    <time datetime="${esc(game.startAt)}">${esc(timeLabel)}</time></header>
    <div class="arena-stage">${athlete(match.away,awayName,false)}
      <div class="arena-middle">${score}${scored?`<small>${game.status==='final'?'終場':'即時比分'}</small>`:''}</div>
      ${athlete(match.home,homeName,true)}</div>
    <footer class="arena-card-footer"><div><span>${match.modelLabel?'賽前表情 · '+esc(match.modelLabel):'尚無賽前預測'}</span><small>${esc(match.recordLabel)}</small></div>${link}</footer>
  </article>`;
}

export function avatarGuide(snapshot={}) {
  function source(raw,host,name) {
    try {
      const url=new URL(raw);
      if (url.protocol==='https:' && url.hostname===host) return `<a href="${esc(url.href)}" target="_blank" rel="noopener noreferrer">${name} ↗</a>`;
    } catch { /* A snapshot without a source still shows the record rules. */ }
    return name;
  }
  const nba=source(snapshot.nbaConferenceStandings?.source,'site.api.espn.com','ESPN');
  const mlb=source(snapshot.leaderboards?.standings?.source,'statsapi.mlb.com','MLB 官方');
  return `<details class="arena-guide"><summary>怎麼看角色？</summary>
    <p>勝率越高，角色越高；累積勝場越多，身形越壯。身形以同聯盟勝場最多的球隊為基準。每張卡下方標示戰績日期，回看歷史時也能辨認使用哪天的戰績。</p>
    <p>笑臉表示模型看好，冒汗表示落於下風，專注表示雙方同率。平靜表情表示缺少可核對的賽前預測。優先採用球隊 Elo，缺值時依序查看近 10 場模型、The Drop 或舊版賽前存檔。開賽後只使用賽前留下的預測。</p>
    <p>例行賽排名來源為 ${nba} 與 ${mlb}。缺少資料時，對應體型維度採用標準大小。</p></details>`;
}
