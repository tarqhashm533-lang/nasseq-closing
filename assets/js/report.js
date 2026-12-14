/* ==========================================================================
   تقرير المدير + التصدير إلى Excel
   ========================================================================== */
import { esc, fmtDate, fmtNum, fmtPct, todayKey, download, daysBetween } from './store.js';
import { buildXlsx, H, M, MH, T, SM } from './xlsx.js';
import { state, t, L, itemState, isLate, monthStats, sectionStats, allItemsForMonth, statusLabel } from './core.js';
import { SECTIONS, STATUSES } from './data.js';
import { monthLabel } from './i18n.js';
import { AGENT_BY_ID } from './agents.js';

function ml() {
  const [y, m] = state.month.split('-').map(Number);
  return monthLabel(state.lang, y, m);
}

export function monthRuns() {
  return (state.runs || []).filter(r => r.month === state.month);
}

export function renderReport(root) {
  const { counts, lateList } = monthStats();
  const items = allItemsForMonth();
  const company = state.settings.company || (state.lang === 'ar' ? 'شركتك' : 'Your company');

  const waiting = items.map(it => ({ it, st: itemState(it.id) }))
    .filter(x => x.st.status === 'pending' || x.st.status === 'in_progress')
    .sort((a, b) => (a.st.owner || '~').localeCompare(b.st.owner || '~'));

  const byOwner = new Map();
  for (const w of waiting) {
    const key = (w.st.owner || '').trim() || t('report.notSet');
    if (!byOwner.has(key)) byOwner.set(key, []);
    byOwner.get(key).push(w);
  }

  const secRows = SECTIONS.map(s => {
    const st = sectionStats(s);
    return `<tr>
      <td>${esc(L(s))}</td>
      <td class="num">${st.total}</td>
      <td class="num">${st.done}</td>
      <td class="num col-opt">${st.inprog}</td>
      <td class="num col-opt">${st.pending}</td>
      <td class="num" style="color:${st.late ? 'var(--red)' : 'inherit'};font-weight:${st.late ? 800 : 400}">${st.late}</td>
      <td class="num col-opt">${st.na}</td>
      <td class="num">${fmtNum(st.pct * 100, 0)}%</td>
    </tr>`;
  }).join('');

  const lateRows = lateList.map(x => `<tr>
      <td>${esc(L(x.item))}</td>
      <td>${esc(L(SECTIONS.find(s => s.id === x.item.sectionId)))}</td>
      <td>${esc(fmtDate(state.lang, x.st.due))}</td>
      <td class="num" style="color:var(--red);font-weight:800">${x.daysLate}</td>
      <td>${esc(x.st.owner || t('report.notSet'))}</td>
    </tr>`).join('');

  const waitingRows = [...byOwner.entries()].map(([owner, list]) => `
    <tr>
      <td>${esc(owner)}</td>
      <td class="num">${list.length}</td>
      <td>${list.map(x => esc(L(x.item))).join(' · ')}</td>
    </tr>`).join('');

  root.innerHTML = `
    <div class="page-head no-print">
      <div>
        <h1>${esc(t('report.title'))}</h1>
        <p class="sub">${esc(ml())} — ${esc(company)}</p>
      </div>
      <div class="row">
        <button type="button" class="btn sm" id="repExcel">${esc(t('dash.exportExcel'))}</button>
        <button type="button" class="btn sm primary" id="repPrint">${esc(t('common.print'))}</button>
      </div>
    </div>

    <div class="report" id="reportBody">
      <div class="report-head">
        <div>
          <h2>${esc(company)}</h2>
          <p class="small muted">${esc(t('report.title'))} — ${esc(ml())}</p>
        </div>
        <div class="meta">
          <div>${esc(t('report.generated'))}: ${esc(fmtDate(state.lang, todayKey()))}</div>
          <div>${esc(t('report.period'))}: ${esc(ml())}</div>
        </div>
      </div>

      <div class="kpi" style="margin-bottom:6px">
        <div class="kpi-card green"><b>${fmtNum(counts.pct * 100, 0)}%</b><span>${esc(t('report.overall'))}</span></div>
        <div class="kpi-card"><b>${counts.done}/${counts.total - counts.na}</b><span>${esc(t('dash.done'))}</span></div>
        <div class="kpi-card red"><b>${counts.late}</b><span>${esc(t('dash.late'))}</span></div>
        <div class="kpi-card amber"><b>${counts.pending}</b><span>${esc(t('dash.pending'))}</span></div>
      </div>
      <p class="tiny muted" style="margin-top:8px">${esc(t('report.naNote'))}</p>

      <h3>${esc(t('report.breakdown'))}</h3>
      <div class="tbl-wrap">
        <table class="tbl">
          <thead><tr>
            <th>${esc(t('report.section'))}</th><th class="num">${esc(t('common.total'))}</th><th class="num">${esc(t('dash.done'))}</th>
            <th class="num col-opt">${esc(t('dash.inprogress'))}</th><th class="num col-opt">${esc(t('dash.pending'))}</th><th class="num">${esc(t('dash.late'))}</th>
            <th class="num col-opt">${esc(t('dash.na'))}</th><th class="num">${esc(t('common.percent'))}</th>
          </tr></thead>
          <tbody>${secRows}</tbody>
        </table>
      </div>

      <h3>${esc(t('report.lateDetail'))} (${lateList.length})</h3>
      ${lateList.length ? `<div class="tbl-wrap"><table class="tbl">
        <thead><tr><th>${esc(t('report.item'))}</th><th>${esc(t('report.section'))}</th><th>${esc(t('report.dueCol'))}</th>
        <th class="num">${esc(t('report.daysLate'))}</th><th>${esc(t('report.ownerCol'))}</th></tr></thead>
        <tbody>${lateRows}</tbody></table></div>` : `<p class="small muted">${esc(t('report.noLate'))}</p>`}

      <h3>${esc(t('report.waiting'))} (${waiting.length})</h3>
      ${waiting.length ? `<div class="tbl-wrap"><table class="tbl">
        <thead><tr><th>${esc(t('report.ownerCol'))}</th><th class="num">${esc(t('report.count'))}</th><th>${esc(t('report.item'))}</th></tr></thead>
        <tbody>${waitingRows}</tbody></table></div>` : `<p class="small muted">${esc(t('report.noWaiting'))}</p>`}

      <h3>${esc(t('report.signoff'))}</h3>
      <div class="signoff">
        <div><b>${esc(t('report.prepared'))}</b>${esc(t('common.notes'))}: ______________</div>
        <div><b>${esc(t('report.reviewed'))}</b>${esc(t('common.notes'))}: ______________</div>
        <div><b>${esc(t('report.approved'))}</b>${esc(t('common.notes'))}: ______________</div>
      </div>
      <p class="tiny muted" style="margin-top:14px">${esc(t('report.footnote'))}</p>
    </div>`;

  root.querySelector('#repPrint').addEventListener('click', () => window.print());
  root.querySelector('#repExcel').addEventListener('click', () => exportClosingXlsx());
}

