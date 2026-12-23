import {buildFutureSchedule} from './future-schedule-model.js?v=future-schedule';
import {wireFutureSchedule} from './future-schedule-view.js?v=schedule-visual';
import {createFutureGameIdentity} from './future-game-identity.js?v=schedule-filters';
import {teamComparison} from './team-compare.js?v=ui-refresh';
import {teamPower} from './team-power.js?v=20261122power';
import {percentile,bar,radar} from './analysis-charts.js?v=20261122charts';
import {playerImpactRows,teamEvidence} from './analysis-core.js';
import {teams} from './localization.js';
import {playerChineseText} from './player-names.js';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));const when=x=>Number.isFinite(Date.parse(x))?new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',dateStyle:'short',timeStyle:'short'}).format(new Date(x)):'未提供';const value=x=>Number.isFinite(x)?x.toFixed(2):'—';const signed=x=>Number.isFinite(x)?`${x>0?'+':''}${x.toFixed(2)}`:'—';const link=(url,label)=>{try{const u=new URL(url);return u.protocol==='https:'&&!u.username&&!u.password?`<a href="${esc(u.href)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`:'';}catch{return '';}};const club=code=>teams.NBA[code]??{zh:code};
const params=new URLSearchParams(location.search);
let data,view=params.get('view')==='teams'?'teams':'players',metric='impact',query='',selected='';
let teamWindow=params.get('tab')==='schedule'?'schedule':'recent';
const futureState={sort:'strength',openTeams:new Set(),sourcesOpen:false};
const scheduleTime=new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const $=s=>document.querySelector(s);
function person(p){return `<div class="person"><img src="https://a.espncdn.com/i/headshots/nba/players/full/${encodeURIComponent(p.id)}.png" alt="" loading="lazy" onerror="this.hidden=true"><div><a href="./#player/nba/${encodeURIComponent(p.id)}"><strong>${esc(playerChineseText({name:p.name,id:p.id,league:'NBA'}))} #${esc(p.jersey??'—')}</strong></a><small>${esc(p.name)}</small></div></div>`;}
function showingSchedule(){return view==='teams'&&teamWindow==='schedule';}
function draw(){
  document.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===view)));
  $('#analysis-team-tabs').hidden=view!=='teams';
  document.querySelectorAll('[data-team-window]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.teamWindow===teamWindow)));
  if(!data)return;
  if(showingSchedule()){
    $('#content').innerHTML='<div id="future-schedule-list"></div>';
    const identity=createFutureGameIdentity(data);
    wireFutureSchedule($('#future-schedule-list'),buildFutureSchedule(data),{
      teamName:teamShortName,teamLogo:teamBadge,teamSearchName:code=>[club(code).zh,club(code).en].filter(Boolean).join(' '),
      gameAnalysisHref:game=>{
        const id=identity.matchId(game.id);
        return id===null?null:`./?from=future-schedule#game/${encodeURIComponent(id)}`;
      },
      formatTime:iso=>scheduleTime.format(new Date(iso)),state:futureState,
    });
    return;
  }
  if(view==='teams'){drawTeams();return;}
$('#content').innerHTML=`<div class="controls">${[['impact','總體影響'],['offense','進攻影響'],['defense','防守影響']].map(([k,t])=>`<button data-metric="${k}" aria-pressed="${metric===k}">${t}</button>`).join('')}<input id="player-search" type="search" placeholder="搜尋球員或球隊" aria-label="搜尋球員或球隊" value="${esc(query)}"></div><div id="player-results"></div><details><summary>評分方法、條件與來源</summary><p>使用同季 SportsDataverse adj-RAPM，單位為每百回合估計淨分影響，總體＝進攻＋防守。至少 5 場、60 分鐘，來源須通過既有身分、位置、球隊與時效驗證。字母等級依同位置百分位，不拿字母直接跨位置排序。本頁不混合 EPM 或 LEBRON，也未計算累積貢獻。</p><p>${esc(data.nbaPlayerRatings?.season-1)}–${esc(data.nbaPlayerRatings?.season)} · 取得 ${when(data.nbaPlayerRatings?.observedAt)} · ${link(data.nbaPlayerRatings?.method,'模型方法')} · ${link(data.nbaPlayerRatings?.source,'評分資料')}</p></details>`;document.querySelectorAll('[data-metric]').forEach(b=>b.onclick=()=>{metric=b.dataset.metric;draw();});$('#player-search').oninput=e=>{query=e.target.value;renderPlayers();};renderPlayers();}
const impactLabels = {impact:'總體',offense:'進攻',defense:'防守'};
const zhName = p => playerChineseText({name:p.name,id:p.id,league:'NBA'});
function compactPercentile(raw, amount) {
  const track = Number.isFinite(amount)
    ? `<span class="compact-meter" role="img" aria-label="第 ${amount.toFixed(1)} 百分位"><i style="width:${amount.toFixed(2)}%"></i></span>`
    : '';
  return `<div class="compact-number"><strong>${esc(raw)}</strong>${track}</div>`;
}

