/* ==========================================================================
   الحالة العامة + التخزين + أدوات الواجهة
   ========================================================================== */

import { DB, monthKeyOf, dueDate, todayKey, daysBetween, uid, esc } from './store.js';
import { t as tRaw } from './i18n.js';
import { SECTIONS, ALL_ITEMS, ITEM_BY_ID, SECTION_BY_ID, STATUSES } from './data.js';
import { setCoa, DEMO_COA } from './coa.js';

export const state = {
  lang: 'ar',
  theme: 'light',
  month: monthKeyOf(),
  settings: { company: '', team: [], materiality: 10, currency: 'SAR' },
  monthData: null,
  runs: [],
  route: 'dashboard',
  filters: { q: '', status: 'all', lateOnly: false },
  openSections: new Set(),
  agentInstalled: [],
  agentFilter: { q: '', cat: 'all' },
  coa: DEMO_COA
};

export function t(k) { return tRaw(state.lang, k); }
export function L(obj) {
  if (!obj) return '';
  if (typeof obj === 'string') return obj;
  return state.lang === 'ar' ? (obj.ar || obj.en || '') : (obj.en || obj.ar || '');
}
export function statusLabel(id) {
  const s = STATUSES.find(x => x.id === id) || STATUSES[0];
  return state.lang === 'ar' ? s.ar : s.en;
}

/* ---------------- persistence ---------------- */

export const DEFAULT_SETTINGS = { company: '', team: [], materiality: 10, currency: 'SAR', lang: 'ar', theme: 'light' };

export async function loadAll() {
  const s = await DB.get('settings', null);
  state.settings = { ...DEFAULT_SETTINGS, ...(s || {}) };
  state.lang = state.settings.lang === 'en' ? 'en' : 'ar';
  state.theme = state.settings.theme === 'dark' ? 'dark' : 'light';
  state.agentInstalled = (await DB.get('agentInstalled', [])) || [];
  state.coa = setCoa(await DB.get('coa', null));
  const lastMonth = await DB.get('lastMonth', null);
  if (lastMonth) state.month = lastMonth;
  await loadMonth(state.month);
  await loadRuns();
}

export async function loadMonth(key) {
  state.month = key;
  const raw = await DB.get('m:' + key, null);
  state.monthData = normalizeMonth(raw, key);
}

export function normalizeMonth(raw, key) {
  const base = raw && typeof raw === 'object' ? raw : {};
  const items = base.items && typeof base.items === 'object' ? base.items : {};
  const custom = Array.isArray(base.custom) ? base.custom : [];
  return { key, items, custom, createdAt: base.createdAt || new Date().toISOString(), updatedAt: base.updatedAt || null };
}

export async function saveMonth() {
  state.monthData.updatedAt = new Date().toISOString();
  await DB.set('m:' + state.month, state.monthData);
  await DB.set('lastMonth', state.month);
}

export async function saveSettings() {
  state.settings.lang = state.lang;
  state.settings.theme = state.theme;
  await DB.set('settings', state.settings);
}

export async function loadRuns() {
  state.runs = (await DB.get('runs', [])) || [];
}

export async function saveRun(run) {
  state.runs = [run, ...state.runs].slice(0, 200);
  await DB.set('runs', state.runs);
}

export async function deleteRun(id) {
  state.runs = state.runs.filter(r => r.id !== id);
  await DB.set('runs', state.runs);
}

export async function saveCoa() {
  await DB.set('coa', state.coa);
  setCoa(state.coa);
}

export async function saveAgentInstalled() {
  await DB.set('agentInstalled', state.agentInstalled);
}

/* ---------------- month data helpers ---------------- */

export function allItemsForMonth() {
  const custom = (state.monthData.custom || []).map(c => ({
    id: c.id, ar: c.ar, en: c.en, sectionId: c.sectionId, role: c.role || 'accountant',
    critical: !!c.critical, custom: true, hintAr: '', hintEn: ''
  }));
  return [...ALL_ITEMS, ...custom];
}

export function itemState(id) {
  const s = state.monthData.items[id];
  if (s) return s;
  const tpl = ITEM_BY_ID[id];
  return { status: 'not_started', owner: '', due: tpl ? dueDate(state.month, tpl.due) : '', notes: '', link: '', updatedAt: null };
}

export function customItem(id) {
  return (state.monthData.custom || []).find(c => c.id === id) || null;
}

export async function setItemState(id, patch) {
  const cur = { ...itemState(id), ...patch };
  cur.updatedAt = new Date().toISOString();
  state.monthData.items[id] = cur;
  await saveMonth();
  return cur;
}

export function isLate(item, st) {
  if (!st || !st.due) return false;
  if (st.status === 'done' || st.status === 'na') return false;
  return st.due < todayKey();
}

export function monthStats() {
  const items = allItemsForMonth();
  const counts = { not_started: 0, in_progress: 0, done: 0, pending: 0, na: 0, late: 0, total: items.length };
  let lateList = [];
  for (const it of items) {
    const st = itemState(it.id);
    counts[st.status] = (counts[st.status] || 0) + 1;
    if (isLate(it, st)) { counts.late++; lateList.push({ item: it, st, daysLate: daysBetween(st.due, todayKey()) }); }
  }
  const denom = counts.total - counts.na;
  counts.pct = denom > 0 ? counts.done / denom : 0;
  lateList.sort((a, b) => b.daysLate - a.daysLate);
  return { counts, lateList };
}

