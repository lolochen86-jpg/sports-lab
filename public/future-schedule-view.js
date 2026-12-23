const sorts = [
  ['strength', '對手強度'],
  ['games', '場次'],
  ['rest', '最短休息']
];
const sortIds = new Set(sorts.map(([id]) => id));
const clock = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});
const dateTime = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei', timeStyle: 'short', dateStyle: 'short'
});
const weekday = new Intl.DateTimeFormat('zh-TW', {timeZone: 'Asia/Taipei', weekday: 'short'});
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[char]));
const shortDate = date => /^\d{4}-\d{2}-\d{2}$/.test(date ?? '')
  ? date.slice(5).replace('-', '/')
  : '—';
const countDays = value => Array.isArray(value) ? value.length : Number.isInteger(value) ? value : 0;
const strength = value => Number.isFinite(value) ? `${value > 0 ? '+' : ''}${value.toFixed(1)}` : '—';
const rest = value => Number.isInteger(value) && value >= 0 ? `${value} 天` : '—';
const haveDate = value => Number.isFinite(Date.parse(value));
const collected = value => haveDate(value) ? dateTime.format(new Date(value)) : '時間待確認';

function linked(url, label) {
  try {
    const destination = new URL(url);
    if (destination.protocol === 'https:' && !destination.username && !destination.password) {
      return `<a href="${esc(destination.href)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>`;
    }
  } catch {}
  return esc(label);
}

function ordered(rows, sort) {
  // Missing strength or rest always follows the teams with usable data.
  return rows.slice().sort((a, b) => {
    if (sort === 'games') return b.gamesCount - a.gamesCount || a.team.localeCompare(b.team);
    const aValue = sort === 'rest' ? a.minRestDays : a.opponentStrength;
    const bValue = sort === 'rest' ? b.minRestDays : b.opponentStrength;
    const aKnown = Number.isFinite(aValue);
    const bKnown = Number.isFinite(bValue);
    if (aKnown !== bKnown) return aKnown ? -1 : 1;
    if (aKnown && aValue !== bValue) return sort === 'rest' ? aValue - bValue : bValue - aValue;
    return b.gamesCount - a.gamesCount || a.team.localeCompare(b.team);
  });
}

function filterRows(rows, helpers, state) {
  const normalize = text => String(text ?? '').normalize('NFKC').trim().toLowerCase();
  const query = normalize(state.query);
  const matches = row => [row.team, helpers.teamName?.(row.team), helpers.teamSearchName?.(row.team)]
    .some(name => normalize(name).includes(query));
  const matching = query ? rows.filter(matches) : rows;
  if (!state.backToBackOnly && !state.date) return ordered(matching, state.sort);

  const result = matching.flatMap(row => {
    const games = (row.games ?? []).filter(game =>
      (!state.date || game.taipeiDate === state.date) && (!state.backToBackOnly || game.b2b === true));
    if (!games.length) return [];
    const strengths = games.map(game => game.opponentStrength).filter(Number.isFinite);
    const rests = games.map(game => game.restDays).filter(Number.isInteger);
    return [{
      ...row, games, gamesCount: games.length, minRestDays: rests.length ? Math.min(...rests) : null,
      backToBackCount: games.filter(game => game.b2b === true).length, restKnownCount: rests.length,
      opponentStrength: strengths.length ? strengths.reduce((sum, rating) => sum + rating, 0) / strengths.length : null,
      opponentStrengthCount: strengths.length,
    }];
  });
  return ordered(result, state.sort);
}

function srsTrack(value, scale) {
  if (!Number.isFinite(value)) return '';
  const width = (Math.abs(value) / scale * 50).toFixed(2);
  const side = value < 0 ? 'negative' : 'positive';
  return `<span class="future-srs-track" aria-hidden="true"><span data-side="${side}" style="--srs-width:${width}%"></span></span>`;
}

function metric(id, value, label, selected, track = '') {
  return `<span class="future-metric" data-active="${id === selected}">
    <strong>${esc(value)}</strong><small>${esc(label)}</small>${track}
  </span>`;
}

function team(code, helpers, className = 'future-identity') {
  return `<span class="${className}">${helpers.teamLogo?.(code) ?? ''}<strong>${esc(helpers.teamName?.(code) || code)}</strong></span>`;
}

function venue(game) {
  return game.neutralSite ? '中立' : game.home ? '主' : '客';
}

