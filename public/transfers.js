import {movements,movementReviewDate} from './movements.js';
import {teams} from './localization.js';
import {playerChineseText} from './player-names.js?v=20261111';
import {transferJerseys,validJersey} from './transfer-jerseys.js?v=20261114';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function clubInfo(name,league){return Object.entries(teams[league]??{}).find(([code,t])=>code===name||t.en===name||t.zh===name)?.[1]??{zh:name,en:name};}
export function transferRows(rows,{league='NBA',query='',year='',type=''}={}){const q=query.trim().toLowerCase();return rows.filter(r=>r.league===league&&(!year||r.date.startsWith(year+'-'))&&(!type||r.type===type)&&`${r.name} ${r.zh??playerChineseText({name:r.name,league:r.league})} ${r.from} ${r.to} ${clubInfo(r.from,r.league).zh} ${clubInfo(r.to,r.league).zh} ${r.date}`.toLowerCase().includes(q)).sort((a,b)=>b.date.localeCompare(a.date)||a.name.localeCompare(b.name));}
const personKey=r=>`${r.league}:${String(r.name).normalize('NFKC').trim().toLowerCase()}`;
const sameClub=(a,b,league)=>clubInfo(a,league).en===clubInfo(b,league).en;
// Filter players, then keep their full recorded history so a filter cannot invent a direct move.
export function transferGroups(rows,filters={}){
 const matched=new Set(transferRows(rows,filters).map(personKey)),groups=new Map();
 for(const r of rows){const key=personKey(r);if(!matched.has(key))continue;const list=groups.get(key)??[];if(!list.some(x=>x.date===r.date&&x.from===r.from&&x.to===r.to&&x.type===r.type&&x.source===r.source))list.push(r);groups.set(key,list);}
 return [...groups.values()].map(records=>{records.sort((a,b)=>b.date.localeCompare(a.date)||a.from.localeCompare(b.from));const latest=records[0],chain=[latest.to,latest.from];let gap=false;for(const r of records.slice(1)){if(!sameClub(chain.at(-1),r.to,r.league)){gap=true;break;}chain.push(r.from);}return {...latest,records,chain,gap};}).sort((a,b)=>b.date.localeCompare(a.date)||a.name.localeCompare(b.name));
}
export function jerseyForStop(group,index,player,now=Date.now(),history=transferJerseys){
 const team=group.chain[index],time=Date.parse(player?.observedAt);
 if(index===0&&player&&personKey(player)===personKey(group)&&sameClub(player.team,team,group.league)&&!player.stale&&Number.isFinite(time)&&time<=now&&now-time<86400000&&validJersey(player.jersey))return {number:String(player.jersey),source:player.rosterSource??player.profile,asOf:player.observedAt,current:true};
 // Each historical stop is bounded by its arrival/departure dates, including repeat stints.
 const departure=index>0?group.records[index-1]?.date:null,arrival=group.records[index]?.date;
 const rows=history.filter(x=>personKey(x)===personKey(group)&&sameClub(x.team,team,group.league)&&validJersey(x.number)&&/^\d{4}-\d{2}-\d{2}$/.test(x.asOf)&&(!departure||x.asOf<departure)&&(!arrival||x.asOf>=arrival)&&typeof x.source==='string'&&x.source.startsWith('https://'));
 if(!rows.length)return null;rows.sort((a,b)=>b.asOf.localeCompare(a.asOf));const latest=rows[0];if(rows.some(x=>x.asOf===latest.asOf&&x.number!==latest.number))return null;return {...latest,current:false};
}
export function transferRoster(data){
 const fromLeague=(database,league)=>(database?.teams??[]).flatMap(team=>(team.players??[]).map(player=>({
  ...player,league,observedAt:team.observedAt,stale:team.stale,rosterSource:team.source,
 })));
 return [...fromLeague(data.rosterDatabase,'NBA'),...fromLeague(data.mlbRosterDatabase,'MLB')];
}
export function transferGroupCard(group,roster=[],{shortTeam,profileRoot='./'}={}){
 const matches=roster.filter(p=>personKey(p)===personKey(group)),p=matches.length===1?matches[0]:null;
 const now=Date.now(),observed=Date.parse(p?.observedAt),fresh=p&&!p.stale&&Number.isFinite(observed)&&observed<=now&&now-observed<86400000;
 const same=fresh&&sameClub(p.team,group.chain[0],group.league);
 const zh=group.zh??playerChineseText({name:group.name,id:p?.id,league:group.league});
 const profile=p?`${profileRoot}#player/${group.league.toLowerCase()}/${encodeURIComponent(p.id)}`:null;
 const photo=p?(group.league==='NBA'?`https://a.espncdn.com/i/headshots/nba/players/full/${encodeURIComponent(p.id)}.png`:`https://img.mlbstatic.com/mlb-photos/image/upload/w_120/v1/people/${encodeURIComponent(p.id)}/headshot/67/current`):null;
 const jerseyStops=group.chain.map((_,i)=>jerseyForStop(group,i,p,now));
 const club=(name,label,index)=>{
  const t=clubInfo(name,group.league),j=jerseyStops[index];
  const code=Object.keys(teams[group.league]??{}).find(code=>teams[group.league][code]===t);
  const displayed=code&&shortTeam?shortTeam(code,group.league):t.zh;
  return `<li class="history-stop"><small>${esc(label)}</small><span class="club" title="${esc(t.zh)}">${t.logo?`<img src="${esc(t.logo)}" alt="" loading="lazy" onerror="this.hidden=true">`:''}<strong>${esc(displayed)}</strong></span><span class="history-jersey${j?'':' pending'}"${j?'':' title="背號待補" aria-label="背號待補"'}>${j?`#${esc(j.number)}`:'—'}</span></li>`;
 };
 const labels=same?['現在','上一隊','上上隊']:['最近紀錄球隊','上一隊','上上隊'];
 const path=group.chain.map((name,i)=>club(name,labels[i]??`前 ${i} 隊`)).join('');
 const warning=group.gap||fresh&&!same;
 return `<article class="player-history transfer-history">
 <div class="history-heading"><div class="person">${photo?`<img src="${esc(photo)}" alt="" loading="lazy" onerror="this.hidden=true">`:''}<div><strong>${profile?`<a class="profile-link" href="${esc(profile)}">${esc(zh)}</a>`:esc(zh)}</strong><small>${esc(group.name)}</small></div></div>
 <div class="history-meta"><time datetime="${esc(group.date)}">${esc(group.date)}</time>${warning?'<small>路徑待核對</small>':''}</div></div>
 <ol class="history-track" ${group.chain.length>3?'tabindex="0" ':''}aria-label="球隊歷程，依紀錄由新到舊">${path}</ol>
 <details class="history-details"><summary>轉隊明細與來源 · ${group.records.length} 筆</summary>
 ${fresh&&!same?`<p>目前名單球隊：${esc(clubInfo(p.team,group.league).zh)}；與最近轉隊紀錄不同，缺少中間交易紀錄，未合併為連續路徑。</p>`:''}${!fresh?'<p>目前名單未取得或已過期；首欄為最近轉隊紀錄球隊。</p>':''}${group.gap?'<p>部分歷史銜接或同日先後待核對，已列在下方，未硬接成連續路徑。</p>':''}
 <ul class="history-receipts">${group.records.map(r=>`<li><time datetime="${esc(r.date)}">${esc(r.date)}</time> · ${esc(r.type.split(' / ')[0])} · ${esc(clubInfo(r.from,r.league).zh)} → ${esc(clubInfo(r.to,r.league).zh)} · ${sourceLink(r.source)}</li>`).join('')}
 ${jerseyStops.map((j,i)=>j?`<li>${esc(clubInfo(group.chain[i],group.league).zh)} 背號 #${esc(j.number)} · ${esc(j.asOf)} · ${sourceLink(j.source,'背號來源')}</li>`:'').join('')}</ul>${p?`<p>名單取得時間：${esc(p.observedAt??'未提供')}</p>`:''}</details></article>`;
}
const sourceLink=(url,label='官方公告')=>{try{const u=new URL(url);if(u.protocol==='https:'&&!u.username&&!u.password)return `<a href="${esc(u.href)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>`;}catch{}return '來源連結待確認';};
export function transferCard(r,roster=[]){const candidates=roster.filter(p=>p.league===r.league&&p.name===r.name),p=candidates.length===1?candidates[0]:null,zh=r.zh??playerChineseText({name:r.name,id:p?.id,league:r.league});const club=name=>{const t=clubInfo(name,r.league);return `<span class="club">${t.logo?`<img src="${esc(t.logo)}" alt="" loading="lazy" onerror="this.hidden=true">`:''}${esc(t.zh)}</span>`;};const profile=p?`./#player/${r.league.toLowerCase()}/${encodeURIComponent(p.id)}`:null;const photo=p?(r.league==='NBA'?`https://a.espncdn.com/i/headshots/nba/players/full/${p.id}.png`:`https://img.mlbstatic.com/mlb-photos/image/upload/w_120/v1/people/${p.id}/headshot/67/current`):null;return `<article class="transfer"><div class="date">${esc(r.date)}<small>${esc(r.type.split(' / ')[0])}</small></div><div class="person">${photo?`<img src="${esc(photo)}" alt="" loading="lazy" onerror="this.hidden=true">`:''}<div><strong>${esc(zh)}</strong><small>${esc(r.name)}</small></div></div><div class="path">${club(r.from)}<span aria-label="轉至">→</span>${club(r.to)}</div><div class="source">${sourceLink(r.source)}${profile?` · <a href="${esc(profile)}">查看目前球員資料 →</a>`:''}</div></article>`;}
async function start(){let league=new URLSearchParams(location.search).get('league')==='MLB'?'MLB':'NBA',roster=[];const $=s=>document.querySelector(s);const render=()=>{const rows=transferGroups(movements,{league,query:$('#query').value,year:$('#year').value,type:$('#type').value});$('#count').textContent=`${rows.length} 人`;$('#results').innerHTML=rows.map(r=>transferGroupCard(r,roster)).join('')||'<p>沒有符合條件的紀錄。</p>';};const selectLeague=l=>{league=l;document.querySelectorAll('[data-league]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.league===l)));const records=movements.filter(r=>r.league===l),dates=records.map(r=>r.date).sort();$('#year').innerHTML='<option value="">全部年份</option>'+[...new Set(dates.map(d=>d.slice(0,4)))].reverse().map(y=>`<option value="${y}">${y}</option>`).join('');$('#type').innerHTML='<option value="">全部方式</option>'+[...new Set(records.map(r=>r.type))].map(t=>`<option value="${esc(t)}">${esc(t.split(' / ')[0])}</option>`).join('');$('#coverage').textContent=`${l} 已整理 ${dates[0]??'—'} 至 ${dates.at(-1)??'—'}，既有紀錄人工整理日 ${movementReviewDate}。球員照片與個人頁連結依目前名單配對，不代表歷史背號或當時照片。`;render();};document.querySelectorAll('[data-league]').forEach(b=>b.onclick=()=>selectLeague(b.dataset.league));$('#query').oninput=render;$('#year').onchange=render;$('#type').onchange=render;selectLeague(league);try{const r=await fetch('./data/dashboard.json',{cache:'no-store',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('snapshot');roster=transferRoster(await r.json());render();}catch{/* 歷史轉隊資料可獨立查閱；不以現名單補造紀錄。 */}}
if(typeof document!=='undefined'&&document.body?.classList.contains('standalone-transfers'))void start();
