/* ==========================================================================
   واجهة وكلاء المحاسبة: المكتبة، الإضافة، مساحة العمل، المخرج
   ========================================================================== */
import { esc, fmtDate, todayKey, toNum, uid } from './store.js';
import { state, t, L, toast, openSheet, closeSheet, icon, saveRun, deleteRun, saveAgentInstalled, confirmSheet } from './core.js';
import { AGENTS, AGENT_BY_ID, runAgent } from './agents.js';
import { AGENT_CATEGORIES } from './data.js';
import { exportAgentXlsx, monthRuns } from './report.js';

let currentResult = null;

function inputsFor(agentId) {
  if (!state.agentInputs) state.agentInputs = {};
  if (!state.agentInputs[agentId]) state.agentInputs[agentId] = { fields: {}, rows: [] };
  return state.agentInputs[agentId];
}

export function renderAgents(root) {
  if (state.agentOpen && AGENT_BY_ID[state.agentOpen]) return renderWorkspace(root, AGENT_BY_ID[state.agentOpen]);
  renderLibrary(root);
}

function renderLibrary(root) {
  const f = state.agentFilter;
  const installed = (state.agentInstalled || []).map(id => AGENT_BY_ID[id]).filter(Boolean);
  const list = AGENTS.filter(a => {
    if (f.cat !== 'all' && a.cat !== f.cat) return false;
    if (f.q) {
      const hay = [a.ar, a.en, a.descAr, a.descEn].join(' ').toLowerCase();
      if (!hay.includes(f.q.toLowerCase())) return false;
    }
    return true;
  });
  const runs = monthRuns();

  root.innerHTML = `
    <div class="page-head">
      <div>
        <h1>${esc(t('agents.title'))}</h1>
        <p class="sub">${esc(t('agents.sub'))}</p>
      </div>
    </div>

    <div class="toolbar">
      <div class="search">${icon('search', 17)}
        <input type="search" id="aq" value="${esc(f.q)}" placeholder="${esc(t('agents.searchPlaceholder'))}">
      </div>
      <div class="chips">${AGENT_CATEGORIES.map(c => `<button type="button" class="chip" data-cat="${c.id}" aria-pressed="${f.cat === c.id}">${esc(L(c))}</button>`).join('')}</div>
    </div>

    ${installed.length ? `<div class="card" style="margin-bottom:12px">
      <div class="card-h"><h2>${esc(t('agents.installed'))} <span class="hint">(${installed.length})</span></h2></div>
      <div class="agent-grid">${installed.map(a => agentCard(a, true)).join('')}</div>
    </div>` : `<div class="note info" style="margin-bottom:12px">${icon('plus', 16)} ${esc(t('agents.noInstalled'))}</div>`}

    <div class="card" style="margin-bottom:12px">
      <div class="card-h"><h2>${esc(t('agents.library'))}</h2><span class="hint">${AGENTS.length} ${esc(t('common.items'))}</span></div>
      ${list.length ? `<div class="agent-grid">${list.map(a => agentCard(a, (state.agentInstalled || []).includes(a.id))).join('')}</div>`
        : `<div class="empty">${esc(t('agents.noResults'))}</div>`}
    </div>

    <div class="card">
      <div class="card-h"><h2>${esc(t('agents.savedRuns'))} — ${esc(t('agents.runOn'))} ${esc(state.month)}</h2></div>
      ${runs.length ? `<ul class="list-min">${runs.map(r => {
        const a = AGENT_BY_ID[r.agentId];
        const first = (r.result && r.result.summary && r.result.summary[0]) || null;
        return `<li>
          <span class="t"><b>${esc(a ? L(a) : r.agentId)}</b>
          <span>${esc((r.createdAt || '').slice(0, 16).replace('T', ' '))}${first ? ' · ' + esc(L(first)) + ': ' + esc(String(first.value)) : ''}</span></span>
          <button type="button" class="btn sm" data-view-run="${esc(r.id)}">${esc(t('agents.openSaved'))}</button>
        </li>`;
      }).join('')}</ul>` : `<div class="empty">${esc(t('agents.noRuns'))}</div>`}
    </div>`;

  const q = root.querySelector('#aq');
  let tm = null;
  q.addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(() => { state.agentFilter.q = q.value.trim(); renderAgents(root); const el = root.querySelector('#aq'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 240); });
  root.querySelectorAll('[data-cat]').forEach(b => b.addEventListener('click', () => { state.agentFilter.cat = b.dataset.cat; renderAgents(root); }));
  root.querySelectorAll('[data-agent]').forEach(b => b.addEventListener('click', () => {
    state.agentOpen = b.dataset.agent;
    currentResult = null;
    renderAgents(root);
  }));
  root.querySelectorAll('[data-add]').forEach(b => b.addEventListener('click', async (e) => {
    e.stopPropagation();
    const id = b.dataset.add;
    const set = new Set(state.agentInstalled || []);
    if (set.has(id)) set.delete(id); else set.add(id);
    state.agentInstalled = [...set];
    await saveAgentInstalled();
    renderAgents(root);
  }));
  root.querySelectorAll('[data-view-run]').forEach(b => b.addEventListener('click', () => {
    const r = (state.runs || []).find(x => x.id === b.dataset.viewRun);
    if (r) showSavedRun(r);
  }));
}