/* ---------------- Excel: قائمة الإقفال + الملخص ---------------- */

export function exportClosingXlsx() {
  const { counts, lateList } = monthStats();
  const company = state.settings.company || (state.lang === 'ar' ? 'شركتي' : 'My company');
  const generated = fmtDate(state.lang, todayKey());
  const lang = state.lang;

  const sumRows = [
    [T(t('report.title'))],
    [SM(company + ' — ' + ml())],
    [SM(t('report.generated') + ': ' + generated)],
    [],
    [H(t('report.overall')), H(t('dash.done')), H(t('dash.inprogress')), H(t('dash.pending')), H(t('dash.late')), H(t('dash.na')), H(t('common.total'))],
    [M(counts.pct * 100), M(counts.done), M(counts.in_progress), M(counts.pending), M(counts.late), M(counts.na), M(counts.total)],
    [],
    [H(t('report.section')), H(t('common.total')), H(t('dash.done')), H(t('dash.inprogress')), H(t('dash.pending')), H(t('dash.late')), H(t('dash.na')), H(t('common.percent'))]
  ];
  for (const s of SECTIONS) {
    const st = sectionStats(s);
    sumRows.push([L(s), M(st.total), M(st.done), M(st.inprog), M(st.pending), M(st.late), M(st.na), M(st.pct * 100)]);
  }

  const head = [H(t('report.section')), H(t('report.item')), H(t('common.status')), H(t('common.owner')),
    H(t('common.due')), H(t('common.overdue')), H(t('report.daysLate')), H(t('common.notes')), H(t('closing.link')), H(t('closing.updated'))];

  const itemRows = [head];
  for (const s of SECTIONS) {
    for (const it of s.items) {
      const st = itemState(it.id);
      const late = isLate(it, st);
      itemRows.push([
        L(s), L(it), statusLabel(st.status), st.owner || '', st.due || '',
        late ? (lang === 'ar' ? 'نعم' : 'Yes') : (lang === 'ar' ? 'لا' : 'No'),
        late ? M(daysBetween(st.due, todayKey())) : '',
        st.notes || '', st.link || '',
        st.updatedAt ? st.updatedAt.slice(0, 16).replace('T', ' ') : ''
      ]);
    }
  }
  const custom = (state.monthData.custom || []);
  for (const c of custom) {
    const st = itemState(c.id);
    itemRows.push([
      L(SECTIONS.find(s => s.id === c.sectionId) || { ar: '', en: '' }),
      L({ ar: c.ar, en: c.en }), statusLabel(st.status), st.owner || '', st.due || '',
      isLate({ id: c.id }, st) ? (lang === 'ar' ? 'نعم' : 'Yes') : (lang === 'ar' ? 'لا' : 'No'),
      '', st.notes || '', st.link || '', st.updatedAt ? st.updatedAt.slice(0, 16).replace('T', ' ') : ''
    ]);
  }

  const lateRows = [head];
  for (const x of lateList) {
    lateRows.push([L(SECTIONS.find(s => s.id === x.item.sectionId)), L(x.item), statusLabel(x.st.status),
      x.st.owner || '', x.st.due || '', lang === 'ar' ? 'نعم' : 'Yes', M(x.daysLate), x.st.notes || '', x.st.link || '', '']);
  }

  const sheets = [
    { name: lang === 'ar' ? 'الملخص' : 'Summary', cols: [30, 12, 12, 12, 12, 12, 14], rows: sumRows },
    { name: lang === 'ar' ? 'قائمة الإقفال' : 'Checklist', cols: [24, 42, 14, 16, 12, 10, 12, 40, 26, 16], rows: itemRows },
    { name: lang === 'ar' ? 'المتأخر' : 'Overdue', cols: [24, 42, 14, 16, 12, 10, 12, 40, 26, 16], rows: lateRows }
  ];

  const runs = monthRuns();
  if (runs.length) {
    const rr = [[H(lang === 'ar' ? 'الوكيل' : 'Agent'), H(lang === 'ar' ? 'تاريخ التشغيل' : 'Run at'), H(t('common.summary'))]];
    for (const r of runs) {
      const a = AGENT_BY_ID[r.agentId];
      const summary = (r.result && r.result.summary || []).map(s => `${L(s)}: ${s.value}`).join(' | ');
      rr.push([a ? L(a) : r.agentId, (r.createdAt || '').slice(0, 16).replace('T', ' '), summary]);
    }
    sheets.push({ name: lang === 'ar' ? 'مخرجات الوكلاء' : 'Agent outputs', cols: [28, 18, 90], rows: rr });
  }

  const blob = buildXlsx(sheets);
  download(blob, `nasseq-closing-${state.month}.xlsx`);
}

/* ---------------- Excel: مخرج وكيل واحد ---------------- */

export function exportAgentXlsx(agent, result, monthKey) {
  const lang = state.lang;
  const rows = [
    [T(L(agent))],
    [SM((state.settings.company || '') + ' — ' + monthKey)],
    [],
    [H(t('common.summary')), H('')]
  ];
  for (const s of (result.summary || [])) rows.push([L(s), s.value]);
  for (const tbl of (result.tables || [])) {
    rows.push([]);
    rows.push([H(L(tbl.title) || '')]);
    rows.push(tbl.cols.map(c => H(L(c))));
    for (const r of tbl.rows) rows.push(r.map(c => (typeof c === 'number' ? M(c) : (c && typeof c === 'object' ? L(c) : c))));
    if (tbl.totalsRow) rows.push(tbl.totalsRow.map(c => (typeof c === 'number' ? MH(c) : (c && typeof c === 'object' ? L(c) : c))));
  }
  const blob = buildXlsx([{
    name: String(L(agent.sheet) || L(agent)).slice(0, 30),
    cols: [34, 18, 18, 18, 18, 18],
    rows
  }]);
  download(blob, `nasseq-${agent.id}-${monthKey}.xlsx`);
}
