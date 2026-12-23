import {mlbRatingSummary,mlbRatingDetails,mlbRatingEntries} from './mlb-rating.js?v=20261112-compact';
import {playerNameCreditHtml} from './player-names.js?v=20261111';
const esc=(s='')=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cleanUrl=u=>{try{const x=new URL(u);return x.protocol==='https:'?x.href:null;}catch{return null;}};
const link=(u,label)=>cleanUrl(u)?`<a href="${esc(cleanUrl(u))}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>`:esc(label);
const n=x=>x===null||x===undefined||x===''?'—':esc(x);
const positions={P:'投手 / Pitcher',C:'捕手 / Catcher','1B':'一壘 / First base','2B':'二壘 / Second base','3B':'三壘 / Third base',SS:'游擊 / Shortstop',LF:'左外野 / Left field',CF:'中外野 / Center field',RF:'右外野 / Right field',OF:'外野 / Outfield',IF:'內野 / Infield',DH:'指定打擊 / DH',TWP:'二刀流 / Two-way'};
export function rosterPlayer(db,id){const rows=(db?.teams??[]).flatMap(t=>(t.players??[]).filter(p=>String(p.id)===String(id)).map(p=>({player:p,roster:t})));return rows.length===1?rows[0]:null;}
export function mlbSeasonSummary(data,id,formatTime){
 const groups=['hitting','pitching'].flatMap(group=>{const source=data?.groups?.[group],row=data?.seasonStats?.[group]?.[String(id)];if(!row?.stat||!source?.season||!['ok','stale'].includes(source.status))return [];
 const keys=group==='hitting'?[['gamesPlayed','場次 / G'],['avg','打擊率 / AVG'],['homeRuns','全壘打 / HR'],['rbi','打點 / RBI'],['ops','OPS']]:[['gamesPlayed','場次 / G'],['wins','勝 / W'],['losses','敗 / L'],['era','防禦率 / ERA'],['inningsPitched','局數 / IP'],['strikeOuts','三振 / SO'],['whip','WHIP']];
 const observed=Date.parse(source.observedAt),stale=source.stale||!Number.isFinite(observed)||Date.now()-observed>24*3600000;
 return [`<section class="roster-season-stats"><strong>${n(source.season)} ${group==='hitting'?'打擊 / Batting':'投球 / Pitching'}${stale?' · 舊資料':''}</strong><dl>${keys.map(([key,label])=>`<div><dt>${esc(label)}</dt><dd>${n(row.stat[key])}</dd></div>`).join('')}</dl><small>MLB 數據取得 ${esc(formatTime(source.observedAt))} · ${link(source.source,'統計來源')}</small></section>`];});
 return groups.length?groups.join(''):'<p class="roster-status">本季數據暫無資料 / Season stats unavailable</p>';
}
// The percentile reflects ranking inside separate MLB roles, not overall ability.
// Two-way players sort on their hitting rating when available, otherwise pitching.
export function mlbRosterRating(performance,player,season,now=Date.now()){
 const rosterAt=Date.parse(player.roster?.observedAt);
 if(!/^\d+$/.test(String(player.id??''))||!player.roster||player.roster.stale||!Number.isFinite(rosterAt)||rosterAt>now||now-rosterAt>24*3600000)return null;
 const available=mlbRatingEntries(performance,player.id,now).filter(x=>!x.stale&&String(x.source.season)===String(season)&&String(x.r.id)===String(player.id));
 const chosen=player.position==='P'?available.find(x=>x.group==='pitching'):player.position==='TWP'?(available.find(x=>x.group==='hitting')??available.find(x=>x.group==='pitching')):available.find(x=>x.group==='hitting');
 return chosen??null;
}
export function sortMlbRoster(players,performance,season,now=Date.now(),identitySource=players){
 const counts=new Map();for(const p of identitySource){const id=String(p.id??'');counts.set(id,(counts.get(id)??0)+1);}
 return players.map(p=>({...p,identityDuplicate:counts.get(String(p.id??''))>1,rosterRating:counts.get(String(p.id??''))>1?null:mlbRosterRating(performance,p,season,now)})).sort((a,b)=>{
  if(a.rosterRating&&b.rosterRating){const difference=b.rosterRating.r.percentile-a.rosterRating.r.percentile;if(difference)return difference;}
  else if(a.rosterRating||b.rosterRating)return a.rosterRating?-1:1;
  return String(a.roster?.name??'').localeCompare(String(b.roster?.name??''))||String(a.name??'').localeCompare(String(b.name??''));
 });
}
export function mlbCompactStats(performance,id){
 const specs={hitting:[['avg','打擊率 AVG'],['homeRuns','全壘打 HR'],['rbi','打點 RBI'],['ops','OPS']],pitching:[['era','防禦率 ERA'],['inningsPitched','局數 IP'],['strikeOuts','三振 SO'],['whip','WHIP']]};
 const rows=['hitting','pitching'].flatMap(group=>{const source=performance?.groups?.[group],stat=performance?.seasonStats?.[group]?.[String(id)]?.stat;if(!source?.season||!stat||!['ok','stale'].includes(source.status))return [];
  const observed=Date.parse(source.observedAt),stale=source.status==='stale'||source.stale||!Number.isFinite(observed)||observed>Date.now()||Date.now()-observed>24*3600000;
  return [`<section><small>${n(source.season)} ${group==='hitting'?'打擊':'投球'}${stale?' · 舊資料':''}</small><div class="roster-compact-stats">${specs[group].map(([key,label])=>`<div><strong>${n(stat[key])}</strong><span>${esc(label)}</span></div>`).join('')}</div></section>`];
 });
 return rows.join('')||'<p class="roster-compact-warning">球季數據暫無資料</p>';
}
export function renderMlbRoster(db,ctx){
 const {root,teamName,playerName,formatTime,performance}=ctx;
 let q='',team='',pos='',page=0;const all=(db?.teams??[]).flatMap(t=>(t.players??[]).map(p=>({...p,roster:t})));
 root.innerHTML=`<nav class="people-tabs" aria-label="聯盟"><a href="#rosters">NBA</a><a aria-current="page" href="#rosters/mlb">MLB</a><a href="./transfers.html?league=MLB">轉隊紀錄</a></nav><h1>MLB 球員資料庫</h1><details class="people-disclosure"><summary>名單與評分來源 · ${n(db?.availableTeams??0)}/30 隊</summary><div class="people-disclosure-body">${playerNameCreditHtml}<p>MLB 官方 40 人名單，${n(db?.players??0)} 位球員紀錄。</p><p>${esc(db?.limitations??'名單暫時無法取得，等待更新。')} 名單可能包含休賽季人員，不等於當天出賽。</p><p>依當季同角色百分位排序：打者比較 OPS，先發與後援分別比較 ERA。不同角色的百分位不能當作跨角色的全面實力比較。二刀流優先依打擊評級排序；打擊無有效評級時依投球評級。樣本不足、球季不符或資料過期者排在後面。</p><p>MLB 評分與名單的來源、取得時間及各組樣本條件可在各球員的資料來源或完整資料頁查看。</p></div></details><div class="filter-row roster-filters"><label class="search">⌕ <input id="mlbr-search" type="search" aria-label="搜尋球員或球隊" placeholder="搜尋球員或球隊…"></label><label class="field-label">球隊<select id="mlbr-team"><option value="">全部球隊</option>${(db?.teams??[]).map(t=>`<option value="${n(t.teamId)}">${esc(teamName(t.name))}</option>`).join('')}</select></label><label class="field-label">位置<select id="mlbr-position"><option value="">全部位置</option>${[...new Set(all.map(p=>p.position).filter(Boolean))].sort().map(p=>`<option value="${esc(p)}">${esc(positions[p]??p)}</option>`).join('')}</select></label></div><div id="mlbr-results" aria-live="polite"></div>`;
 const results=root.querySelector('#mlbr-results');
 const render=()=>{
  const matching=all.filter(p=>(!team||String(p.teamId)===team)&&(!pos||p.position===pos)&&`${p.name} ${playerName(p.name,p.id)} ${teamName(p.roster.name)} ${p.jersey??''}`.toLowerCase().includes(q.trim().toLowerCase()));
  const rows=sortMlbRoster(matching,performance,db?.season,Date.now(),all),max=Math.max(0,Math.ceil(rows.length/24)-1);page=Math.max(0,Math.min(page,max));
  results.innerHTML=`<p class="result-label">${rows.length} 位球員 · 第 ${page+1} / ${max+1} 頁 · 同角色百分位排序</p><div class="roster-grid people-roster-grid">${rows.slice(page*24,page*24+24).map(p=>{
   const zh=playerName(p.name,p.id),selected=p.rosterRating,rosterTime=Date.parse(p.roster.observedAt),rosterStale=p.roster.stale||!Number.isFinite(rosterTime)||rosterTime>Date.now()||Date.now()-rosterTime>24*3600000;
   const role=selected?.group==='hitting'?'打擊 OPS':selected?.r.role==='starter'?'先發 ERA':'後援 ERA';
   const profileHref=`#player/mlb/${encodeURIComponent(p.id)}`;
   const fullTeam=teamName(p.roster.name),shortTeam=fullTeam.split(' / ')[0];
   const position=positions[p.position]??p.position??'位置待確認';
   const initials=String(p.name??'').trim().split(/\s+/).slice(0,2).map(part=>part.charAt(0)).join('');
   const sourceRows=['hitting','pitching'].flatMap(group=>{const source=performance?.groups?.[group],record=performance?.seasonStats?.[group]?.[String(p.id)];if(!source?.season||!record)return [];const observed=Date.parse(source.observedAt),stale=source.status==='stale'||source.stale||!Number.isFinite(observed)||observed>Date.now()||Date.now()-observed>24*3600000;return [`<p>${n(source.season)} ${group==='hitting'?'打擊':'投球'}資料 · 取得 ${esc(formatTime(source.observedAt))}${stale?' · 舊資料或時間待核對':''} · ${link(source.source,'MLB 統計來源')}</p>`];});
   return `<article class="roster-card">
    <div class="roster-compact-head">
     <a class="roster-headshot" href="${profileHref}" aria-label="查看 ${esc(p.name)} 球員資料"><span aria-hidden="true">${esc(initials)}</span><img src="https://img.mlbstatic.com/mlb-photos/image/upload/w_120,q_auto:best/v1/people/${encodeURIComponent(p.id)}/headshot/67/current" alt="" loading="lazy" onerror="this.hidden=true"></a>
     <div class="roster-identity"><strong><a class="people-player-link" href="${profileHref}">${esc(zh||p.name)}</a> <span class="jersey-number">#${n(p.jersey)}</span></strong>${zh&&zh!==p.name?`<small>${esc(p.name)}</small>`:''}</div>
     <span class="roster-grade${selected?'':' roster-grade-pending'}" aria-label="${selected?`表現等級 ${esc(selected.r.grade)}`:'表現等級待評'}">${selected?esc(selected.r.grade):'待評'}</span>
    </div>
    <div class="roster-compact-meta"><span title="${esc(fullTeam)}"><span class="team-icon"><img src="https://www.mlbstatic.com/team-logos/${encodeURIComponent(p.teamId)}.svg" alt="" loading="lazy" onerror="this.hidden=true"></span><strong>${esc(shortTeam)}</strong></span><span title="${esc(position)}">${esc(position.split(' / ')[0])}</span></div>
    ${selected?`<p class="roster-compact-score">${p.position==='TWP'?'排序依據 · ':''}${role} 百分位 <strong>${selected.r.percentile.toFixed(0)}</strong></p>`:''}
    ${mlbCompactStats(performance,p.id)}
    ${rosterStale?'<p class="roster-compact-warning">名單資料過期或時間待核對</p>':''}
    ${p.identityDuplicate?'<p class="roster-compact-warning">球員出現在多筆名單，身分待核對</p>':''}
    <div class="roster-card-actions"><a class="roster-compact-link" href="${profileHref}">查看完整球員資料 →</a>
     <details class="roster-compact-details"><summary>資料來源與時間</summary>
      <p>${esc(position)}</p>
      ${mlbRatingSummary(performance,p.id,db?.season)}
      <p>球隊名單取得 ${esc(formatTime(p.roster.observedAt))}${rosterStale?' · 舊資料或時間待核對':''} · ${link(p.roster.source,'MLB 名單來源')}</p>
      ${sourceRows.join('')}
     </details>
    </div>
   </article>`;
  }).join('')}</div><div class="roster-pagination"><button id="mlbr-prev" ${page===0?'disabled':''}>← 上一頁</button><span>${page+1} / ${max+1}</span><button id="mlbr-next" ${page>=max?'disabled':''}>下一頁 →</button></div>`;
  results.querySelector('#mlbr-prev').onclick=()=>{page--;render();};results.querySelector('#mlbr-next').onclick=()=>{page++;render();};
 };
 root.querySelector('#mlbr-search').oninput=e=>{q=e.target.value;page=0;render();};root.querySelector('#mlbr-team').onchange=e=>{team=e.target.value;page=0;render();};root.querySelector('#mlbr-position').onchange=e=>{pos=e.target.value;page=0;render();};render();
}
const STATS={hitting:[['gamesPlayed','出賽 / G'],['atBats','打數 / AB'],['hits','安打 / H'],['runs','得分 / R'],['doubles','二壘安打 / 2B'],['triples','三壘安打 / 3B'],['baseOnBalls','保送 / BB'],['strikeOuts','三振 / SO'],['homeRuns','全壘打 / HR'],['rbi','打點 / RBI'],['stolenBases','盜壘 / SB'],['avg','打擊率 / AVG'],['obp','上壘率 / OBP'],['slg','長打率 / SLG'],['ops','整體攻擊 / OPS']],pitching:[['gamesPlayed','出賽 / G'],['gamesStarted','先發 / GS'],['wins','勝 / W'],['losses','敗 / L'],['era','防禦率 / ERA'],['inningsPitched','投球局數 / IP'],['strikeOuts','三振 / SO'],['baseOnBalls','保送 / BB'],['hits','被安打 / H'],['runs','失分 / R'],['earnedRuns','自責分 / ER'],['homeRuns','被全壘打 / HR'],['whip','每局上壘 / WHIP'],['saves','救援 / SV']]};
export function parseMlbProfile(body,id,season){const person=body?.people?.filter(p=>String(p.id)===String(id));if(person?.length!==1||!person[0].fullName)throw Error('球員身分不符');const p=person[0],groups=(p.stats??[]).filter(x=>x.type?.displayName==='season'&&STATS[x.group?.displayName]);const stats=groups.flatMap(g=>(g.splits??[]).filter(s=>s.season===String(season)&&s.stat).map(s=>({group:g.group.displayName,team:s.team?.name??null,stat:s.stat})));return {name:p.fullName,age:p.currentAge??null,height:p.height??null,weight:p.weight??null,stats};}
export async function fetchMlbProfile(id,season,fetcher=fetch){const urlFor=y=>`https://statsapi.mlb.com/api/v1/people/${encodeURIComponent(id)}?hydrate=stats(group=[hitting,pitching],type=season,season=${encodeURIComponent(y)})`;const read=async y=>{const url=urlFor(y),r=await fetcher(url,{signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('來源不可用');return {details:parseMlbProfile(await r.json(),id,y),url,season:y};};const current=await read(season);if(current.details.stats.length)return {...current,fallback:false};const previous=await read(season-1);return previous.details.stats.length?{...previous,fallback:true}: {...current,fallback:false};}