function agentCard(a, added) {
  return `<div class="agent-card" data-agent="${esc(a.id)}" role="button" tabindex="0">
    <span class="av">${icon(a.icon || 'agents', 20)}</span>
    <span class="info">
      <b>${esc(L(a))}</b>
      <p>${esc(L({ ar: a.descAr, en: a.descEn }))}</p>
    </span>
    <button type="button" class="add" data-add="${esc(a.id)}" data-added="${added ? 'true' : 'false'}" aria-label="${esc(added ? t('agents.added') : t('agents.add'))}" title="${esc(added ? t('agents.added') : t('agents.add'))}">${added ? '✓' : '+'}</button>
  </div>`;
}

/* ---------------- workspace ---------------- */
function renderWorkspace(root, agent) {
  const model = inputsFor(agent.id);
  const fields = agent.fields || [];
  const table = agent.table;

  const fieldHtml = fields.map(fd => {
    const val = model.fields[fd.id] !== undefined ? model.fields[fd.id] : (fd.def !== undefined ? fd.def : '');
    const label = `<label for="f_${fd.id}">${esc(L(fd))} ${fd.required ? '<span class="req">*</span>' : ''}</label>`;
    if (fd.type === 'select') {
      return `<div class="field">${label}<select id="f_${fd.id}" data-f="${fd.id}">${fd.options.map(o => `<option value="${esc(o.v)}" ${String(val) === String(o.v) ? 'selected' : ''}>${esc(L(o))}</option>`).join('')}</select></div>`;
    }
    const type = fd.type === 'money' || fd.type === 'num' ? 'number' : (fd.type === 'month' ? 'month' : (fd.type === 'date' ? 'date' : 'text'));
    const step = fd.type === 'money' ? '0.01' : (fd.type === 'num' ? '1' : '');
    return `<div class="field">${label}<input type="${type}" id="f_${fd.id}" data-f="${fd.id}" value="${esc(val)}" ${step ? `step="${step}"` : ''} inputmode="${fd.type === 'money' || fd.type === 'num' ? 'decimal' : 'text'}"></div>`;
  }).join('');

  const tableHtml = table ? `
    <div class="field" style="margin-top:4px">
      <label>${esc(L(table))}</label>
      <div class="tbl-wrap">
        <table class="tbl" id="agentTable">
          <thead><tr>${table.cols.map(c => `<th>${esc(L(c))}</th>`).join('')}<th style="width:44px"></th></tr></thead>
          <tbody>${(model.rows || []).map((r, i) => rowHtml(table, r, i)).join('')}</tbody>
        </table>
        <div class="tbl-actions">
          <button type="button" class="btn sm" id="addRow">${icon('plus', 14)} ${esc(t('agents.addRow'))}</button>
          <button type="button" class="btn sm ghost" id="clearRows">${esc(t('agents.clearRows'))}</button>
          <span class="tiny muted" style="align-self:center">${esc(t('agents.pasteHint'))}</span>
        </div>
      </div>
    </div>` : '';

  root.innerHTML = `
    <div class="page-head">
      <div>
        <button type="button" class="btn sm ghost" id="backLib">← ${esc(t('agents.back'))}</button>
        <h1 style="margin-top:8px">${esc(L(agent))}</h1>
        <p class="sub">${esc(L({ ar: agent.descAr, en: agent.descEn }))}</p>
      </div>
    </div>

    <div class="grid g-run">
      <div class="stack">
        <div class="card">
          <div class="card-h"><h2>${esc(t('agents.inputs'))}</h2><span class="hint">${esc(t('agents.calcNote'))}</span></div>
          ${fields.length ? `<div class="fields-2">${fieldHtml}</div>` : `<p class="small muted">${esc(t('agents.noInputs'))}</p>`}
          ${tableHtml}
          <div class="row" style="margin-top:12px">
            <button type="button" class="btn primary" id="runAgent">${icon('refresh', 16)} ${esc(t('agents.run'))}</button>
            <button type="button" class="btn sm ghost" id="fillExample">${esc(t('agents.filledExample'))}</button>
          </div>
        </div>
      </div>
      <div class="stack" id="resultWrap"></div>
    </div>`;

  root.querySelector('#backLib').addEventListener('click', () => { state.agentOpen = null; currentResult = null; renderAgents(root); });

  root.querySelectorAll('[data-f]').forEach(inp => {
    const sync = () => { model.fields[inp.dataset.f] = inp.value; };
    inp.addEventListener('input', sync);
    inp.addEventListener('change', sync);
  });

  const bindRowInputs = () => {
    root.querySelectorAll('[data-r]').forEach(inp => {
      const idx = Number(inp.dataset.r), col = inp.dataset.c;
      const handler = () => { model.rows[idx][col] = inp.value; };
      inp.addEventListener('input', handler);
      inp.addEventListener('change', handler);
    });
    root.querySelectorAll('[data-del-row]').forEach(b => b.addEventListener('click', () => {
      model.rows.splice(Number(b.dataset.delRow), 1);
      renderWorkspace(root, agent);
    }));
    root.querySelectorAll('[data-paste]').forEach(inp => {
      inp.addEventListener('paste', (e) => {
        const text = (e.clipboardData || window.clipboardData).getData('text');
        if (!text || (!text.includes('\t') && !text.includes('\n'))) return;
        e.preventDefault();
        pasteGrid(agent, model, text);
        renderWorkspace(root, agent);
      });
    });
  };
  bindRowInputs();

  const addRow = root.querySelector('#addRow');
  if (addRow) addRow.addEventListener('click', () => { model.rows.push(blankRow(agent)); renderWorkspace(root, agent); });
  const clearRows = root.querySelector('#clearRows');
  if (clearRows) clearRows.addEventListener('click', () => { model.rows = []; renderWorkspace(root, agent); });

  root.querySelector('#fillExample').addEventListener('click', () => {
    const ex = agent.example ? agent.example() : { fields: {}, rows: [] };
    model.fields = { ...(ex.fields || {}) };
    model.rows = (ex.rows || []).map(r => ({ ...r }));
    currentResult = null;
    renderWorkspace(root, agent);
  });

  root.querySelector('#runAgent').addEventListener('click', () => {
    const input = { ...model.fields, rows: model.rows };
    const result = runAgent(agent.id, input);
    currentResult = result;
    renderResult(root, agent, result, model);
    const rw = root.querySelector('#resultWrap');
    if (rw && window.innerWidth < 900) setTimeout(() => rw.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120);
  });

  if (currentResult) renderResult(root, agent, currentResult, model);
  else root.querySelector('#resultWrap').innerHTML = `<div class="card"><div class="card-h"><h2>${esc(t('agents.output'))}</h2></div>
    <div class="empty">${esc(t('agents.calcNote'))}</div></div>`;
}

