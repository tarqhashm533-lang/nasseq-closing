/* ==========================================================================
   الإعدادات ← دليل الحسابات: استيراد محلي فقط (لا توجد بيانات حقيقية في الكود)
   ========================================================================== */
import { esc, download } from './store.js';
import { state, t, L, saveCoa, toast, icon, confirmSheet } from './core.js';
import { DEMO_COA, COA_ROLES, TYPE_LABEL, parseCoaFile } from './coa.js';

export function renderCoaSettings(root) {
  const coa = state.coa;
  const lang = state.lang;
  const q = (state.coaQuery || '').trim().toLowerCase();
  const accts = coa.accounts.filter(a => !q || (a.ar + ' ' + a.en + ' ' + a.id).toLowerCase().includes(q));
  const imported = coa.source === 'imported';
  const mapped = Object.keys(coa.roles || {}).length;

  root.innerHTML = `
    <div class="card">
      <div class="card-h">
        <h2>${lang === 'ar' ? 'دليل الحسابات' : 'Chart of accounts'}</h2>
        <span class="hint">${coa.accounts.length} ${lang === 'ar' ? 'حسابًا' : 'accounts'} · ${mapped} ${lang === 'ar' ? 'مربوط بدور' : 'mapped'}</span>
      </div>
      <p class="small muted" style="margin-bottom:10px">${lang === 'ar'
        ? 'التطبيق المنشور فيه دليل عرض عام فقط. دليل حساباتك الحقيقي تستمپورته من ملف على جهازك، ويُحفظ في متصفحك وحده ولا يُرفع لأي مكان.'
        : 'The published app ships a generic demo chart only. Your real chart is imported from a file on your device and stored in your browser alone.'}</p>

      <div class="row" style="gap:8px;margin-bottom:10px">
        <button type="button" class="btn sm primary" id="coaImport">${icon('upload', 15)} ${lang === 'ar' ? 'استيراد ملف دليل الحسابات' : 'Import chart file'}</button>
        <button type="button" class="btn sm" id="coaTpl">${icon('download', 15)} ${lang === 'ar' ? 'تنزيل قالب فارغ' : 'Download template'}</button>
        ${imported ? `<button type="button" class="btn sm ghost" id="coaClear">${lang === 'ar' ? 'حذف المستورد والرجوع للعرض' : 'Remove import'}</button>` : ''}
        <input type="file" id="coaFile" accept="application/json,.json" hidden>
      </div>
      ${imported
        ? `<div class="note ok" style="margin-bottom:10px">${icon('check', 15)} ${lang === 'ar' ? 'مستورد محليًا' : 'Imported locally'}${coa.importedAt ? ' — ' + esc(coa.importedAt.slice(0, 10)) : ''}</div>`
        : `<div class="note info" style="margin-bottom:10px">${icon('info', 15)} ${lang === 'ar' ? 'دليل العرض العام مستخدم الآن (أكواد 1000–6000 للتوضيح).' : 'The generic demo chart is in use.'}</div>`}

      <div class="search" style="margin-bottom:10px">${icon('search', 16)}
        <input type="search" id="coaQ" value="${esc(state.coaQuery || '')}" placeholder="${lang === 'ar' ? 'ابحث بكود أو اسم…' : 'Search by code or name…'}">
      </div>

      <div class="tbl-wrap" style="max-height:320px;overflow:auto">
        <table class="tbl" style="min-width:0">
          <thead><tr><th style="width:72px">${lang === 'ar' ? 'الكود' : 'Code'}</th><th>${lang === 'ar' ? 'الحساب' : 'Account'}</th>
          <th style="width:76px">${lang === 'ar' ? 'النوع' : 'Type'}</th><th style="width:150px">${lang === 'ar' ? 'الدور' : 'Role'}</th></tr></thead>
          <tbody>
            ${accts.map(a => {
              const role = state.coa.roles[a.id] || '';
              return `<tr><td class="num mono">${esc(a.id)}</td><td>${esc(lang === 'ar' ? a.ar : a.en)}</td>
                <td class="tiny muted">${esc(L(TYPE_LABEL[a.type] || { ar: a.type, en: a.type }))}</td>
                <td><select data-role-for="${esc(a.id)}"><option value="">—</option>
                  ${COA_ROLES.map(r => `<option value="${r.id}" ${role === r.id ? 'selected' : ''}>${esc(lang === 'ar' ? r.ar : r.en)}</option>`).join('')}
                </select></td></tr>`;
            }).join('') || `<tr><td colspan="4" class="muted small" style="text-align:center;padding:14px">${lang === 'ar' ? 'لا نتيجة' : 'No match'}</td></tr>`}
          </tbody>
        </table>
      </div>
      ${coa.rules.length ? `<p class="tiny muted" style="margin-top:10px">${lang === 'ar' ? 'خريطة الكلمات من الملف: ' : 'Keyword map from file: '}${esc(coa.rules.slice(0, 6).map(r => r.k + '→' + r.acct).join(' · '))}${coa.rules.length > 6 ? ' …' : ''}</p>` : ''}
    </div>`;

  const qEl = root.querySelector('#coaQ');
  let tm = null;
  qEl.addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(() => { state.coaQuery = qEl.value; renderCoaSettings(root); const el = root.querySelector('#coaQ'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 220); });

  root.querySelectorAll('[data-role-for]').forEach(sel => sel.addEventListener('change', async () => {
    const id = sel.dataset.roleFor, role = sel.value;
    for (const k of Object.keys(state.coa.roles)) if (state.coa.roles[k] === role && k !== id) delete state.coa.roles[k];
    if (role) state.coa.roles[id] = role; else delete state.coa.roles[id];
    await saveCoa(); toast(t('settings.saved'));
  }));

  root.querySelector('#coaImport').addEventListener('click', () => root.querySelector('#coaFile').click());
  root.querySelector('#coaFile').addEventListener('change', async (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    try {
      const parsed = parseCoaFile(JSON.parse(await f.text()));
      if (parsed.error) { toast(lang === 'ar' ? 'الملف غير صالح: لازم يحتوي accounts' : 'Invalid file: accounts required'); return; }
      state.coa = parsed.coa;
      await saveCoa(); renderCoaSettings(root);
      toast(lang === 'ar' ? 'تم استيراد الدليل على جهازك' : 'Chart imported on your device');
    } catch (err) {
      toast(lang === 'ar' ? 'الملف غير صالح' : 'Invalid file');
    }
  });

  root.querySelector('#coaTpl').addEventListener('click', () => {
    const tpl = {
      note: 'استبدل هذه الحسابات بحساباتك. role اختياري: cash, bank, inventory, customer, supplier, revenue, expense-default, accrued, vat',
      accounts: [{ id: '1000', ar: 'اسم الحساب', en: 'Account name', type: 'asset', role: 'cash' }],
      costCentres: [{ id: 'CC-01', ar: 'مركز تكلفة', en: 'Cost centre' }],
      rules: [{ k: 'كلمة', acct: '1000', side: 'debit' }]
    };
    download(new Blob([JSON.stringify(tpl, null, 2)], { type: 'application/json' }), 'chart-of-accounts-template.json');
  });

  const clear = root.querySelector('#coaClear');
  if (clear) clear.addEventListener('click', () => {
    confirmSheet(lang === 'ar' ? 'حذف الدليل المستورد من هذا الجهاز والرجوع لدليل العرض؟' : 'Remove the imported chart from this device?', async () => {
      state.coa = JSON.parse(JSON.stringify(DEMO_COA));
      await saveCoa(); renderCoaSettings(root); toast(t('common.deleted'));
    });
  });
}