function fixture(game, helpers) {
  return `<span class="future-fixture" data-venue="${game.neutralSite ? 'neutral' : game.home ? 'home' : 'away'}">
    <span class="future-fixture-date">${esc(shortDate(game.taipeiDate))} · ${venue(game)}</span>
    ${team(game.opponent, helpers, 'future-opponent')}
    ${game.b2b ? '<span class="future-fixture-b2b">背靠背</span>' : ''}
  </span>`;
}

function gameRow(game, helpers, scale) {
  const when = haveDate(game.startAt)
    ? helpers.formatTime?.(game.startAt) ?? clock.format(new Date(game.startAt))
    : '';
  const date = shortDate(game.taipeiDate);
  const restLabel = game.b2b ? '背靠背' : Number.isFinite(game.restDays) ? `休 ${rest(game.restDays)}` : '休息未知';
  const value = Number.isFinite(game.opponentStrength) ? `SRS ${strength(game.opponentStrength)}` : 'SRS —';
  const analysisHref = helpers.gameAnalysisHref?.(game);
  const analysis = typeof analysisHref === 'string' && /^\.\/\?from=future-schedule#game\/[a-z0-9_%.-]+$/i.test(analysisHref)
    ? `<a href="${esc(analysisHref)}">查看本站分析</a>` : '';
  const reference = game.reference ? linked(game.reference, '賽事來源') : '';
  return `<li class="future-game">
    <time datetime="${esc(game.startAt || game.taipeiDate)}">${esc(date)}${when ? ` <small>${esc(when)}</small>` : ''}</time>
    <span class="future-matchup"><span class="future-venue">${venue(game)}</span>${team(game.opponent, helpers, 'future-opponent')}</span>
    <span class="future-rest${game.b2b ? ' future-b2b' : ''}">${esc(restLabel)}</span>
    <span class="future-strength">${esc(value)}${srsTrack(game.opponentStrength, scale)}</span>
    ${analysis || reference ? `<small class="future-game-source">${[analysis, reference].filter(Boolean).join(' · ')}</small>` : ''}
  </li>`;
}

function teamRow(row, helpers, state, scale) {
  const games = row.games ?? [];
  const strengthCount = row.opponentStrengthCount ?? 0;
  const restCount = row.restKnownCount ?? 0;
  const backToBack = row.backToBackCount ?? 0;
  const neutralCount = games.filter(game => game.neutralSite).length;
  const homes = games.filter(game => game.home && !game.neutralSite).length;
  const breakdown = [
    `${homes} 主 · ${games.length - homes - neutralCount} 客`,
    neutralCount ? `${neutralCount} 中立場` : '',
    backToBack ? `${backToBack} 場背靠背` : '',
    strengthCount < games.length ? `對手 SRS ${strengthCount}/${games.length} 場` : '',
    restCount < games.length ? `休息天數 ${restCount}/${games.length} 場` : ''
  ].filter(Boolean).join(' · ');
  return `<details class="future-team" data-future-team="${esc(row.team)}"${state.openTeams?.has(row.team) ? ' open' : ''}>
    <summary>
      <span class="future-team-heading"><span class="future-caret" aria-hidden="true"></span>${team(row.team, helpers)}</span>
      <span class="future-metrics">
        ${metric('strength', strength(row.opponentStrength), '對手 SRS', state.sort, srsTrack(row.opponentStrength, scale))}
        ${metric('games', row.gamesCount ?? games.length, '場次', state.sort)}
        ${metric('rest', rest(row.minRestDays), '最短休息', state.sort)}
      </span>
      <span class="future-fixtures">${games.map(game => fixture(game, helpers)).join('')}</span>
    </summary>
    <p class="future-breakdown">${esc(breakdown)}</p>
    <ul class="future-game-list">${games.map(game => gameRow(game, helpers, scale)).join('')}</ul>
  </details>`;
}