export function sectionStats(section) {
  const items = section.items;
  let done = 0, late = 0, na = 0, inprog = 0, pending = 0, ns = 0;
  for (const it of items) {
    const st = itemState(it.id);
    if (st.status === 'done') done++;
    else if (st.status === 'na') na++;
    else if (st.status === 'in_progress') inprog++;
    else if (st.status === 'pending') pending++;
    else ns++;
    if (isLate(it, st)) late++;
  }
  const denom = items.length - na;
  return { total: items.length, done, late, na, inprog, pending, ns, pct: denom > 0 ? done / denom : 0 };
}

/* ---------------- ui helpers ---------------- */

let toastTimer = null;
export function toast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2400);
}

export function openSheet({ title, body, footer = '', onMount = null, wide = false }) {
  const root = document.getElementById('sheetRoot');
  root.innerHTML = `
    <div class="sheet-backdrop" data-backdrop>
      <div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}" ${wide ? 'style="max-width:820px"' : ''}>
        <div class="sheet-h">
          <h3>${esc(title)}</h3>
          <button type="button" class="x" data-close aria-label="${esc(t('common.close'))}">${icon('x')}</button>
        </div>
        <div class="sheet-body">${body}</div>
        ${footer ? `<div class="sheet-foot">${footer}</div>` : ''}
      </div>
    </div>`;
  const backdrop = root.querySelector('[data-backdrop]');
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) closeSheet(); });
  root.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', closeSheet));
  document.addEventListener('keydown', escClose);
  if (onMount) onMount(root.querySelector('.sheet'));
  return root.querySelector('.sheet');
}

function escClose(e) { if (e.key === 'Escape') closeSheet(); }

export function closeSheet() {
  document.getElementById('sheetRoot').innerHTML = '';
  document.removeEventListener('keydown', escClose);
}

export function confirmSheet(message, onYes, yesLabel) {
  openSheet({
    title: t('common.delete'),
    body: `<p style="font-size:.92rem;line-height:1.7">${esc(message)}</p>`,
    footer: `<button type="button" class="btn" data-close>${esc(t('common.cancel'))}</button>
             <button type="button" class="btn danger" data-yes>${esc(yesLabel || t('common.delete'))}</button>`,
    onMount(sheet) {
      sheet.querySelector('[data-yes]').addEventListener('click', () => { closeSheet(); onYes(); });
    }
  });
}

/* ---------------- icons ---------------- */
const PATHS = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  check: '<path d="M20 6L9 17l-5-5"/>',
  clipboard: '<path d="M9 4h6v3H9z"/><path d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h12a2 2 0 002-2V7a2 2 0 00-2-2h-2"/><path d="M8 12h8M8 16h5"/>',
  agents: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.9l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.9-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.9.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.9 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1A1.7 1.7 0 004.6 9a1.7 1.7 0 00-.3-1.9l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.9.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.9-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.9V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M18 6L6 18M6 6l12 12"/>',
  chevron: '<path d="M6 9l6 6 6-6"/>',
  users: '<path d="M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 00-3-3.9"/>',
  receipt: '<path d="M5 3h14v18l-3-2-2 2-2-2-2 2-3-2z"/><path d="M9 8h6M9 12h6"/>',
  bank: '<path d="M3 10l9-6 9 6"/><path d="M5 10v9M19 10v9M9 10v9M15 10v9M3 21h18"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  box: '<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/>',
  building: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h6v6"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 118 0v3"/>',
  download: '<path d="M12 3v12M7 11l5 5 5-5M4 21h16"/>',
  print: '<path d="M7 9V4h10v5M7 19H5a2 2 0 01-2-2v-4a2 2 0 012-2h14a2 2 0 012 2v4a2 2 0 01-2 2h-2M7 15h10v5H7z"/>',
  trash: '<path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13"/>',
  link: '<path d="M10 13a5 5 0 007 0l2-2a5 5 0 00-7-7l-1 1"/><path d="M14 11a5 5 0 00-7 0l-2 2a5 5 0 007 7l1-1"/>',
  star: '<path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.1L12 17.2 6.5 20l1-6.1L3 9.6l6.2-.9z"/>',
  warn: '<path d="M12 3l9 16H3z"/><path d="M12 9v5M12 17h.01"/>',
  upload: '<path d="M12 21V9M7 13l5-5 5 5M4 4h16"/>',
  refresh: '<path d="M21 12a9 9 0 11-3-6.7M21 4v5h-5"/>',
  file: '<path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z"/><path d="M14 3v5h5"/>',
  table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 10v10M15 10v10"/>'
};

export function icon(name, size = 18, cls = '') {
  const p = PATHS[name] || PATHS.check;
  return `<svg class="${cls}" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
}

export function sectionIcon(id) {
  const map = { payroll: 'users', opex: 'receipt', banks: 'bank', accruals: 'clock', vat: 'shield', inventory: 'box', assets: 'building', revenue: 'chart', closing: 'lock' };
  return icon(map[id] || 'clipboard');
}

export function chipStatus(id) {
  return `<span class="pill st-${id}"><i class="dot"></i>${esc(statusLabel(id))}</span>`;
}
