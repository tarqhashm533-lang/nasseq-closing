/* ==========================================================================
   نسّق — الإقفال الشهري ووكلاء المحاسبة
   الهيكل، التوجيه، لوحة التحكم، الإعدادات
   ========================================================================== */
import { esc, fmtDate, fmtNum, monthKeyOf, shiftMonth, todayKey, download, daysBetween } from './store.js';
import { DB, uid } from './store.js';
import { monthLabel } from './i18n.js';
import {
  state, t, L, loadAll, loadMonth, saveMonth, saveSettings, itemState, isLate,
  monthStats, sectionStats, allItemsForMonth, toast, openSheet, closeSheet, icon,
  sectionIcon, chipStatus, statusLabel, confirmSheet
} from './core.js';
import { SECTIONS, STATUSES } from './data.js';
import { renderClosing, setRerender, openItemSheet } from './closing.js';
import { renderAgents } from './agentui.js';
import { renderReport, exportClosingXlsx, monthRuns } from './report.js';
import { renderCoaSettings } from './coaui.js';
import { AGENT_BY_ID } from './agents.js';

const TABS = [
  { id: 'dashboard', icon: 'grid', label: 'nav.dashboard' },
  { id: 'closing', icon: 'clipboard', label: 'nav.closing' },
  { id: 'agents', icon: 'agents', label: 'nav.agents' },
  { id: 'report', icon: 'chart', label: 'nav.report' },
  { id: 'settings', icon: 'settings', label: 'nav.settings' }
];

function ml() {
  const [y, m] = state.month.split('-').map(Number);
  return monthLabel(state.lang, y, m);
}

function applyChrome() {
  document.documentElement.lang = state.lang;
  document.documentElement.dir = state.lang === 'ar' ? 'rtl' : 'ltr';
  document.documentElement.dataset.theme = state.theme;
  const bn = document.getElementById('brandName');
  const bs = document.getElementById('brandSub');
  if (bn) bn.textContent = t('app.name');
  if (bs) bs.textContent = t('app.sub');
  const label = document.getElementById('monthLabel');
  if (label) label.textContent = ml();
  const lb = document.getElementById('langBtn');
  if (lb) { lb.textContent = state.lang === 'ar' ? 'EN' : 'ع'; lb.setAttribute('aria-label', state.lang === 'ar' ? 'English' : 'العربية'); }
  const tb = document.getElementById('themeBtn');
  if (tb) tb.setAttribute('aria-label', t('settings.theme'));
  document.title = `${t('app.name')} | ${t('app.sub')}`;
}

function renderTabs() {
  const nav = document.getElementById('tabbar');
  nav.innerHTML = TABS.map(tb => `
    <button type="button" data-route="${tb.id}" aria-current="${state.route === tb.id ? 'page' : 'false'}">
      <span class="tb-ico">${icon(tb.icon, 19)}</span><span>${esc(t(tb.label))}</span>
    </button>`).join('');
  nav.querySelectorAll('[data-route]').forEach(b => b.addEventListener('click', () => go(b.dataset.route)));
}

function go(route, opts = {}) {
  state.route = route;
  if (opts.section) state.openSections.add(opts.section);
  if (location.hash !== '#' + route) history.replaceState(null, '', '#' + route);
  renderTabs();
  render();
  window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
}

function render() {
  applyChrome();
  const view = document.getElementById('view');
  if (state.route === 'closing') renderClosing(view);
  else if (state.route === 'agents') renderAgents(view);
  else if (state.route === 'report') renderReport(view);
  else if (state.route === 'settings') renderSettings(view);
  else renderDashboard(view);
}