function sources(model, missing, state) {
  const period = model.opponentStrengthWindow;
  const basis = period?.startDate && period?.endDate ? ` · ${esc(period.startDate)} 至 ${esc(period.endDate)}` : '';
  const missingDates = Array.isArray(model.missingDays) ? model.missingDays.filter(day => typeof day === 'string') : [];
  return `<details class="future-sources"${state.sourcesOpen ? ' open' : ''}>
    <summary><span class="future-caret" aria-hidden="true"></span>計算方式與來源</summary>
    <div class="future-sources-body">
      <p>${linked(model.source, 'ESPN 賽程')} · 取得 ${esc(collected(model.observedAt))}${model.stale ? ' · 舊資料' : ''}</p>
      ${missing ? `<p>待核對 ${missing} 日${missingDates.length ? ` · ${esc(missingDates.map(shortDate).join('、'))}` : ''}</p>` : ''}
      <p>範圍為台灣日期今起七天，列出 ESPN 賽程中尚未開始的場次。</p>
      <p>與本站賽事快照核對到同一場時，會提供本站分析連結；其餘可點 ESPN 賽事來源。</p>
      <p>對手強度是已取得的對手近 30 日 SRS 平均，0 為聯盟平均，越高代表對手越強。交手多次按場次計入，缺值略過。${basis}</p>
      ${model.opponentStrengthSource || model.opponentStrengthObservedAt
        ? `<p>${linked(model.opponentStrengthSource, '對手 SRS 資料')} · 取得 ${esc(collected(model.opponentStrengthObservedAt))}</p>`
        : ''}
      <p>休息天數按 NBA 賽程日期計算。連續兩個 NBA 賽程日出賽為背靠背。上一場或期間賽程缺失時顯示未知。</p>
    </div>
  </details>`;
}

function dateChart(model, date) {
  const days = new Map((model.days ?? []).map(day => [day, new Set()]));
  if (!days.size) return '';
  const known = new Set(Array.isArray(model.knownDays) ? model.knownDays : []);
  // Each matchup is listed under both teams. Count it once on its Taipei date.
  for (const row of model.rows ?? []) {
    for (const game of row.games ?? []) {
      if (game.id) days.get(game.taipeiDate)?.add(game.id);
    }
  }
  const peak = Math.max(1, ...Array.from(days.values(), games => games.size));
  const tiles = Array.from(days, ([day, games]) => {
    const count = games.size;
    const covered = known.has(day);
    const label = day === model.startDate ? '今天' : weekday.format(new Date(`${day}T00:00:00+08:00`));
    const tally = covered || count ? `${count} 場` : '待核對';
    const pending = !covered && count > 0;
    return `<button type="button" class="future-day" data-future-day="${esc(day)}" data-covered="${covered}"
      aria-pressed="${date === day}" aria-label="${esc(day)} ${label} ${tally}${pending ? '，部分待核對' : ''}">
      <span class="future-day-weekday">${label}</span><time datetime="${esc(day)}">${esc(shortDate(day))}</time>
      <span class="future-day-track" aria-hidden="true"><span style="--day-width:${(count / peak * 100).toFixed(2)}%"></span></span>
      <strong class="future-day-count">${tally}</strong>${pending ? '<small>待核對</small>' : ''}
    </button>`;
  });
  return `<section class="future-calendar" aria-label="每日未開賽場次">
    <header><h3>每日未開賽場次</h3><button type="button" class="future-all-days" data-future-day="" aria-pressed="${!date}">全部</button></header>
    <div class="future-day-grid">${tiles.join('')}</div>
  </section>`;
}

function rowScale(rows) {
  const strengths = rows.flatMap(row => (row.games ?? []).map(game => game.opponentStrength)).filter(Number.isFinite);
  return Math.max(1, ...strengths.map(Math.abs));
}

function matchesMarkup(rows, helpers, state, model, scale) {
  if (rows.length) return rows.map(row => teamRow(row, helpers, state, scale)).join('');
  const known = Array.isArray(model.knownDays) && model.knownDays.includes(state.date);
  const empty = state.date && !known
    ? '這一天的賽程待核對。'
    : '沒有符合條件的已核對賽程。';
  return `<p class="future-empty">${empty}</p>`;
}

