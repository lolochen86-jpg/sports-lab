import {bar} from './analysis-charts.js?v=20261122charts';
import {teamEvidence, teamMetrics} from './analysis-core.js';

const signed = number => (number > 0 ? '+' : '') + number.toFixed(2);
const esc = text => String(text ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

export function teamComparison(data, first, second, teamName) {
  const rows = [first, second];
  const evidence = rows.map(row => teamEvidence(data, row.code));
  const titles = rows.map((row, index) => teamName(row.code, index));
  const metrics = [
    ['score', '戰力 SRS'],
    ['margin', '場均淨勝分'],
    ['schedule', '賽程強度'],
  ];

  const range = Math.max(1, ...metrics.flatMap(([metric]) => rows.map(row => Math.abs(row[metric]))));
  const marginCharts = metrics.map(([key, label]) => {
    const values = rows.map(row => row[key]);
    return `<section class="comparison-metric"><h4>${label}</h4>
      ${values.map((number, index) => {
        const width = Math.abs(number) / range * 50;
        const left = number < 0 ? 50 - width : 50;
        return `<div class="ui-comparison-value ui-compare-series-${index}"><span class="standalone-sr-only">${esc(rows[index].code)}</span>
          <div class="power-track" aria-hidden="true"><i class="compare-color-${index}" style="width:${width}%;left:${left}%"></i></div><strong>${signed(number)}</strong></div>`;
      }).join('')}</section>`;
  }).join('');

  const percentiles = teamMetrics.map(([key, label]) => `<section class="comparison-metric"><h4>${label}</h4>
    ${evidence.map((result, index) => {
      const metric = result?.metrics.find(item => item.key === key);
      const detail = metric ? `原值 ${metric.value.toFixed(2)}${key.endsWith('Pct') ? '%' : ''} · 第 ${metric.rank}／${metric.count}` : '';
      return `<div class="compare-series-${index}">${bar(rows[index].code, metric?.percentile, detail)}</div>`;
    }).join('')}</section>`).join('');

  return `<div class="panel comparison-panel"><div class="ui-power-caption"><h3>兩隊比較</h3><small>共用分差刻度 · 中線 0</small></div>
    <div class="comparison-head">${rows.map((row, i) => `<div class="comparison-value ui-compare-series-${i}">${titles[i]}<small>第 ${row.rank} 名 · 樣本 ${row.wins}–${row.losses}</small></div>`).join('')}</div>
    <div class="ui-comparison-metrics">${marginCharts}</div>
    <details class="standalone-data-detail"><summary>單項百分位</summary><div class="comparison-grid">${percentiles}</div></details>
    </div>`;
}
