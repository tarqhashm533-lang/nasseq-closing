/* ==========================================================================
   دليل الحسابات — بيانات عرض عامة فقط (لا تحتوي أي بيانات حقيقية لأي عميل)
   المالك يستورد دليل حساباته من ملف على جهازه؛ يبقى في IndexedDB محليًا فقط.
   ========================================================================== */

export const DEMO_ACCOUNTS = [
  { id: '1000', ar: 'النقدية بالصندوق', en: 'Cash on hand', type: 'asset', role: 'cash' },
  { id: '1010', ar: 'النقدية بالبنك', en: 'Cash at bank', type: 'asset', role: 'bank' },
  { id: '1100', ar: 'العملاء (مدينون)', en: 'Customers (receivables)', type: 'asset', role: 'customer' },
  { id: '1200', ar: 'المخزون', en: 'Inventory', type: 'asset', role: 'inventory' },
  { id: '1300', ar: 'مصروفات مدفوعة مقدمًا', en: 'Prepaid expenses', type: 'asset' },
  { id: '2000', ar: 'الموردون (دائنون)', en: 'Suppliers (payables)', type: 'liability', role: 'supplier' },
  { id: '2100', ar: 'مصروفات مستحقة', en: 'Accrued expenses', type: 'liability', role: 'accrued' },
  { id: '2200', ar: 'ضريبة القيمة المضافة', en: 'VAT', type: 'liability', role: 'vat' },
  { id: '3000', ar: 'رأس المال', en: 'Share capital', type: 'equity' },
  { id: '4000', ar: 'إيرادات المبيعات', en: 'Sales revenue', type: 'revenue', role: 'revenue' },
  { id: '5000', ar: 'تكلفة المبيعات', en: 'Cost of sales', type: 'expense' },
  { id: '6000', ar: 'مصروفات إدارية وعمومية', en: 'General and admin expenses', type: 'expense', role: 'expense-default' }
];

export const DEMO_COST_CENTRES = [
  { id: 'CC-01', ar: 'الإدارة', en: 'Administration' },
  { id: 'CC-02', ar: 'المبيعات', en: 'Sales' }
];

export const DEMO_RULES = [
  { id: 'r1', k: 'إيجار', acct: '6000', side: 'debit' },
  { id: 'r2', k: 'كهرباء', acct: '6000', side: 'debit' },
  { id: 'r3', k: 'رواتب', acct: '6000', side: 'debit' },
  { id: 'r4', k: 'مبيعات', acct: '4000', side: 'credit' },
  { id: 'r5', k: 'ضريبة', acct: '2200', side: 'debit' }
];

export const COA_ROLES = [
  { id: 'cash', ar: 'الخزينة النقدية', en: 'Cash' },
  { id: 'bank', ar: 'البنك', en: 'Bank' },
  { id: 'inventory', ar: 'المخزون', en: 'Inventory' },
  { id: 'customer', ar: 'العملاء (مدينون)', en: 'Customers' },
  { id: 'supplier', ar: 'الموردون (دائنون)', en: 'Suppliers' },
  { id: 'revenue', ar: 'الإيرادات', en: 'Revenue' },
  { id: 'expense-default', ar: 'المصروفات الإدارية والعمومية', en: 'General expenses' },
  { id: 'accrued', ar: 'المصروفات المستحقة', en: 'Accrued expenses' },
  { id: 'vat', ar: 'ضريبة القيمة المضافة', en: 'VAT' }
];

export const TYPE_LABEL = {
  asset: { ar: 'أصول', en: 'Asset' },
  liability: { ar: 'التزامات', en: 'Liability' },
  equity: { ar: 'حقوق ملكية', en: 'Equity' },
  revenue: { ar: 'إيرادات', en: 'Revenue' },
  expense: { ar: 'مصروفات', en: 'Expense' }
};

function rolesOf(accounts) {
  const map = {};
  for (const a of accounts) if (a.role) map[a.id] = a.role;
  return map;
}

export const DEMO_COA = {
  source: 'demo',
  accounts: DEMO_ACCOUNTS,
  costCentres: DEMO_COST_CENTRES,
  rules: DEMO_RULES,
  roles: rolesOf(DEMO_ACCOUNTS)
};

let COA = DEMO_COA;

export function setCoa(c) {
  if (!c || !Array.isArray(c.accounts) || !c.accounts.length) { COA = DEMO_COA; return COA; }
  COA = {
    source: c.source || 'imported',
    importedAt: c.importedAt || null,
    accounts: c.accounts.map(a => ({ id: String(a.id), ar: a.ar || a.en || String(a.id), en: a.en || a.ar || String(a.id), type: a.type || 'asset', role: a.role || null })),
    costCentres: Array.isArray(c.costCentres) ? c.costCentres : [],
    rules: Array.isArray(c.rules) ? c.rules : [],
    roles: (c.roles && typeof c.roles === 'object') ? c.roles : rolesOf(c.accounts || [])
  };
  return COA;
}

export function getCoa() { return COA; }
export function acctById(id) { return COA.accounts.find(a => a.id === String(id)) || null; }

export function acctByRole(role) {
  const id = Object.keys(COA.roles).find(k => COA.roles[k] === role);
  return id ? acctById(id) : null;
}

export function acctLabel(a, lang) {
  if (!a) return '—';
  return `${lang === 'en' ? a.en : a.ar} (${a.id})`;
}

/** يتحقق من ملف استيراد ويرجّع كائنًا نظيفًا أو خطأ */
export function parseCoaFile(obj) {
  if (!obj || typeof obj !== 'object') return { error: 'not-json' };
  const accounts = Array.isArray(obj.accounts) ? obj.accounts : (Array.isArray(obj) ? obj : null);
  if (!accounts || !accounts.length) return { error: 'no-accounts' };
  const clean = accounts
    .filter(a => a && (a.id !== undefined && a.id !== null && String(a.id).trim() !== ''))
    .map(a => ({
      id: String(a.id).trim(),
      ar: String(a.ar || a.name || a.en || a.id),
      en: String(a.en || a.name || a.ar || a.id),
      type: ['asset', 'liability', 'equity', 'revenue', 'expense'].includes(a.type) ? a.type : 'asset',
      role: COA_ROLES.some(r => r.id === a.role) ? a.role : null
    }));
  if (!clean.length) return { error: 'no-accounts' };
  return {
    coa: {
      source: 'imported',
      importedAt: new Date().toISOString(),
      accounts: clean,
      costCentres: Array.isArray(obj.costCentres) ? obj.costCentres.filter(c => c && (c.id || c.ar || c.en)).map(c => ({ id: String(c.id || c.ar || c.en), ar: c.ar || c.en || String(c.id), en: c.en || c.ar || String(c.id) })) : [],
      rules: Array.isArray(obj.rules) ? obj.rules.filter(r => r && r.k && r.acct).map(r => ({ id: String(r.id || r.k), k: String(r.k), acct: String(r.acct), side: r.side === 'credit' ? 'credit' : 'debit' })) : []
    }
  };
}

export function suggestAccount(text) {
  const s = String(text || '').toLowerCase();
  if (!s || !COA.rules.length) return null;
  const hit = COA.rules.find(r => r.k && s.includes(String(r.k).toLowerCase()));
  return hit ? acctById(hit.acct) : null;
}