function renderPlayers() {
  const all = playerImpactRows(data, metric);
  const search = query.trim().toLowerCase();
  const values = Object.fromEntries(Object.keys(impactLabels).map(key => [key, all.map(p => p.rating[key])]));
  let rank = 0;
  const rows = all.map((p, i) => {
    if (!i || p.rating[metric] !== all[i - 1].rating[metric]) rank = i + 1;
    return {player:p, rank};
  }).filter(({player:p}) => `${p.name} ${zhName(p)} ${club(p.team).zh} ${p.team}`.toLowerCase().includes(search));
  const shown = rows.slice(0, 30);
  const body = shown.map(({player:p, rank}) => `<tr>
    <td>${rank}</td>
    <td>${person(p)}</td>
    <td>${compactPercentile(signed(p.rating[metric]),percentile(p.rating[metric],values[metric]))}</td>
    <td><details class="impact-row-notes"><summary aria-label="${esc(zhName(p))} 指標明細">明細</summary>
      <p>${esc(club(p.team).zh)} · ${p.rating.games} 場／${value(p.rating.minutes)} 分鐘</p>
      ${Object.keys(impactLabels).map(key => bar(impactLabels[key],percentile(p.rating[key],values[key]),signed(p.rating[key])+'／100 回合')).join('')}
    </details></td>
  </tr>`).join('');
  $('#player-results').innerHTML = shown.length ? `<div class="compact-context-inline"><span>${all.length} 人樣本</span><span>${shown.length} 筆 · 原名次</span></div>
    <div class="table-scroll impact-table"><table><thead><tr><th>名次</th><th>球員</th><th>${impactLabels[metric]}／100 回合</th><th><span class="standalone-sr-only">明細</span></th></tr></thead><tbody>${body}</tbody></table></div>`
    : '<p>沒有符合條件的有效資料。</p>';
}

const shortClubs = {
  ATL:'老鷹', BOS:'塞爾提克', BKN:'籃網', CHA:'黃蜂', CHI:'公牛', CLE:'騎士', DAL:'獨行俠', DEN:'金塊', DET:'活塞',
  GS:'勇士', GSW:'勇士', HOU:'火箭', IND:'溜馬', LAC:'快艇', LAL:'湖人', MEM:'灰熊', MIA:'熱火', MIL:'公鹿', MIN:'灰狼',
  NO:'鵜鶘', NOP:'鵜鶘', NY:'尼克', NYK:'尼克', OKC:'雷霆', ORL:'魔術', PHI:'76 人', PHX:'太陽', POR:'拓荒者', SAC:'國王',
  SA:'馬刺', SAS:'馬刺', TOR:'暴龍', UTA:'爵士', WAS:'巫師',
};
const teamShortName = code => shortClubs[code] ?? club(code).zh;

function teamBadge(code) {
  const logo = club(code).logo;
  return logo ? `<img src="${esc(logo)}" alt="" width="26" height="26" loading="lazy" onerror="this.hidden=true">` : '';
}