export function renderFutureSchedule(model, helpers = {}) {
  const provided = helpers.state ?? {};
  const state = {...provided, sort: sortIds.has(provided.sort) ? provided.sort : 'strength'};
  const data = model ?? {};
  if (!data.days?.includes(state.date)) state.date = '';
  const rows = filterRows(data.rows ?? [], helpers, state);
  const known = countDays(data.knownDays);
  const missing = countDays(data.missingDays);
  const days = data.days?.length ?? known + missing;
  const windowLabel = data.startDate && data.endDate ? `${data.startDate} 至 ${data.endDate}` : '';
  const notices = [
    data.stale ? '賽程快照已過期，以下為最近一次取得的資料。' : '',
    data.status === 'partial' && missing ? `已核對 ${known}/${days} 日` : '',
    data.undatedGamesCount > 0 ? `${data.undatedGamesCount} 場開賽時間待定` : ''
  ].filter(Boolean);
  return `<section class="future-schedule" aria-label="未來七天賽程">
    <header class="future-heading">
      <h2>未來 7 天賽程</h2>
      <p class="future-window">${esc(windowLabel)}${windowLabel ? ' · 台灣時間' : ''}${data.status !== 'unavailable' && Number.isInteger(data.gamesCount) ? ` · ${data.gamesCount} 場` : ''}</p>
    </header>
    ${dateChart(data, state.date)}
    ${notices.length ? `<p class="future-notice">${esc(notices.join(' · '))}</p>` : ''}
    ${data.rows?.length ? `<div class="future-toolbar">
      <div class="future-filters">
        <label class="future-search"><span>搜尋球隊</span><input type="search" data-future-query placeholder="湖人或 LAL" value="${esc(state.query)}"></label>
        <button type="button" data-future-b2b aria-pressed="${state.backToBackOnly === true}">只看背靠背</button>
      </div>
      <div class="future-controls" role="group" aria-label="賽程排序">${sorts.map(([id, label]) =>
        `<button type="button" data-future-sort="${id}" aria-pressed="${id === state.sort}">${label}</button>`
      ).join('')}<span class="future-filter-count" role="status">${rows.length} 隊</span></div>
    </div>
    <div class="future-list">${matchesMarkup(rows, helpers, state, data, rowScale(data.rows))}</div>`
    : `<p class="future-empty">${data.status === 'ready' && !data.stale
      ? '這七天沒有已確認的未開賽賽事。' : '這個期間暫無可核對的未開賽賽程。'}</p>`}
    ${sources(data, missing, state)}
  </section>`;
}

const bindings = new WeakMap();

export function wireFutureSchedule(root, model, helpers = {}) {
  bindings.get(root)?.abort();
  const controller = new AbortController();
  bindings.set(root, controller);
  const state = helpers.state ?? {};
  state.sort = sortIds.has(state.sort) ? state.sort : 'strength';
  if (!model?.days?.includes(state.date)) state.date = '';
  state.openTeams ??= new Set();
  const scale = rowScale(model?.rows ?? []);
  const saveDisclosures = () => {
    for (const details of root.querySelectorAll('[data-future-team]')) {
      if (details.open) state.openTeams.add(details.dataset.futureTeam);
      else state.openTeams.delete(details.dataset.futureTeam);
    }
    state.sourcesOpen = !!root.querySelector('.future-sources')?.open;
  };
  const renderRows = () => {
    const list = root.querySelector('.future-list');
    if (!list) return;
    saveDisclosures();
    const rows = filterRows(model?.rows ?? [], helpers, state);
    root.querySelector('.future-filter-count').textContent = `${rows.length} 隊`;
    list.innerHTML = matchesMarkup(rows, helpers, state, model, scale);
  };
  root.addEventListener('input', event => {
    if (!event.target.matches('[data-future-query]')) return;
    state.query = event.target.value;
    renderRows();
  }, {signal: controller.signal});
  root.addEventListener('click', event => {
    const filter = event.target.closest('[data-future-b2b]');
    const key = event.target.closest('[data-future-sort]')?.dataset.futureSort;
    const selectedDay = event.target.closest('[data-future-day]')?.dataset.futureDay;
    if (selectedDay !== undefined) {
      state.date = selectedDay === state.date ? '' : selectedDay;
      for (const button of root.querySelectorAll('[data-future-day]')) {
        button.setAttribute('aria-pressed', String(button.dataset.futureDay === state.date));
      }
    } else if (filter) {
      state.backToBackOnly = !state.backToBackOnly;
      filter.setAttribute('aria-pressed', String(state.backToBackOnly));
    } else if (sortIds.has(key)) {
      state.sort = key;
      for (const button of root.querySelectorAll('[data-future-sort]')) {
        button.setAttribute('aria-pressed', String(button.dataset.futureSort === state.sort));
      }
    } else return;
    renderRows();
  }, {signal: controller.signal});
  root.addEventListener('toggle', saveDisclosures, {capture: true, signal: controller.signal});
  root.innerHTML = renderFutureSchedule(model, {...helpers, state});
}
