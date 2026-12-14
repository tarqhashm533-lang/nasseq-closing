/* ==========================================================================
   وحدة الإقفال الشهري: القائمة، الفلاتر، بطاقة البند
   ========================================================================== */
import { esc, fmtDate, dueDate, todayKey, daysBetween, uid } from './store.js';
import { state, t, L, itemState, setItemState, isLate, sectionStats, openSheet, closeSheet, toast, icon, sectionIcon, chipStatus, confirmSheet, customItem } from './core.js';
import { SECTIONS, STATUSES, SECTION_BY_ID } from './data.js';

function matches(item, st) {
  const f = state.filters;
  if (f.lateOnly && !isLate(item, st)) return false;
  if (f.status !== 'all' && st.status !== f.status) return false;
  if (f.q) {
    const q = f.q.toLowerCase();
    const hay = [L(item), item.hintAr, item.hintEn, st.notes, st.owner, st.due].join(' ').toLowerCase();
    if (!hay.includes(q)) return false;
  }
  return true;
}

export function renderClosing(root) {
  const f = state.filters;
  const totalLate = state.monthData ? Object.keys(state.monthData.items).length : 0;

  const chips = [{ id: 'all', label: t('common.all') }, ...STATUSES.map(s => ({ id: s.id, label: L(s) }))];

  root.innerHTML = `
    <div class="page-head">
      <div>
        <h1>${esc(t('closing.title'))}</h1>
        <p class="sub">${esc(t('app.tagline'))}</p>
      </div>
      <button type="button" class="btn sm primary" id="addItemBtn">${icon('plus', 16)} ${esc(t('closing.addItem'))}</button>
    </div>

    <div class="toolbar">
      <div class="search">
        ${icon('search', 17)}
        <input type="search" id="q" value="${esc(f.q)}" placeholder="${esc(t('closing.searchPlaceholder'))}" aria-label="${esc(t('common.search'))}">
      </div>
      <div class="chips" id="statusChips">
        ${chips.map(c => `<button type="button" class="chip" data-status="${c.id}" aria-pressed="${f.status === c.id}">${esc(c.label)}</button>`).join('')}
      </div>
      <button type="button" class="chip" id="lateChip" aria-pressed="${f.lateOnly ? 'true' : 'false'}">${icon('warn', 14)} ${esc(t('closing.lateOnly'))}</button>
      <button type="button" class="chip" id="expandAll">${esc(t('closing.expandAll'))}</button>
      <button type="button" class="chip" id="collapseAll">${esc(t('closing.collapseAll'))}</button>
    </div>

    <div id="sections"></div>`;

  const list = root.querySelector('#sections');
  let anyVisible = false;

  for (const s of SECTIONS) {
    const st = sectionStats(s);
    const items = s.items.map(it => ({ it, st: itemState(it.id) }));
    const visible = items.filter(x => matches(x.it, x.st));
    const custom = (state.monthData.custom || []).filter(c => c.sectionId === s.id)
      .map(c => ({ it: { id: c.id, ar: c.ar, en: c.en, sectionId: s.id, custom: true, critical: !!c.critical, hintAr: '', hintEn: '' }, st: itemState(c.id) }))
      .filter(x => matches(x.it, x.st));
    const all = [...visible, ...custom];
    if (!all.length && (f.q || f.status !== 'all' || f.lateOnly)) continue;
    anyVisible = true;

    const isOpen = state.openSections.has(s.id) || (f.q || f.status !== 'all' || f.lateOnly);
    const block = document.createElement('div');
    block.className = 'section-block' + (isOpen ? ' open' : '');
    block.dataset.section = s.id;
    block.innerHTML = `
      <button type="button" class="section-head" data-head="${s.id}">
        <span class="ico">${sectionIcon(s.id)}</span>
        <span class="t">
          <b>${esc(L(s))}</b>
          <span>${st.done} ${esc(t('common.of'))} ${st.total - st.na} ${esc(t('common.items'))}${st.late ? ' · ' + st.late + ' ' + esc(t('common.overdue')) : ''}</span>
        </span>
        <span class="prog"><span class="bar sm"><i style="width:${Math.round(st.pct * 100)}%"></i></span></span>
        <span class="caret">${icon('chevron', 18)}</span>
      </button>
      <div class="section-body">${all.map(x => itemRow(x.it, x.st)).join('') ||
        `<div class="empty">${esc(t('closing.emptySection'))}</div>`}</div>`;
    list.appendChild(block);
  }

  if (!anyVisible) {
    list.innerHTML = `<div class="card empty"><b>${esc(t('closing.noResults'))}</b>
      <button type="button" class="btn sm" id="resetFilters" style="margin-top:10px">${esc(t('closing.resetFilters'))}</button></div>`;
    list.querySelector('#resetFilters').addEventListener('click', () => {
      state.filters = { q: '', status: 'all', lateOnly: false };
      renderClosing(root);
    });
  }

  /* events */
  const q = root.querySelector('#q');
  let qTimer = null;
  q.addEventListener('input', () => {
    clearTimeout(qTimer);
    qTimer = setTimeout(() => { state.filters.q = q.value.trim(); renderClosing(root); const el = root.querySelector('#q'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 260);
  });
  root.querySelectorAll('[data-status]').forEach(b => b.addEventListener('click', () => {
    state.filters.status = b.dataset.status; renderClosing(root);
  }));
  root.querySelector('#lateChip').addEventListener('click', () => { state.filters.lateOnly = !state.filters.lateOnly; renderClosing(root); });
  root.querySelector('#expandAll').addEventListener('click', () => { SECTIONS.forEach(s => state.openSections.add(s.id)); renderClosing(root); });
  root.querySelector('#collapseAll').addEventListener('click', () => { state.openSections.clear(); state.filters = { ...state.filters, q: '', status: 'all', lateOnly: false }; renderClosing(root); });
  root.querySelectorAll('[data-head]').forEach(b => b.addEventListener('click', () => {
    const id = b.dataset.head;
    if (state.openSections.has(id)) state.openSections.delete(id); else state.openSections.add(id);
    const block = b.closest('.section-block');
    block.classList.toggle('open');
  }));
  root.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => openItemSheet(b.dataset.open)));
  root.querySelectorAll('[data-toggle]').forEach(b => b.addEventListener('click', async (e) => {
    e.stopPropagation();
    const id = b.dataset.toggle;
    const st = itemState(id);
    const next = st.status === 'done' ? 'not_started' : 'done';
    await setItemState(id, { status: next });
    renderClosing(root);
  }));
  root.querySelector('#addItemBtn').addEventListener('click', openAddItemSheet);
}