function renderTeamRanking(ranking) {
  const range = Math.max(1, ...ranking.map(row => Math.abs(row.score)));
  const period = data.opponentAnalysis?.window;
  const rows = ranking.map(row => {
    const team = club(row.code);
    const width = Math.abs(row.score) / range * 50;
    const left = row.score < 0 ? 50 - width : 50;
    return `<button class="power-row" data-team="${esc(row.code)}" aria-pressed="${selected === row.code}">
      <b>${row.rank}</b><span class="power-name" title="${esc(team.zh)}">${teamBadge(row.code)}${esc(teamShortName(row.code))}</span>
      <span class="power-record" aria-label="${row.wins} 勝 ${row.losses} 負">${row.wins}–${row.losses}</span>
      <span class="power-track" aria-hidden="true"><i${row.score < 0 ? ' class="power-negative"' : ''} style="width:${width}%;left:${left}%"></i></span>
      <strong>${signed(row.score)}</strong></button>`;
  });
  const showAll = ranking.slice(6).some(row => [selected,comparisonCode].includes(row.code));
  return `<section class="panel power-panel"><div class="ui-power-caption"><h2 id="team-ranking">球隊戰力 SRS</h2>${rows.length ? '<small>近 30 日 · 0 為聯盟平均</small>' : ''}</div>
    ${rows.length ? `<div class="power-list">${rows.slice(0,6).join('')}</div>${rows.length > 6 ? `<details class="ui-power-expand"${showAll ? ' open' : ''}><summary>查看全部 ${rows.length} 隊</summary><div class="power-list ui-power-more-list">${rows.slice(6).join('')}</div></details>` : ''}` : '<p>近期完賽資料不足或過期，暫無戰力排名。仍可查個別球隊。</p>'}
    <details class="standalone-data-detail"><summary>戰力怎麼算</summary>${rows.length ? `<p>${esc(period?.startDate)} 至 ${esc(period?.endDate)} · ${ranking.length} 隊</p>` : ''}<p>中線是 0，向右越強。近 30 日 SRS＝場均淨勝分＋交手對手的平均 SRS。以聯盟平均為 0，單位是每場分差。使用同季例行賽完賽比分，同一對手交手多次就計多次。傷病及主客場未另行調整。</p><p><a href="https://www.basketball-reference.com/about/glossary.html" target="_blank" rel="noopener noreferrer">Basketball Reference 的 SRS 定義</a></p></details></section>`;
}
let comparisonMode = false;
let comparisonCode = '';
let comparisonInitialized = false;

