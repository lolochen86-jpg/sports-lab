import { gamesBehind, orderConference } from './playoff-race.js';
import { rosterStatus, teamScores } from './team-readiness.js';

const ONE_DAY = 86400000;
const divisions = {201:'美聯東區',202:'美聯中區',200:'美聯西區',204:'國聯東區',205:'國聯中區',203:'國聯西區'};

function validSnapshot(snapshot, now) {
  return snapshot && !snapshot.stale && now - Date.parse(snapshot.observedAt) <= ONE_DAY;
}

function marginText(row, threshold) {
  const value = gamesBehind(row, threshold);
  if (!Number.isFinite(value) || value === 0) return '—';
  return `${value < 0 ? '領先' : '落後'} ${Math.abs(value).toFixed(1)} 場`;
}

export function renderPlayoffRace(data, league, helpers, now = Date.now()) {
  const {heading, esc, link, fmt, empty, infoBanner, compactEvidence, teamText, shortTeam, teamLogo, mlbTeamName} = helpers;
  const region = helpers.region === 'west' ? 'west' : 'east';
  const tabs = [
    ['NBA','east','#playoffs/NBA','NBA 東區'],
    ['NBA','west','#playoffs/NBA/west','NBA 西區'],
    ['MLB',null,'#playoffs/MLB','MLB'],
  ];
  const tabLinks = tabs.map(([key, side, href, text]) => {
    const current = key === league && (side === region || side === null);
    return `<a href="${href}"${current ? ' aria-current="page"' : ''}>${text}</a>`;
  }).join('');
  const menu = `<nav class="compact-tabs ui-playoff-tabs" aria-label="季後賽聯盟與分區">${tabLinks}</nav>`;
  const title = heading('PLAYOFF','季後賽衝刺榜','') + menu;
  const nba = data.nbaConferenceStandings;
  const mlb = data.leaderboards?.standings;

  function board(name, rows, rowHtml) {
    return `<section class="ui-playoff-board">
      <h2>${esc(name)}</h2>
      <div class="ui-playoff-columns" aria-hidden="true"><span>名次</span><span>球隊</span><span>勝敗</span><span>勝率</span><span>分數</span><span></span></div>
      <ol>${rows.map(rowHtml).join('')}</ol>
    </section>`;
  }

  function renderRow(rowData, rank, token, score, evidence) {
    const hasRate = Number.isFinite(rowData.pct) && rowData.pct >= 0 && rowData.pct <= 1;
    const percentage = hasRate ? (rowData.pct * 100).toFixed(1) : null;
    const rate = hasRate ? `<strong>${percentage}%</strong><i aria-hidden="true" style="--playoff-rate:${percentage}%"></i>` : '—';
    const points = Number.isFinite(score) ? score.toFixed(1) : '—';
    return `<li><details class="ui-playoff-row">
      <summary>
        <span class="ui-playoff-rank" aria-label="第 ${esc(rank)} 名">${esc(rank)}</span>${token}
        <span class="ui-playoff-record">${esc(rowData.wins)}–${esc(rowData.losses)}</span>
        <span class="ui-playoff-rate" aria-label="勝率 ${percentage === null ? '待確認' : `${percentage}%`}">${rate}</span>
        <span class="ui-playoff-score" aria-label="分數 ${points}">${points}</span>
        <span class="ui-playoff-chevron" aria-hidden="true"></span>
      </summary>
      <div class="ui-playoff-evidence">${evidence}</div>
    </details></li>`;
  }

  if (league === 'NBA') {
    if (!nba?.groups || !validSnapshot(nba, now)) return title + empty('NBA 戰績不可用或已過期');
    const info = teamScores(nba.groups);
    const group = nba.groups.find(g => g.name === (region === 'east' ? 'Eastern Conference' : 'Western Conference'));
    if (!group) return title + empty('NBA 分區戰績不可用');
    const rows = orderConference(group.rows);
    const standings = board(region === 'east' ? '東區戰績' : '西區戰績', rows, r => {
      const roster = rosterStatus(r.team, data.rosterDatabase, data.injuries, data.generatedAt, now);
      const rosterInfo = roster
        ? `<p>缺陣 ${roster.out} · 待定 ${roster.uncertain} · 未確認 ${roster.unknown}／名單 ${roster.total}<br>名單 ${fmt(roster.observedAt)} · ${link(roster.source, '來源')}</p>`
        : '<p>陣容資料不足</p>';
      const details = `<dl>
        <div><dt>距第 6</dt><dd>${marginText(r, rows[5])}</dd></div>
        <div><dt>距第 10</dt><dd>${marginText(r, rows[9])}</dd></div>
        <div><dt>剩餘</dt><dd>${Math.max(0, 82 - r.wins - r.losses)} 場</dd></div>
        <div><dt>近十場</dt><dd>${esc(r.lastTen ?? '—')}</dd></div>
        <div><dt>連續戰績</dt><dd>${esc(r.streak ?? '—')}</dd></div>
      </dl>${rosterInfo}<p>可補強人數待確認</p>`;
      const token = `<span class="ui-playoff-team" title="${esc(teamText(r.team))}">${teamLogo(r.team)}<strong>${esc(shortTeam(r.team))}</strong></span>`;
      return renderRow(r, r.rank, token, info.scores[r.team]?.score, details);
    });
    const source = compactEvidence('資料來源與分數方法', `
      <p>${fmt(nba.observedAt)} 取得（台灣時間） · ${link(nba.source, 'ESPN 分區戰績')}</p>
      <p>勝率相同並列，尚未套用官方同分規則。第 6、10 名分界僅供觀察。剩餘按 82 場計算；實際席次依聯盟規則。</p>
      <p>${info.sample} 隊同快照的勝率、場均得分、場均失分百分位各占三分之一，滿分 100。場均受節奏影響，傷病及名單另外保留。正式及雙向合約資料不足，無法可靠計算空位。<a href="#injuries">查看傷病</a></p>`);
    return title + `<p class="compact-note">${esc(nba.season)} · 暫列戰績</p>` + standings + source + infoBanner();
  }

  if (league !== 'MLB' || !mlb?.rows || !validSnapshot(mlb, now)) return title + empty('MLB 戰績不可用或已過期');
  const info = teamScores([{rows:mlb.rows.map(r => ({
    team:String(r.teamId), pct:r.pct,
    pointsFor:Number.isFinite(r.runsScored) && r.games > 0 ? r.runsScored / r.games : null,
    pointsAgainst:Number.isFinite(r.runsAllowed) && r.games > 0 ? r.runsAllowed / r.games : null,
  }))}]);
  const nearEnd = mlb.rows.every(r => r.games >= 160);
  const standings = Object.entries(divisions).map(([id,name]) => {
    const rows = mlb.rows.filter(r => String(r.division) === id).sort((a,b) => Number(a.divisionRank ?? 99) - Number(b.divisionRank ?? 99));
    return board(name, rows, r => {
      const full = mlbTeamName(r.name);
      const token = `<span class="ui-playoff-team" title="${esc(full)}"><img width="28" height="28" src="https://www.mlbstatic.com/team-logos/${encodeURIComponent(r.teamId)}.svg" alt="" loading="lazy" onerror="this.hidden=true"><strong>${esc(full.split(' / ')[0])}</strong></span>`;
      return renderRow(r, r.divisionRank ?? '—', token, info.scores[String(r.teamId)]?.score, `<p>${r.games} 場 · 陣容資料不足 · 可補強人數待確認</p>`);
    });
  }).join('');
  const source = compactEvidence('資料來源與分數方法', `
    <p>${fmt(mlb.observedAt)} 取得 · ${link(mlb.source, 'MLB 官方分區')}</p>
    <p>保留官方例行賽排名；季後賽、外卡及晉級須另查。</p>
    <p>${info.sample} 隊的勝率、場均得分、場均失分百分位各占三分之一。分數未包含傷病。</p>`);
  return title + `<p class="compact-note">${esc(mlb.season)} 例行賽${nearEnd ? ' · 後段或已結束' : ''}</p><div class="ui-playoff-grid">${standings}</div>` + source;
}