function itemRow(item, st) {
  const late = isLate(item, st);
  const meta = [];
  if (st.owner) meta.push(esc(st.owner));
  if (st.notes) meta.push(`<span title="${esc(t('closing.hasNote'))}">${icon('file', 12)}</span>`);
  if (st.link) meta.push(`<a href="${esc(st.link)}" target="_blank" rel="noopener" onclick="event.stopPropagation()" title="${esc(t('closing.attached'))}">${icon('link', 12)}</a>`);
  return `<div class="item s-${st.status}">
    <button type="button" class="state" data-toggle="${esc(item.id)}" aria-label="${esc(t('closing.quickDone'))}">
      ${icon('check', 14)}
    </button>
    <button type="button" class="body" data-open="${esc(item.id)}">
      <span class="title">${esc(L(item))}${item.critical ? ` <span class="star" title="${esc(t('closing.critical'))}">${icon('star', 12)}</span>` : ''}</span>
      <span class="meta">
        ${meta.join(' · ')}
        ${st.due ? `<span class="${late ? 'warn' : ''}">${esc(fmtDate(state.lang, st.due))}${late ? ' · ' + daysBetween(st.due, todayKey()) + ' ' + esc(t('common.days')) : ''}</span>` : ''}
      </span>
    </button>
    <div class="right">${chipStatus(st.status)}</div>
  </div>`;
}