function drawTeams() {
  const ranking = teamPower(data);
  const available = data.teamDashboard?.teams ?? [];
  const choices = ranking.length ? ranking.map(row => row.code) : available.map(team => team.team);
  if (!choices.includes(selected)) selected = choices[0];
  if (!ranking.some(row => row.code === comparisonCode) || comparisonCode === selected) comparisonCode = '';
  if (!ranking.length) comparisonMode = false;
  if (!comparisonInitialized && ranking.length > 1) {
    comparisonInitialized = true;
    comparisonMode = true;
    comparisonCode = ranking.find(row => row.code !== selected).code;
  }

  const fallback = ranking.length ? '' : `<div class="clubs">${choices.slice().sort().map(code =>
    `<button data-team="${esc(code)}" aria-pressed="${selected === code}">${esc(club(code).zh)}</button>`
  ).join('')}</div>`;
  $('#content').innerHTML = `<div class="team-workspace">
    <aside class="team-rank-column">${renderTeamRanking(ranking)}${fallback}</aside>
    <div class="team-inspector"><div id="team-controls"></div>
    <section id="team-comparison" tabindex="-1"></section>
    <section id="team-result" tabindex="-1"></section></div></div>`;

  const buttons = [...document.querySelectorAll('[data-team]')];
  function update() {
    $('.team-workspace').classList.toggle('ui-team-comparing', comparisonMode);
    for (const button of buttons) {
      const code = button.dataset.team;
      button.setAttribute('aria-pressed', String(code === selected || code === comparisonCode));
      button.classList.toggle('compare-pick', code === comparisonCode);
      button.setAttribute('aria-disabled', String(comparisonMode && code === selected));
    }

    $('#team-controls').innerHTML = ranking.length > 1 ? `<div class="team-actions">
      <div role="status">${comparisonMode
        ? (comparisonCode ? '' : '選擇第二隊')
        : ''}</div>
      <a class="ranking-return" href="#team-ranking">回球隊榜</a><button id="compare-toggle" aria-pressed="${comparisonMode}">${comparisonMode ? '結束比較' : '比較兩隊'}</button>
    </div>` : '';
    const toggle = $('#compare-toggle');
    if (toggle) toggle.onclick = () => {
      comparisonMode = !comparisonMode;
      comparisonCode = '';
      update();
      if (comparisonMode && globalThis.matchMedia('(max-width: 850px)').matches) {
        buttons.find(button => button.dataset.team !== selected && button.closest('details:not([open])') === null)?.focus();
      } else {
        $('#compare-toggle')?.focus();
      }
    };

    const first = ranking.find(row => row.code === selected);
    const second = ranking.find(row => row.code === comparisonCode);
    $('#team-comparison').innerHTML = first && second ? teamComparison(data, first, second, (code, index) =>
      `<span class="comparison-name" title="${esc(club(code).zh)}"><i class="compare-color-${index}" aria-hidden="true"></i>${teamBadge(code)}<b>${esc(teamShortName(code))}</b></span>`
    ) : '';
    renderTeamDetail(ranking);
  }

  for (const button of buttons) button.onclick = () => {
    const code = button.dataset.team;
    if (comparisonMode) {
      if (code === selected) return;
      comparisonCode = code;
    } else {
      selected = code;
    }
    update();
    if (globalThis.matchMedia('(max-width: 850px)').matches) {
      const panel = $(comparisonCode ? '#team-comparison' : '#team-result');
      panel.focus({preventScroll: true});
      panel.scrollIntoView({block: 'start'});
    }
  };
  update();
}

function renderTeamDetail(ranking) {
  const result = teamEvidence(data, selected);
  const node = $('#team-result');
  if (!result) {
    node.textContent = '球隊資料過期或不足。';
    return;
  }
  const {team, metrics, strengths, needs, opponent} = result;
  const power = ranking.find(row => row.code === selected);
  const net = opponent?.games > 0 && Number.isFinite(opponent.pointsFor) && Number.isFinite(opponent.pointsAgainst)
    ? signed((opponent.pointsFor - opponent.pointsAgainst) / opponent.games) : '—';
  const modelNumbers = power ? `<dl class="compact-team-kpis">
    <div><dt>戰力 SRS</dt><dd>${signed(power.score)}</dd></div>
    <div><dt>淨勝分</dt><dd>${signed(power.margin)}</dd></div>
    <div><dt>賽程強度</dt><dd>${signed(power.schedule)}</dd></div>
  </dl>` : '';
  const opponentCharts = opponent ? `
    ${bar('對手平均勝率',Number.isFinite(opponent.opponentWinPct)?100*opponent.opponentWinPct:null,'','rate')}
    ${bar('勝場對手平均勝率',Number.isFinite(opponent.opponentWinPctInWins)?100*opponent.opponentWinPctInWins:null,'','rate')}
    <p>${opponent.games} 場 · ${opponent.wins} 勝 ${opponent.losses} 負 · 原始場均淨勝分 ${net}</p>
    <p>涵蓋 ${opponent.opponentsCovered}／${opponent.games} 場 · ${esc(data.opponentAnalysis.window?.startDate)} 至 ${esc(data.opponentAnalysis.window?.endDate)}。勝率用來描述賽程背景。</p>`
    : '<p>無有效對手分析。</p>';
  const list = (rows, showNeed = false) => rows.map(row => `<li><b>${esc(row.label)} · 第 ${row.rank}／${row.count}</b>${showNeed ? `<br>${esc(row.need)}` : ''}</li>`).join('');
  node.innerHTML = `<section class="panel team-compact-panel">
    <div class="team-compact-heading">
      <h2 class="team-title">${club(selected).logo? `<img src="${esc(club(selected).logo)}" alt="">` : ''}${esc(club(selected).zh)}</h2>
      <span>${team.record ? `本季 ${esc(team.record)}` : '戰績待補'}${power ? ` · SRS 第 ${power.rank}／${ranking.length}` : ''}</span>
    </div>
    ${modelNumbers}
    <div class="team-compact-charts">${radar(metrics)}
      <div class="team-compact-metrics">${metrics.map(m => `<div><span>${esc(m.label)}</span>${compactPercentile(value(m.value)+(m.key.endsWith('Pct')?'%':''),m.percentile)}</div>`).join('')}</div>
    </div>
    <details class="standalone-data-detail"><summary>對手、補強與資料來源</summary>
      <p>${esc(team.season)} 例行賽 · ${team.stats.gamesPlayed} 場 · ${when(team.observedAt)} · ${link(team.source,'球隊統計來源')}</p>
      <h3>對手與賽程</h3>${opponentCharts}
      <h3>目前優勢</h3>${strengths.length ? `<ul>${list(strengths)}</ul>` : '<p>本輪沒有前 25% 指標。</p>'}
      <h3>補強研究</h3>${needs.length ? `<ul>${list(needs,true)}</ul>` : '<p>本輪沒有後 25% 指標。</p>'}
      <p>解讀時一起核對傷兵、角色和輪替。投籃與三分越高越前，失誤越少越前。助攻與失誤未按回合校正。每項至少 20 隊且同球季例行賽至少 4 場，資料須在 24 小時內有效，同值並列。</p>
      <p>百分位＝（比自己差的隊數＋（同值隊數－1）÷ 2）÷（樣本數－1）。目前資料未包含完整防守、陣容厚度、合約與補強人數評估。</p>
    </details>
  </section>`;
}