/* ---------------- dashboard ---------------- */
function renderDashboard(root) {
  const { counts, lateList } = monthStats();
  const items = allItemsForMonth();
  const runs = monthRuns().slice(0, 4);
  const company = state.settings.company || t('app.name');

  const byOwner = new Map();
  for (const it of items) {
    const st = itemState(it.id);
    if (st.status === 'done' || st.status === 'na') continue;
    const key = (st.owner || '').trim() || t('report.notSet');
    byOwner.set(key, (byOwner.get(key) || 0) + 1);
  }
  const ownerRows = [...byOwner.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  const maxOwner = Math.max(1, ...ownerRows.map(r => r[1]));

  root.innerHTML = `
    <div class="grid g-2">
      <div class="stack">
        <div class="hero">
          <h2>${esc(t('dash.hello'))} ${esc(ml())} · ${esc(company)}</h2>
          <div class="big">${fmtNum(counts.pct * 100, 0)}<small>%</small></div>
          <div class="tiny" style="opacity:.9">${esc(t('dash.progress'))} — ${counts.done} ${esc(t('common.of'))} ${counts.total - counts.na} ${esc(t('common.items'))}</div>
          <div class="hero-bar"><i style="width:${Math.round(counts.pct * 100)}%"></i></div>
          <div class="hero-stats">
            <div class="hero-stat"><b>${counts.done}</b><span>${esc(t('dash.done'))}</span></div>
            <div class="hero-stat"><b>${counts.in_progress}</b><span>${esc(t('dash.inprogress'))}</span></div>
            <div class="hero-stat"><b>${counts.pending}</b><span>${esc(t('dash.pending'))}</span></div>
            <div class="hero-stat"><b>${counts.late}</b><span>${esc(t('dash.late'))}</span></div>
          </div>
        </div>

        <div class="card">
          <div class="card-h"><h2>${esc(t('dash.sections'))}</h2><span class="hint">${esc(t('dash.hint'))}</span></div>
          ${SECTIONS.map(s => {
            const st = sectionStats(s);
            return `<button type="button" class="sec-row" data-sec="${s.id}" style="background:none;border:0;border-bottom:1px solid var(--line-2);width:100%;text-align:start;cursor:pointer;padding:9px 0">
              <span class="ico" style="width:26px;height:26px;border-radius:8px;background:var(--primary-l);color:var(--primary);display:flex;align-items:center;justify-content:center;flex:none">${sectionIcon(s.id)}</span>
              <span class="name">${esc(L(s))}</span>
              ${st.late ? `<span class="pill late">${st.late}</span>` : ''}
              <span class="bar sm"><i style="width:${Math.round(st.pct * 100)}%"></i></span>
              <span class="pct">${fmtNum(st.pct * 100, 0)}%</span>
            </button>`;
          }).join('')}
        </div>

        <div class="card">
          <div class="card-h"><h2>${esc(t('dash.lateList'))}</h2><span class="hint">${lateList.length}</span></div>
          ${lateList.length ? `<ul class="list-min">${lateList.slice(0, 6).map(x => `
            <li>
              <span class="t"><b>${esc(L(x.item))}</b><span>${esc(L(SECTIONS.find(s => s.id === x.item.sectionId)))} · ${esc(fmtDate(state.lang, x.st.due))}</span></span>
              <span class="pill late">${x.daysLate} ${esc(t('common.days'))}</span>
              <button type="button" class="btn sm ghost" data-open-item="${esc(x.item.id)}">${esc(t('common.open'))}</button>
            </li>`).join('')}</ul>` : `<div class="note ok">${icon('check', 16)} ${esc(t('dash.noLate'))}</div>`}
        </div>
      </div>

      <div class="stack">
        <div class="card">
          <div class="card-h"><h2>${esc(t('dash.quick'))}</h2></div>
          <div class="stack" style="gap:8px">
            <button type="button" class="btn primary block" id="goClosing">${icon('clipboard', 17)} ${esc(t('dash.openClosing'))}</button>
            <button type="button" class="btn block" id="goReport">${icon('chart', 17)} ${esc(t('dash.managerReport'))}</button>
            <button type="button" class="btn block" id="expXlsx">${icon('download', 17)} ${esc(t('dash.exportExcel'))}</button>
            <button type="button" class="btn block" id="goAgents">${icon('agents', 17)} ${esc(t('agents.title'))}</button>
          </div>
        </div>

        <div class="card">
          <div class="card-h"><h2>${esc(t('dash.team'))}</h2></div>
          ${ownerRows.length ? ownerRows.map(([name, n]) => `
            <div class="sec-row">
              <span class="name">${esc(name)}</span>
              <span class="bar sm" style="width:90px"><i style="width:${Math.round(n / maxOwner * 100)}%"></i></span>
              <span class="pct">${n}</span>
            </div>`).join('') : `<div class="empty">${esc(t('common.noData'))}</div>`}
        </div>

        <div class="card">
          <div class="card-h"><h2>${esc(t('dash.recentRuns'))}</h2></div>
          ${runs.length ? `<ul class="list-min">${runs.map(r => {
            const a = AGENT_BY_ID[r.agentId];
            const first = (r.result && r.result.summary && r.result.summary[0]) || null;
            return `<li><span class="t"><b>${esc(a ? L(a) : r.agentId)}</b>
              <span>${first ? esc(L(first)) + ': ' + esc(String(first.value)) : esc((r.createdAt || '').slice(0, 10))}</span></span></li>`;
          }).join('')}</ul>` : `<div class="empty">${esc(t('dash.noRuns'))}</div>`}
        </div>
      </div>
    </div>`;

  root.querySelector('#goClosing').addEventListener('click', () => go('closing'));
  root.querySelector('#goReport').addEventListener('click', () => go('report'));
  root.querySelector('#goAgents').addEventListener('click', () => go('agents'));
  root.querySelector('#expXlsx').addEventListener('click', () => exportClosingXlsx());
  root.querySelectorAll('[data-sec]').forEach(b => b.addEventListener('click', () => go('closing', { section: b.dataset.sec })));
  root.querySelectorAll('[data-open-item]').forEach(b => b.addEventListener('click', () => openItemSheet(b.dataset.openItem)));
}

/* ---------------- settings ---------------- */
function renderSettings(root) {
  const s = state.settings;
  root.innerHTML = `
    <div class="page-head"><div><h1>${esc(t('settings.title'))}</h1><p class="sub">${esc(t('app.name'))} — ${esc(t('app.sub'))}</p></div></div>

    <div class="grid g-2">
      <div class="stack">
        <div class="card">
          <div class="card-h"><h2>${esc(t('settings.company'))}</h2></div>
          <div class="field">
            <input type="text" id="company" value="${esc(s.company || '')}" placeholder="${esc(t('settings.company'))}">
            <span class="help">${esc(t('settings.companyHint'))}</span>
          </div>
          <div class="fields-2">
            <div class="field">
              <label for="currency">${esc(t('settings.currency'))}</label>
              <select id="currency">
                ${['SAR', 'AED', 'EGP', 'KWD', 'QAR', 'USD', 'EUR'].map(c => `<option value="${c}" ${s.currency === c ? 'selected' : ''}>${c}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label for="mat">${esc(t('settings.materiality'))} (%)</label>
              <input type="number" id="mat" value="${esc(s.materiality ?? 10)}" min="0" max="100" step="1">
              <span class="help">${esc(t('settings.materialityHint'))}</span>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-h"><h2>${esc(t('settings.team'))}</h2></div>
          <p class="small muted" style="margin-bottom:10px">${esc(t('settings.teamHint'))}</p>
          <ul class="list-min" id="teamList">${(s.team || []).map((n, i) => `<li><span class="t"><b>${esc(n)}</b></span>
            <button type="button" class="iconbtn" data-rm-team="${i}" aria-label="${esc(t('common.delete'))}">${icon('trash', 15)}</button></li>`).join('') || `<li class="muted small">${esc(t('common.noData'))}</li>`}</ul>
          <div class="row" style="margin-top:10px">
            <input type="text" id="teamName" placeholder="${esc(t('settings.teamPlaceholder'))}" style="flex:1;min-height:40px;border:1px solid var(--line);border-radius:10px;background:var(--bg);padding:8px 12px">
            <button type="button" class="btn sm" id="addTeam">${icon('plus', 15)} ${esc(t('settings.teamAdd'))}</button>
          </div>
        </div>

        <div class="card">
          <div class="card-h"><h2>${esc(t('settings.look'))}</h2></div>
          <div class="row">
            <div class="chips">
              <button type="button" class="chip" data-theme="light" aria-pressed="${state.theme === 'light'}">${esc(t('settings.light'))}</button>
              <button type="button" class="chip" data-theme="dark" aria-pressed="${state.theme === 'dark'}">${esc(t('settings.dark'))}</button>
            </div>
            <span class="spacer"></span>
            <div class="chips">
              <button type="button" class="chip" data-lang="ar" aria-pressed="${state.lang === 'ar'}">العربية</button>
              <button type="button" class="chip" data-lang="en" aria-pressed="${state.lang === 'en'}">English</button>
            </div>
          </div>
        </div>
      </div>

      <div class="stack">
        <div id="coaWrap"></div>
        <div class="card">
          <div class="card-h"><h2>${esc(t('settings.data'))}</h2></div>
          <p class="small muted" style="margin-bottom:10px">${esc(t('settings.dataHint'))}</p>
          <div class="stack" style="gap:8px">
            <button type="button" class="btn block" id="backup">${icon('download', 16)} ${esc(t('settings.exportData'))}</button>
            <button type="button" class="btn block" id="restoreBtn">${icon('upload', 16)} ${esc(t('settings.importData'))}</button>
            <input type="file" id="restoreFile" accept="application/json" hidden>
            <button type="button" class="btn block danger" id="resetMonth">${icon('trash', 16)} ${esc(t('settings.resetMonth'))}</button>
          </div>
        </div>

        <div class="card">
          <div class="card-h"><h2>${esc(t('settings.install'))}</h2></div>
          <p class="small muted">${esc(t('settings.installHint'))}</p>
          <button type="button" class="btn sm" id="installBtn" style="margin-top:8px">${icon('download', 15)} ${esc(t('settings.install'))}</button>
        </div>

        <div class="card">
          <div class="card-h"><h2>${esc(t('settings.about'))}</h2></div>
          <p class="small muted">${esc(t('settings.aboutText'))}</p>
          <div class="divider"></div>
          <p class="tiny muted">${esc(t('settings.version'))}: 1.0.0 · ${esc(t('settings.storage'))}: IndexedDB</p>
        </div>
      </div>
    </div>`;

  const coaWrap = root.querySelector('#coaWrap');
  if (coaWrap) renderCoaSettings(coaWrap);

  root.querySelector('#company').addEventListener('change', async (e) => { state.settings.company = e.target.value.trim(); await saveSettings(); toast(t('settings.saved')); });
  root.querySelector('#currency').addEventListener('change', async (e) => { state.settings.currency = e.target.value; await saveSettings(); });
  root.querySelector('#mat').addEventListener('change', async (e) => { state.settings.materiality = Number(e.target.value) || 0; await saveSettings(); toast(t('settings.saved')); });
  root.querySelector('#addTeam').addEventListener('click', async () => {
    const inp = root.querySelector('#teamName');
    const v = inp.value.trim();
    if (!v) return;
    state.settings.team = [...(state.settings.team || []), v];
    await saveSettings();
    renderSettings(root);
  });
  root.querySelectorAll('[data-rm-team]').forEach(b => b.addEventListener('click', async () => {
    state.settings.team.splice(Number(b.dataset.rmTeam), 1);
    await saveSettings();
    renderSettings(root);
  }));
  root.querySelectorAll('[data-theme]').forEach(b => b.addEventListener('click', async () => {
    state.theme = b.dataset.theme; await saveSettings(); applyChrome(); renderSettings(root);
  }));
  root.querySelectorAll('[data-lang]').forEach(b => b.addEventListener('click', async () => {
    state.lang = b.dataset.lang; await saveSettings(); renderTabs(); render();
  }));
  root.querySelector('#backup').addEventListener('click', async () => {
    const all = await DB.all();
    const blob = new Blob([JSON.stringify({ app: 'nasseq-closing', version: 1, exportedAt: new Date().toISOString(), data: all }, null, 2)], { type: 'application/json' });
    download(blob, `nasseq-closing-backup-${todayKey()}.json`);
  });
  root.querySelector('#restoreBtn').addEventListener('click', () => root.querySelector('#restoreFile').click());
  root.querySelector('#restoreFile').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || parsed.app !== 'nasseq-closing' || !parsed.data) throw new Error('bad');
      for (const [k, v] of Object.entries(parsed.data)) await DB.set(k, v);
      await loadAll();
      toast(t('common.saved'));
      go('dashboard');
    } catch (err) {
      toast(t('settings.importError'));
    }
  });
  root.querySelector('#resetMonth').addEventListener('click', () => {
    confirmSheet(t('settings.resetConfirm'), async () => {
      state.monthData.items = {};
      state.monthData.custom = [];
      await saveMonth();
      toast(t('common.deleted'));
      go('dashboard');
    });
  });
  root.querySelector('#installBtn').addEventListener('click', async () => {
    if (window.__installPrompt) {
      window.__installPrompt.prompt();
      const res = await window.__installPrompt.userChoice;
      if (res.outcome === 'accepted') window.__installPrompt = null;
    } else {
      toast(t('settings.installed'));
    }
  });
}

/* ---------------- month picker ---------------- */
function openMonthPicker() {
  const [y, m] = state.month.split('-').map(Number);
  openSheet({
    title: t('common.month'),
    body: `<div class="field"><label for="mp">${esc(t('common.month'))}</label><input type="month" id="mp" value="${esc(state.month)}"></div>
      <div class="row"><button type="button" class="btn sm" id="mpNow">${esc(t('common.today'))}</button></div>`,
    footer: `<span class="spacer"></span><button type="button" class="btn" data-close>${esc(t('common.cancel'))}</button>
      <button type="button" class="btn primary" id="mpGo">${esc(t('common.open'))}</button>`,
    onMount(el) {
      el.querySelector('#mpNow').addEventListener('click', () => { el.querySelector('#mp').value = monthKeyOf(); });
      el.querySelector('#mpGo').addEventListener('click', async () => {
        const v = el.querySelector('#mp').value;
        if (!v) return;
        closeSheet();
        await loadMonth(v);
        await DB.set('lastMonth', v);
        applyChrome();
        render();
        toast(t('toast.monthChanged'));
      });
    }
  });
}

/* ---------------- boot ---------------- */
async function boot() {
  await loadAll();
  setRerender(render);
  renderTabs();

  const route = (location.hash || '').replace('#', '');
  state.route = TABS.some(tb => tb.id === route) ? route : 'dashboard';

  document.getElementById('monthPrev').addEventListener('click', async () => {
    await loadMonth(shiftMonth(state.month, -1));
    applyChrome(); render();
  });
  document.getElementById('monthNext').addEventListener('click', async () => {
    await loadMonth(shiftMonth(state.month, 1));
    applyChrome(); render();
  });
  document.getElementById('monthLabel').addEventListener('click', openMonthPicker);
  document.getElementById('themeBtn').addEventListener('click', async () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    await saveSettings(); applyChrome();
    render();
  });
  document.getElementById('langBtn').addEventListener('click', async () => {
    state.lang = state.lang === 'ar' ? 'en' : 'ar';
    await saveSettings(); renderTabs(); render();
  });
  document.getElementById('printBtn').addEventListener('click', () => {
    if (state.route !== 'report') go('report');
    setTimeout(() => window.print(), 220);
  });
  document.getElementById('brandBtn').addEventListener('click', () => go('dashboard'));
  window.addEventListener('hashchange', () => {
    const r = (location.hash || '').replace('#', '');
    if (TABS.some(tb => tb.id === r) && r !== state.route) { state.route = r; renderTabs(); render(); }
  });

  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); window.__installPrompt = e; });

  render();

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    });
  }
}

boot();