function blankRow(agent) {
  const row = {};
  (agent.table.cols || []).forEach(c => { row[c.id] = c.type === 'select' ? (c.options[0] && c.options[0].v) : ''; });
  return row;
}

function rowHtml(table, row, i) {
  return `<tr>${table.cols.map((c, ci) => {
    const v = row[c.id] === undefined || row[c.id] === null ? '' : row[c.id];
    if (c.type === 'select') {
      return `<td><select data-r="${i}" data-c="${c.id}">${c.options.map(o => `<option value="${esc(o.v)}" ${String(v) === String(o.v) ? 'selected' : ''}>${esc(L(o))}</option>`).join('')}</select></td>`;
    }
    const type = c.type === 'money' || c.type === 'num' ? 'number' : (c.type === 'date' ? 'date' : 'text');
    return `<td><input type="${type}" data-r="${i}" data-c="${c.id}" value="${esc(v)}" ${ci === 0 ? 'data-paste="1"' : ''} ${c.type === 'money' || c.type === 'num' ? 'step="0.01" inputmode="decimal"' : ''}></td>`;
  }).join('')}<td><button type="button" class="iconbtn" data-del-row="${i}" aria-label="${esc(t('common.delete'))}">${icon('x', 15)}</button></td></tr>`;
}

function pasteGrid(agent, model, text) {
  const rows = text.replace(/\r/g, '').split('\n').filter(r => r.trim() !== '');
  const cols = agent.table.cols;
  rows.forEach((line, ri) => {
    const cells = line.split('\t');
    const target = model.rows[ri] || (model.rows[ri] = blankRow(agent));
    cells.forEach((cell, ci) => {
      if (ci >= cols.length) return;
      const col = cols[ci];
      const raw = cell.trim();
      if (col.type === 'select') {
        const match = col.options.find(o => o.v === raw || L(o) === raw);
        if (match) target[col.id] = match.v;
      } else {
        target[col.id] = raw;
      }
    });
  });
}

