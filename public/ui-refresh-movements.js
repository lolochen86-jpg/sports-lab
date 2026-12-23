import { movements, movementReviewDate } from './movements.js';
import { transferGroupCard, transferGroups, transferRoster } from './transfers.js?v=history-dashboard';

const pageSize = 24;
const injuryFilters = [
  ['known', '明確狀態', row => row.status !== 'UNKNOWN'],
  ['all', '全部', () => true],
  ['out', '缺陣', row => row.status === 'OUT'],
  ['pending', '出賽未定', row => ['QUESTIONABLE', 'DOUBTFUL', 'PROBABLE', 'DAY_TO_DAY'].includes(row.status)],
  ['conflict', '來源衝突', row => row.comparison === 'conflict'],
  ['unknown', '未確認', row => row.status === 'UNKNOWN'],
  ['lineup', '先發資訊', row => row.expectedLineup || row.confirmedLineup],
];

export function renderInjuryWorkspace(root, data, {playerName, teamName, renderRows, banner = '', initialFilter = 'known', onFilterChange}) {
  const rows = data.injuries ?? [];
  let mode = injuryFilters.some(([key]) => key === initialFilter) ? initialFilter : 'known';
  const searchable = rows.map(row => ({
    row,
    terms: `${row.player} ${playerName(row)} ${teamName(row.team)}`.toLowerCase(),
  }));
  root.innerHTML = `<section class="injury-workspace">
    <h1>傷病與出賽</h1>
    ${banner}
    <div class="injury-workspace-controls">
      <label class="search"><input type="search" id="injury-search" placeholder="搜尋球員或球隊…" aria-label="搜尋球員或球隊"></label>
      <div class="injury-workspace-filters" role="group" aria-label="出賽狀態">
        ${injuryFilters.map(([key, label, check]) => `<button type="button" data-availability-filter="${key}" aria-pressed="${key === mode}">${label} <b>${rows.filter(check).length}</b></button>`).join('')}
      </div>
    </div>
    <details class="people-disclosure injury-workspace-notes">
      <summary>通報與先發判讀</summary>
      <div class="people-disclosure-body"><p>來源以球隊公告為準。部分 ESPN 紀錄與 RotoWire 同源。官方 PDF 提供原始報告，還沒有整合成球員共識。未列傷病的球員仍可能缺陣。</p></div>
    </details>
    <p class="injury-workspace-count" role="status"></p>
    <div id="injury-results"></div>
  </section>`;
  const input = root.querySelector('#injury-search');
  const results = root.querySelector('#injury-results');
  const count = root.querySelector('.injury-workspace-count');
  const controls = [...root.querySelectorAll('[data-availability-filter]')];
  let cutoff = pageSize;
  function render() {
    const query = input.value.trim().toLowerCase();
    const statusFilter = injuryFilters.find(([key]) => key === mode)[2];
    const filtered = searchable.filter(({row, terms}) => terms.includes(query) && statusFilter(row)).map(({row}) => row);
    count.textContent = `${filtered.length} 筆`;
    results.innerHTML = renderRows(filtered.slice(0, cutoff))
      + (cutoff < filtered.length ? `<button type="button" class="subtle people-show-more" id="injury-more">顯示更多 · ${cutoff}/${filtered.length}</button>` : '');
    results.querySelector('#injury-more')?.addEventListener('click', () => {
      cutoff += pageSize;
      render();
      results.querySelector('#injury-more')?.focus();
    });
  }
  input.addEventListener('input', () => { cutoff = pageSize; render(); });
  for (const button of controls) {
    button.addEventListener('click', () => {
      mode = button.dataset.availabilityFilter;
      onFilterChange?.(mode);
      controls.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
      cutoff = pageSize;
      render();
    });
  }
  render();
}

const periods = {NBA: '2026 年休賽季', MLB: '2026–27 休賽季'};
const transactionSources = {
  NBA: ['https://www.nba.com/news/2026-offseason-trade-tracker', 'NBA 官方交易清單'],
  MLB: ['https://www.mlb.com/news/mlb-2026-2027-free-agents-trades-offseason-transaction-tracker', 'MLB 官方休賽季追蹤'],
};

export function renderMovementWorkspace(root, data, {league, shortTeam} = {}) {
  const selected = league === 'MLB' ? 'MLB' : 'NBA';
  const roster = transferRoster(data).filter(row => row.league === selected);
  const [source, sourceName] = transactionSources[selected];
  const tabs = ['NBA', 'MLB'].map(item => `<a href="#movements/${item}" class="${item === selected ? 'move-active' : ''}"${item === selected ? ' aria-current="page"' : ''}>${item}</a>`).join('');
  root.innerHTML = `<section class="transfer-workspace">
    <h1>球員轉隊</h1>
    <div class="transfer-workspace-controls">
      <nav class="people-tabs move-leagues" aria-label="聯盟">${tabs}</nav>
      <label class="search"><input id="movement-search" type="search" placeholder="搜尋球員、球隊或日期" aria-label="搜尋球員、球隊或日期"></label>
      <a class="transfer-workspace-advanced" href="./transfers.html?league=${selected}">年份與方式篩選</a>
    </div>
    <details class="people-disclosure transfer-workspace-notes">
      <summary>${periods[selected]} · 資料範圍</summary>
      <div class="people-disclosure-body"><p>人工核對 ${movementReviewDate}。日期依美國交易公告，只整理已有來源的部分紀錄。</p><p><a href="${source}" target="_blank" rel="noopener noreferrer">${sourceName}</a></p></div>
    </details>
    <p class="transfer-workspace-count" role="status"></p>
    <div id="movement-results"></div>
  </section>`;
  const input = root.querySelector('#movement-search');
  const count = root.querySelector('.transfer-workspace-count');
  const results = root.querySelector('#movement-results');
  let cutoff = pageSize;
  function render() {
    const groups = transferGroups(movements, {league: selected, query: input.value});
    count.textContent = `${groups.length} 人`;
    results.innerHTML = groups.slice(0, cutoff).map(group => transferGroupCard(group, roster, {shortTeam, profileRoot: ''})).join('')
      || '<p class="empty">沒有符合條件的轉隊紀錄。</p>';
    if (cutoff < groups.length) {
      results.insertAdjacentHTML('beforeend', `<button type="button" class="subtle people-show-more" id="movement-more">顯示更多 · ${cutoff}/${groups.length}</button>`);
      results.querySelector('#movement-more').addEventListener('click', () => {
        cutoff += pageSize;
        render();
        results.querySelector('#movement-more')?.focus();
      });
    }
  }
  input.addEventListener('input', () => { cutoff = pageSize; render(); });
  render();
}