export function openItemSheet(id) {
  const tpl = SECTION_BY_ID && Object.values(SECTION_BY_ID).flatMap(s => s.items).find(i => i.id === id);
  const cust = customItem(id);
  const item = tpl || (cust ? { id: cust.id, ar: cust.ar, en: cust.en, sectionId: cust.sectionId, hintAr: '', hintEn: '', critical: cust.critical, custom: true } : null);
  if (!item) return;
  const st = itemState(id);
  const section = SECTIONS.find(s => s.id === item.sectionId);
  const team = (state.settings.team || []);

  const body = `
    <p class="small muted" style="margin-bottom:10px">${esc(section ? L(section) : '')}</p>
    <div class="status-grid" id="statusGrid">
      ${STATUSES.map(s => `<button type="button" class="btn sm" data-st="${s.id}" aria-pressed="${st.status === s.id}">${esc(L(s))}</button>`).join('')}
    </div>
    ${(item.hintAr || item.hintEn) ? `<p class="small muted" style="margin:12px 0 0"><b>${esc(t('closing.hint'))}</b> ${esc(L({ ar: item.hintAr, en: item.hintEn }))}</p>` : ''}
    <div class="divider"></div>
    <div class="fields-2">
      <div class="field">
        <label for="iOwner">${esc(t('common.owner'))}</label>
        <input type="text" id="iOwner" list="teamList" value="${esc(st.owner)}" placeholder="${esc(t('closing.ownerPlaceholder'))}">
        <datalist id="teamList">${team.map(n => `<option value="${esc(n)}"></option>`).join('')}</datalist>
      </div>
      <div class="field">
        <label for="iDue">${esc(t('closing.dueDate'))}</label>
        <input type="date" id="iDue" value="${esc(st.due || '')}">
      </div>
    </div>
    <div class="field">
      <label for="iNotes">${esc(t('common.notes'))}</label>
      <textarea id="iNotes" placeholder="${esc(t('closing.notesPlaceholder'))}">${esc(st.notes)}</textarea>
    </div>
    <div class="field">
      <label for="iLink">${esc(t('closing.link'))} <span class="muted tiny">(${esc(t('common.optional'))})</span></label>
      <input type="text" id="iLink" value="${esc(st.link)}" placeholder="${esc(t('closing.linkPlaceholder'))}" inputmode="url">
    </div>
    ${st.updatedAt ? `<p class="tiny muted">${esc(t('closing.updated'))}: ${esc(st.updatedAt.slice(0, 16).replace('T', ' '))}</p>` : ''}`;

  let chosen = st.status;
  const footer = `${item.custom ? `<button type="button" class="btn danger sm" id="delItem">${esc(t('common.delete'))}</button>` : ''}
    <span class="spacer"></span>
    <button type="button" class="btn" data-close>${esc(t('common.cancel'))}</button>
    <button type="button" class="btn primary" id="saveItem">${esc(t('common.save'))}</button>`;

  const sheet = openSheet({
    title: L(item),
    body,
    footer,
    onMount(el) {
      el.querySelectorAll('[data-st]').forEach(b => b.addEventListener('click', () => {
        chosen = b.dataset.st;
        el.querySelectorAll('[data-st]').forEach(x => x.setAttribute('aria-pressed', x === b ? 'true' : 'false'));
      }));
      el.querySelector('#saveItem').addEventListener('click', async () => {
        await setItemState(id, {
          status: chosen,
          owner: el.querySelector('#iOwner').value.trim(),
          due: el.querySelector('#iDue').value,
          notes: el.querySelector('#iNotes').value.trim(),
          link: el.querySelector('#iLink').value.trim()
        });
        closeSheet();
        toast(t('common.saved'));
        rerender();
      });
      const del = el.querySelector('#delItem');
      if (del) del.addEventListener('click', () => {
        confirmSheet(t('closing.deleteConfirm'), async () => {
          state.monthData.custom = (state.monthData.custom || []).filter(c => c.id !== id);
          delete state.monthData.items[id];
          const { saveMonth } = await import('./core.js');
          await saveMonth();
          closeSheet();
          toast(t('common.deleted'));
          rerender();
        });
      });
    }
  });
  return sheet;
}

function openAddItemSheet() {
  const body = `
    <div class="field">
      <label for="nTitle">${esc(t('closing.itemTitle'))} <span class="req">*</span></label>
      <input type="text" id="nTitle" placeholder="${esc(t('closing.itemTitlePlaceholder'))}">
    </div>
    <div class="field">
      <label for="nSection">${esc(t('report.section'))}</label>
      <select id="nSection">${SECTIONS.map(s => `<option value="${s.id}">${esc(L(s))}</option>`).join('')}</select>
    </div>
    <div class="field">
      <label for="nDue">${esc(t('closing.dueDate'))}</label>
      <input type="date" id="nDue" value="${esc(dueDate(state.month, 0))}">
    </div>`;
  openSheet({
    title: t('closing.newItem'),
    body,
    footer: `<span class="spacer"></span>
      <button type="button" class="btn" data-close>${esc(t('common.cancel'))}</button>
      <button type="button" class="btn primary" id="createItem">${esc(t('common.add'))}</button>`,
    onMount(el) {
      el.querySelector('#createItem').addEventListener('click', async () => {
        const title = el.querySelector('#nTitle').value.trim();
        if (!title) { el.querySelector('#nTitle').focus(); return; }
        const sectionId = el.querySelector('#nSection').value;
        const due = el.querySelector('#nDue').value;
        const id = uid('c');
        state.monthData.custom = state.monthData.custom || [];
        state.monthData.custom.push({ id, sectionId, ar: title, en: title, critical: false });
        state.monthData.items[id] = { status: 'not_started', owner: '', due, notes: '', link: '', updatedAt: new Date().toISOString() };
        const { saveMonth } = await import('./core.js');
        await saveMonth();
        state.openSections.add(sectionId);
        closeSheet();
        toast(t('toast.itemAdded'));
        rerender();
      });
    }
  });
}

let rerenderFn = () => {};
export function setRerender(fn) { rerenderFn = fn; }
function rerender() { rerenderFn(); }