const GAME_STATS={hitting:[['atBats','打數 / AB'],['runs','得分 / R'],['hits','安打 / H'],['doubles','二壘安打 / 2B'],['triples','三壘安打 / 3B'],['homeRuns','全壘打 / HR'],['rbi','打點 / RBI'],['baseOnBalls','保送 / BB'],['strikeOuts','三振 / SO'],['stolenBases','盜壘 / SB']],pitching:[['inningsPitched','投球局數 / IP'],['hits','被安打 / H'],['runs','失分 / R'],['earnedRuns','自責分 / ER'],['baseOnBalls','保送 / BB'],['strikeOuts','三振 / SO'],['homeRuns','被全壘打 / HR'],['numberOfPitches','投球數 / P']]};
export function parseMlbGameLog(body,season){
 if(!Array.isArray(body?.stats))throw Error('逐場資料結構不符');
 return body.stats.flatMap(group=>{const kind=group.group?.displayName;if(group.type?.displayName!=='gameLog'||!GAME_STATS[kind])return [];if(!Array.isArray(group.splits))throw Error('逐場資料結構不符');
 return group.splits.map(row=>{if(row.season!==String(season)||!/^\d{4}-\d{2}-\d{2}$/.test(row.date??'')||!row.stat||typeof row.stat!=='object')throw Error('逐場球季或日期不符');return {group:kind,date:row.date,opponent:row.opponent?.name??null,team:row.team?.name??null,gameId:row.game?.gamePk??null,stat:row.stat};});}).sort((a,b)=>b.date.localeCompare(a.date)||String(b.gameId??'').localeCompare(String(a.gameId??'')));
}
export async function fetchMlbGameLog(id,season,fetcher=fetch){
 if(!/^\d+$/.test(String(id))||!/^\d{4}$/.test(String(season)))throw Error('球員或球季不符');
 const url=`https://statsapi.mlb.com/api/v1/people/${encodeURIComponent(id)}/stats?stats=gameLog&group=hitting,pitching&season=${encodeURIComponent(season)}&gameType=R`;
 const response=await fetcher(url,{signal:AbortSignal.timeout(15000)});if(!response.ok)throw Error('逐場資料來源不可用');return {url,season,rows:parseMlbGameLog(await response.json(),season),observedAt:new Date().toISOString()};
}
export function renderMlbGameLog(result,formatTime,teamName=x=>x){
 const tables=['hitting','pitching'].flatMap(group=>{const rows=result.rows.filter(row=>row.group===group);if(!rows.length)return [];const columns=GAME_STATS[group];return [`<h3>${group==='hitting'?'打擊 / Batting':'投球 / Pitching'}</h3><div class="table-wrap"><table><thead><tr><th>日期 / Date</th><th>對手 / Opponent</th><th>球隊 / Team</th>${columns.map(([,label])=>`<th>${esc(label)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr><td>${n(row.date)}</td><td>${n(row.opponent?teamName(row.opponent):null)}</td><td>${n(row.team?teamName(row.team):null)}</td>${columns.map(([key])=>`<td>${n(row.stat[key])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`];});
 return `<h2>${n(result.season)} 逐場紀錄 / Game log</h2>${tables.length?tables.join(''):'<p>此球季沒有可取得的 MLB 例行賽逐場紀錄。</p>'}<p>日期為 MLB 賽事日期；資料讀取 ${esc(formatTime(result.observedAt))}（台灣時間） · ${link(result.url,'MLB 逐場資料來源')}</p>`;
}
export async function renderMlbProfile(db,id,ctx){const {root,teamName,playerName,formatTime,performance}=ctx,entry=rosterPlayer(db,id);if(!entry)return false;const {player:p,roster:t}=entry,season=db.season,url=`https://statsapi.mlb.com/api/v1/people/${encodeURIComponent(id)}?hydrate=stats(group=[hitting,pitching],type=season,season=${encodeURIComponent(season)})`,zh=playerName(p.name,p.id);root.innerHTML=`<a href="#rosters/mlb">← 返回 MLB 球員資料庫</a><section class="profile-hero"><img src="https://img.mlbstatic.com/mlb-photos/image/upload/w_120,q_auto:best/v1/people/${encodeURIComponent(id)}/headshot/67/current" alt="${esc(p.name)}" onerror="this.hidden=true"><div><h1>${esc(zh||p.name)} #${n(p.jersey)}</h1>${zh&&zh!==p.name?`<p class="profile-name-en">${esc(p.name)}</p>`:''}<div class="player-team-info"><span class="team-icon"><img src="https://www.mlbstatic.com/team-logos/${encodeURIComponent(t.teamId)}.svg" alt="" onerror="this.hidden=true"></span><div><strong>${esc(teamName(t.name))}</strong></div></div><p class="profile-basics">${esc(positions[p.position]??p.position??'位置待確認')}${t.stale?' · 名單過期':''}</p>${mlbRatingSummary(performance,id,season)}</div></section><section class="people-profile-overview"><h2>球季重點</h2>${mlbCompactStats(performance,id)}</section><details class="people-disclosure"><summary>球員評分</summary><div class="people-disclosure-body">${mlbRatingDetails(performance,id)}</div></details><details class="people-disclosure"><summary id="mlbr-season-label">${n(season)} 完整球季數據</summary><div class="people-disclosure-body" id="mlbr-profile-stats">正在取得 MLB 官方資料…</div></details><details class="people-disclosure"><summary>逐場比賽</summary><section class="people-disclosure-body" id="mlbr-game-log" aria-live="polite">正在取得 MLB 逐場紀錄…</section></details><details class="people-disclosure"><summary>球員資料來源</summary><div class="people-disclosure-body"><p>40 人名單與當日出賽狀態各自更新。例行賽球隊依統計來源顯示。</p><p>名單取得 ${esc(formatTime(t.observedAt))} · ${link(p.profile,'MLB 球員資料')} · ${link(t.source,'球隊名單來源')}</p></div></details>`;
 try{const result=await fetchMlbProfile(id,season),details=result.details;
 void fetchMlbGameLog(id,result.season).then(log=>{if(location.hash!==`#player/mlb/${id}`)return;const node=root.querySelector('#mlbr-game-log');if(node)node.innerHTML=renderMlbGameLog(log,formatTime,teamName);}).catch(()=>{if(location.hash!==`#player/mlb/${id}`)return;const node=root.querySelector('#mlbr-game-log');if(node)node.innerHTML='<h2>逐場紀錄 / Game log</h2><p>MLB 逐場資料暫時無法讀取，請稍後再試。</p>';});const title=root.querySelector('#mlbr-season-label');if(title&&result.fallback)title.textContent=`${result.season} 球季數據（前一季）`;if(location.hash!==`#player/mlb/${id}`)return true;const el=root.querySelector('#mlbr-profile-stats');if(!el)return true;el.innerHTML=details.stats.length?details.stats.map(g=>`<section><h3>${g.group==='hitting'?'打擊 / Hitting':'投球 / Pitching'} · ${esc(g.team??'球隊待確認')}</h3><div class="team-stat-grid">${STATS[g.group].map(([k,l])=>`<article><span>${esc(l)}</span><strong>${n(g.stat[k])}</strong></article>`).join('')}</div></section>`).join('')+`<p>MLB 官方資料於 ${esc(formatTime(new Date().toISOString()))} 讀取 · ${link(result.url,'統計資料來源')}</p>`:'<p>此球員沒有可核對的本季及前一季打擊或投球統計。</p>';}catch{const el=root.querySelector('#mlbr-profile-stats');if(el)el.innerHTML=`<p>MLB 官方數據暫時無法讀取，請稍後重試。${link(url,'資料來源')}</p>`;const log=root.querySelector('#mlbr-game-log');if(log)log.innerHTML='<h2>逐場紀錄 / Game log</h2><p>球季資料暫時無法讀取，逐場紀錄尚未載入。</p>';}return true;}