function renderResult(root, agent, result, model) {
  const wrap = root.querySelector('#resultWrap');
  if (!wrap) return;

  if (result.missing && result.missing.length) {
    wrap.innerHTML = `<div class="card">
      <div class="card-h"><h2>${esc(t('agents.missing'))}</h2></div>
      <div class="note bad" style="margin-bottom:10px">${icon('warn', 16)} ${esc(t('agents.missingHint'))}</div>
      <ul class="list-min">${result.missing.map(m => `<li><span class="t"><b>${esc(L(m))}</b></span></li>`).join('')}</ul>
    </div>`;
    return;
  }
  if (result.error) {
    wrap.innerHTML = `<div class="card"><div class="note bad">${icon('warn', 16)} ${esc(result.error)}</div></div>`;
    return;
  }

  const summary = (result.summary || []).map(s => {
    const tone = s.tone === 'green' ? 'green' : (s.tone === 'red' ? 'red' : (s.tone === 'primary' ? '' : ''));
    return `<div class="kpi-card ${tone}" style="${s.tone === 'primary' ? 'border-color:var(--primary)' : ''}">
      <b style="${s.tone === 'primary' ? 'color:var(--primary)' : ''}">${esc(String(s.value))}</b>
      <span>${esc(L(s))}</span></div>`;
  }).join('');

  const notes = (result.notes || []).map(n => `<div class="note ${n.type === 'ok' ? 'ok' : (n.type === 'bad' ? 'bad' : (n.type === 'warn' ? '' : 'info'))}" style="margin-bottom:8px">${esc(L(n))}</div>`).join('');

  const tables = (result.tables || []).map(tb => `
    <div class="card tight" style="margin-top:10px">
      <div class="card-h"><h3>${esc(L(tb.title))}</h3></div>
      <div class="tbl-wrap"><table class="tbl">
        <thead><tr>${tb.cols.map(c => `<th class="${c.num ? 'num' : ''}">${esc(L(c))}</th>`).join('')}</tr></thead>
        <tbody>
          ${tb.rows.map(r => `<tr>${r.map((c, i) => `<td class="${tb.cols[i] && tb.cols[i].num ? 'num' : ''}">${esc(typeof c === 'number' ? new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(c) : L(c))}</td>`).join('')}</tr>`).join('')}
          ${tb.totalsRow ? `<tr class="row-total">${tb.totalsRow.map((c, i) => `<td class="${tb.cols[i] && tb.cols[i].num ? 'num' : ''}">${esc(typeof c === 'number' ? new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(c) : L(c))}</td>`).join('')}</tr>` : ''}
        </tbody>
      </table></div>
    </div>`).join('');

  wrap.innerHTML = `
    <div class="card">
      <div class="card-h"><h2>${esc(t('agents.result'))}</h2><span class="hint">${esc(fmtDate(state.lang, todayKey()))}</span></div>
      <div class="kpi" style="grid-template-columns:repeat(2,1fr)">${summary}</div>
      ${notes ? `<div style="margin-top:12px">${notes}</div>` : ''}
      <div class="row" style="margin-top:12px">
        <button type="button" class="btn sm" id="expXlsx">${icon('download', 15)} ${esc(t('agents.exportExcel'))}</button>
        <button type="button" class="btn sm primary" id="saveOut">${esc(t('agents.saveRun'))}</button>
      </div>
    </div>
    ${tables}`;

  wrap.querySelector('#expXlsx').addEventListener('click', () => exportAgentXlsx(agent, result, state.month));
  wrap.querySelector('#saveOut').addEventListener('click', async () => {
    const run = { id: uid('run'), agentId: agent.id, month: state.month, createdAt: new Date().toISOString(), input: { ...model.fields, rows: model.rows }, result };
    await saveRun(run);
    toast(t('agents.saved'));
    renderAgents(root);
  });
}