let pendingAnalysis;
let scheduleRequested = false;
function loadAnalysis(){
  const includeSchedule=showingSchedule();
  if(pendingAnalysis){
    if(includeSchedule&&!scheduleRequested)return pendingAnalysis.then(()=>showingSchedule()&&loadAnalysis());
    return pendingAnalysis;
  }
  scheduleRequested=includeSchedule;
  const button=$('#analysis-refresh');
  button.disabled=true;
  $('#status').textContent='更新資料中…';
  const url='./data/dashboard.json'+(includeSchedule?'?include=future-schedule':'');
  pendingAnalysis=(async()=>{
    try{
      const response=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(18000)});
      if(!response.ok)throw Error('Snapshot request failed');
      const next=await response.json();
      if(next.schemaVersion!==1||!Number.isFinite(Date.parse(next.generatedAt))||!Array.isArray(next.targetDates)||
         (data&&Date.parse(next.generatedAt)<Date.parse(data.generatedAt)))throw Error('Snapshot invalid or older');
      if(!next.futureSchedule&&data?.futureSchedule)next.futureSchedule=data.futureSchedule;
      data=next;
      draw();
      $('#status').textContent='快照 '+when(data.generatedAt);
    }catch{
      $('#status').textContent=data?'更新失敗 · 保留 '+when(data.generatedAt)+' 快照':'資料載入失敗，請按「更新」重試。';
    }finally{
      pendingAnalysis=undefined;
      button.disabled=false;
    }
  })();
  return pendingAnalysis;
}
function chooseAnalysis(){
  const url=new URL(location.href);
  if(view==='teams')url.searchParams.set('view','teams');
  else url.searchParams.delete('view');
  if(showingSchedule())url.searchParams.set('tab','schedule');
  else url.searchParams.delete('tab');
  history.replaceState(null,'',url);
  draw();
  if(showingSchedule()&&!data?.futureSchedule)void loadAnalysis();
}
for(const button of document.querySelectorAll('[data-view]')){
  button.onclick=()=>{view=button.dataset.view;chooseAnalysis();};
}
for(const button of document.querySelectorAll('[data-team-window]')){
  button.onclick=()=>{teamWindow=button.dataset.teamWindow;chooseAnalysis();};
}
$('#analysis-refresh').onclick=()=>loadAnalysis();
draw();
void loadAnalysis();