function showSavedRun(run) {
  const agent = AGENT_BY_ID[run.agentId];
  if (!agent) return;
  const result = run.result || {};
  const summary = (result.summary || []).map(s => `<div class="kpi-card"><b>${esc(String(s.value))}</b><span>${esc(L(s))}</span></div>`).join('');
  const notes = (result.notes || []).map(n => `<div class="note ${n.type === 'ok' ? 'ok' : (n.type === 'bad' ? 'bad' : 'info')}" style="margin-bottom:8px">${esc(L(n))}</div>`).join('');
  const tables = (result.tables || []).map(tb => `
    <div class="tbl-wrap" style="margin-top:10px"><table class="tbl">
      <thead><tr>${tb.cols.map(c => `<th class="${c.num ? 'num' : ''}">${esc(L(c))}</th>`).join('')}</tr></thead>
      <tbody>${tb.rows.map(r => `<tr>${r.map((c, i) => `<td class="${tb.cols[i] && tb.cols[i].num ? 'num' : ''}">${esc(typeof c === 'number' ? new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(c) : L(c))}</td>`).join('')}</tr>`).join('')}</tbody>
    </table></div>`).join('');

  openSheet({
    title: `${L(agent)} — ${run.month}`,
    body: `<div class="kpi" style="grid-template-columns:repeat(2,1fr);margin-bottom:10px">${summary}</div>${notes}${tables}`,
    footer: `<button type="button" class="btn danger sm" id="delRun">${esc(t('agents.deleteRun'))}</button><span class="spacer"></span>
      <button type="button" class="btn sm" id="expRun">${esc(t('agents.exportExcel'))}</button>
      <button type="button" class="btn" data-close>${esc(t('common.close'))}</button>`,
    wide: true,
    onMount(el) {
      el.querySelector('#expRun').addEventListener('click', () => exportAgentXlsx(agent, result, run.month));
      el.querySelector('#delRun').addEventListener('click', () => {
        confirmSheet(t('agents.deleteRun') + '?', async () => {
          await deleteRun(run.id);
          closeSheet();
          renderAgents(document.getElementById('view'));
        });
      });
    }
  });
}
