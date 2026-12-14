/* ==========================================================================
   وكلاء المحاسبة — تعريفات ومحركات حساب بقواعد واضحة (بدون تخمين)
   ========================================================================== */
import { toNum, round2, fmtNum, monthKeyOf } from './store.js';
import { acctByRole } from './coa.js';

const N = v => toNum(v);
const sum = a => a.reduce((x, y) => x + (Number(y) || 0), 0);
const LBL = (ar, en) => ({ ar, en });

/* ---------------- 1. تسوية البنك ---------------- */
const BANK_TYPES = [
  { v: 'deposit_in_transit', ar: 'إيداع في الطريق', en: 'Deposit in transit', side: 'bank' },
  { v: 'outstanding_check', ar: 'شيك لم يُصرف', en: 'Outstanding cheque', side: 'bank' },
  { v: 'bank_charge', ar: 'عمولة/مصروف بنكي', en: 'Bank charge', side: 'book' },
  { v: 'bank_interest', ar: 'فائدة دائنة', en: 'Interest credited', side: 'book' },
  { v: 'unrecorded_deposit', ar: 'تحصيل مباشر غير مسجل', en: 'Direct collection not recorded', side: 'book' },
  { v: 'direct_debit', ar: 'خصم مباشر غير مسجل', en: 'Direct debit not recorded', side: 'book' }
];

const bankRec = {
  id: 'bank-rec', cat: 'settle', icon: 'bank',
  ar: 'تسوية البنك', en: 'Bank reconciliation',
  descAr: 'يطابق رصيد كشف البنك مع الدفاتر، ويطلع الفرق غير المفسر والقيود المقترحة.',
  descEn: 'Matches the statement balance to the books, isolates any unexplained difference and drafts adjusting entries.',
  fields: [
    { id: 'bankBal', type: 'money', required: true, ar: 'رصيد كشف البنك آخر الشهر', en: 'Bank statement closing balance' },
    { id: 'bookBal', type: 'money', required: true, ar: 'رصيد حساب البنك في الدفاتر', en: 'Bank balance in the books' }
  ],
  table: {
    ar: 'بنود التسوية', en: 'Reconciling items',
    cols: [
      { id: 'desc', type: 'text', ar: 'الوصف', en: 'Description' },
      { id: 'type', type: 'select', ar: 'النوع', en: 'Type', options: BANK_TYPES },
      { id: 'amount', type: 'money', ar: 'المبلغ', en: 'Amount' }
    ]
  },
  example: () => ({ fields: { bankBal: 128450.75, bookBal: 131721.1 }, rows: [
    { desc: 'إيداع 29/12 لم يظهر بالكشف', type: 'deposit_in_transit', amount: 9200 },
    { desc: 'شيك رقم 1145', type: 'outstanding_check', amount: 4200 },
    { desc: 'عمولة تحويلات ديسمبر', type: 'bank_charge', amount: 169.45 },
    { desc: 'تحصيل من عميل عبر البنك', type: 'unrecorded_deposit', amount: 1899.1 }
  ]}),
  run(input) {
    const missing = [];
    const bankBal = N(input.bankBal), bookBal = N(input.bookBal);
    if (bankBal === null) missing.push(LBL('رصيد كشف البنك', 'Bank statement balance'));
    if (bookBal === null) missing.push(LBL('رصيد حساب البنك في الدفاتر', 'Bank balance in the books'));
    if (missing.length) return { missing };

    const rows = (input.rows || []).filter(r => r && N(r.amount) !== null && r.type);
    const pick = (types) => rows.filter(r => types.includes(r.type));
    const deposits = sum(pick(['deposit_in_transit']).map(r => N(r.amount)));
    const checks = sum(pick(['outstanding_check']).map(r => N(r.amount)));
    const charges = sum(pick(['bank_charge', 'direct_debit']).map(r => N(r.amount)));
    const credits = sum(pick(['bank_interest', 'unrecorded_deposit']).map(r => N(r.amount)));

    const bankAdj = round2(bankBal + deposits - checks);
    const bookAdj = round2(bookBal + credits - charges);
    const diff = round2(bankAdj - bookAdj);
    const balanced = Math.abs(diff) < 0.005;

    const notes = [balanced
      ? { type: 'ok', ar: 'التسوية متطابقة: الرصيد المعدّل للبنك يساوي الرصيد المعدّل للدفاتر.', en: 'Fully reconciled: adjusted bank equals adjusted books.' }
      : { type: 'bad', ar: `الفرق غير مفسر: ${fmtNum(diff, 2)}. راجع بنودًا غير مسجلة في أحد الطرفين قبل الإقفال.`, en: `Unexplained difference: ${fmtNum(diff, 2)}. Find the unrecorded item before closing.` }];

    const entries = rows.filter(r => r.type !== 'deposit_in_transit' && r.type !== 'outstanding_check')
      .map(r => {
        const amt = N(r.amount) || 0;
        const debitSide = (r.type === 'bank_charge' || r.type === 'direct_debit');
        return [
          r.desc || '—',
          debitSide ? 'من ح/ المصروف البنكي — إلى ح/ البنك' : 'من ح/ البنك — إلى ح/ الإيراد أو الذمم',
          debitSide ? 'Dr. Bank charges / Cr. Bank' : 'Dr. Bank / Cr. Income or AR',
          amt
        ];
      });

    return {
      summary: [
        { ar: 'الرصيد المعدّل للبنك', en: 'Adjusted bank', value: fmtNum(bankAdj, 2), tone: 'primary' },
        { ar: 'الرصيد المعدّل للدفاتر', en: 'Adjusted books', value: fmtNum(bookAdj, 2) },
        { ar: 'الفرق', en: 'Difference', value: fmtNum(diff, 2), tone: balanced ? 'green' : 'red' }
      ],
      notes,
      tables: [
        { title: LBL('خطوات التسوية', 'Reconciliation steps'), cols: [
          { ar: 'البيان', en: 'Line' }, { ar: 'المبلغ', en: 'Amount', num: true }
        ], rows: [
          [LBL('رصيد كشف البنك', 'Bank statement balance'), bankBal],
          [LBL('(+) إيداعات في الطريق', '(+) Deposits in transit'), deposits],
          [LBL('(−) شيكات لم تُصرف', '(−) Outstanding cheques'), -checks],
          [LBL('= الرصيد المعدّل للبنك', '= Adjusted bank'), bankAdj],
          [LBL('رصيد الدفاتر', 'Book balance'), bookBal],
          [LBL('(+) إيداعات وفوائد غير مسجلة', '(+) Unrecorded credits'), credits],
          [LBL('(−) عمولات وخصومات غير مسجلة', '(−) Unrecorded charges'), -charges],
          [LBL('= الرصيد المعدّل للدفاتر', '= Adjusted books'), bookAdj]
        ], totalsRow: [LBL('الفرق', 'Difference'), diff] },
        ...(entries.length ? [{ title: LBL('قيود مقترحة (جانب الدفاتر)', 'Suggested entries (book side)'), cols: [
          { ar: 'الوصف', en: 'Description' }, { ar: 'القيد', en: 'Entry' }, { ar: 'In English', en: 'In English' }, { ar: 'المبلغ', en: 'Amount', num: true }
        ], rows: entries }] : [])
      ],
      sheet: LBL('تسوية البنك', 'Bank reconciliation')
    };
  }
};

/* ---------------- 2. تحليل انحرافات ---------------- */
const variance = {
  id: 'variance', cat: 'analyse', icon: 'chart',
  ar: 'تحليل انحرافات', en: 'Variance analysis',
  descAr: 'يقارن الموازنة بالفعلي ويحدد الانحرافات الجوهرية بالمبلغ والنسبة.',
  descEn: 'Compares budget to actual and flags material variances by amount and percentage.',
  fields: [
    { id: 'threshold', type: 'num', def: 10, ar: 'حد المادية (%)', en: 'Materiality threshold (%)' },
    { id: 'amountThreshold', type: 'money', ar: 'حد مادي بالمبلغ (اختياري)', en: 'Materiality amount (optional)' }
  ],
  table: {
    ar: 'بنود الموازنة والفعلي', en: 'Budget vs actual',
    cols: [
      { id: 'item', type: 'text', ar: 'البند', en: 'Line item' },
      { id: 'budget', type: 'money', ar: 'الموازنة', en: 'Budget' },
      { id: 'actual', type: 'money', ar: 'الفعلي', en: 'Actual' }
    ]
  },
  example: () => ({ fields: { threshold: 10 }, rows: [
    { item: 'إيرادات المبيعات', budget: 400000, actual: 452000 },
    { item: 'تكلفة المبيعات', budget: 240000, actual: 268000 },
    { item: 'مصروف الرواتب', budget: 80000, actual: 80000 },
    { item: 'مصروف التسويق', budget: 25000, actual: 41200 },
    { item: 'مصروف الإيجار', budget: 36000, actual: 36000 },
    { item: 'مصروفات إدارية', budget: 18000, actual: 15400 }
  ]}),
  run(input) {
    const rows = (input.rows || []).filter(r => r && (r.item || N(r.budget) !== null || N(r.actual) !== null));
    if (!rows.length) return { missing: [LBL('سطر واحد على الأقل من بنود الموازنة', 'At least one budget line')] };
    const threshold = N(input.threshold) === null ? 10 : N(input.threshold);
    const amountThreshold = N(input.amountThreshold);

    const out = rows.map(r => {
      const b = N(r.budget) || 0, a = N(r.actual) || 0;
      const v = round2(a - b);
      const pct = b !== 0 ? v / b : null;
      const material = (pct !== null && Math.abs(pct * 100) >= threshold) || (amountThreshold !== null && Math.abs(v) >= amountThreshold);
      return { item: r.item || '—', b, a, v, pct, material };
    }).sort((x, y) => Math.abs(y.v) - Math.abs(x.v));

    const totalB = round2(sum(out.map(r => r.b)));
    const totalA = round2(sum(out.map(r => r.a)));
    const materialCount = out.filter(r => r.material).length;

    return {
      summary: [
        { ar: 'إجمالي الموازنة', en: 'Total budget', value: fmtNum(totalB, 2) },
        { ar: 'إجمالي الفعلي', en: 'Total actual', value: fmtNum(totalA, 2) },
        { ar: 'صافي الانحراف', en: 'Net variance', value: fmtNum(totalA - totalB, 2), tone: totalA - totalB >= 0 ? 'green' : 'red' },
        { ar: 'انحرافات جوهرية', en: 'Material', value: String(materialCount), tone: materialCount ? 'red' : 'green' }
      ],
      notes: [materialCount
        ? { type: 'warn', ar: `${materialCount} بند تجاوز حد المادية (${fmtNum(threshold, 0)}%${amountThreshold !== null ? ' أو ' + fmtNum(amountThreshold, 2) : ''}). اشرح كل بند قبل الإقفال.`, en: `${materialCount} line(s) passed materiality (${fmtNum(threshold, 0)}%${amountThreshold !== null ? ' or ' + fmtNum(amountThreshold, 2) : ''}). Explain each before closing.` }
        : { type: 'ok', ar: 'لا يوجد انحراف جوهري حسب الحد المحدد.', en: 'No material variance under the chosen threshold.' }],
      tables: [{
        title: LBL('جدول الانحرافات', 'Variance table'),
        cols: [
          { ar: 'البند', en: 'Line' }, { ar: 'الموازنة', en: 'Budget', num: true }, { ar: 'الفعلي', en: 'Actual', num: true },
          { ar: 'الانحراف', en: 'Variance', num: true }, { ar: 'النسبة', en: '%', num: true }, { ar: 'الحالة', en: 'Flag' }
        ],
        rows: out.map(r => [r.item, r.b, r.a, r.v,
          r.pct === null ? '—' : fmtNum(r.pct * 100, 1) + '%',
          r.material ? LBL('جوهري', 'Material') : LBL('عادي', 'Normal')]),
        totalsRow: [LBL('الإجمالي', 'Total'), totalB, totalA, round2(totalA - totalB),
          totalB ? fmtNum((totalA - totalB) / totalB * 100, 1) + '%' : '—', '']
      }],
      sheet: LBL('تحليل الانحرافات', 'Variance analysis')
    };
  }
};

/* ---------------- 3. جدول استحقاقات ومقدمات ---------------- */
const accrual = {
  id: 'accrual', cat: 'close', icon: 'clock',
  ar: 'جدول استحقاقات ومقدمات', en: 'Accruals & prepayments',
  descAr: 'يبني جدول استهلاك شهري للمصروف المقدم أو الإيراد المؤجل مع المتبقي كل شهر.',
  descEn: 'Builds a monthly amortisation schedule with the remaining balance each month.',
  fields: [
    { id: 'total', type: 'money', required: true, ar: 'المبلغ الإجمالي', en: 'Total amount' },
    { id: 'start', type: 'month', required: true, ar: 'شهر البداية', en: 'Start month' },
    { id: 'months', type: 'num', required: true, def: 12, ar: 'عدد الأشهر', en: 'Number of months' },
    { id: 'kind', type: 'select', def: 'prepaid', ar: 'النوع', en: 'Type', options: [
      { v: 'prepaid', ar: 'مصروف مقدم', en: 'Prepaid expense' },
      { v: 'deferred_revenue', ar: 'إيراد مقدم', en: 'Deferred revenue' },
      { v: 'accrued_expense', ar: 'مصروف مستحق', en: 'Accrued expense' }
    ]}
  ],
  example: () => ({ fields: { total: 36000, start: monthKeyOf(), months: 12, kind: 'prepaid' }, rows: [] }),
  run(input) {
    const missing = [];
    const total = N(input.total), months = N(input.months);
    if (total === null) missing.push(LBL('المبلغ الإجمالي', 'Total amount'));
    if (!input.start) missing.push(LBL('شهر البداية', 'Start month'));
    if (months === null || months < 1) missing.push(LBL('عدد الأشهر (1 أو أكثر)', 'Number of months (1 or more)'));
    if (missing.length) return { missing };

    const n = Math.round(months);
    const monthly = round2(total / n);
    const [sy, sm] = input.start.split('-').map(Number);
    const rows = [];
    let cumulative = 0;
    for (let i = 0; i < n; i++) {
      const d = new Date(sy, sm - 1 + i, 1);
      const label = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
      const amt = (i === n - 1) ? round2(total - cumulative) : monthly;
      cumulative = round2(cumulative + amt);
      rows.push([label, amt, cumulative, round2(total - cumulative)]);
    }
    const kindLabel = { prepaid: LBL('مصروف مقدم', 'Prepaid expense'), deferred_revenue: LBL('إيراد مقدم', 'Deferred revenue'), accrued_expense: LBL('مصروف مستحق', 'Accrued expense') }[input.kind || 'prepaid'];

    return {
      summary: [
        { ar: 'القسط الشهري', en: 'Monthly amount', value: fmtNum(monthly, 2), tone: 'primary' },
        { ar: 'عدد الأشهر', en: 'Months', value: String(n) },
        { ar: 'النوع', en: 'Type', value: kindLabel }
      ],
      notes: [{ type: 'info', ar: `القسط ${fmtNum(monthly, 2)} × ${n} شهر. الشهر الأخير يستوعب فرق التقريب.`, en: `${fmtNum(monthly, 2)} × ${n} months; the last month absorbs rounding.` }],
      tables: [{
        title: LBL('جدول الاستهلاك', 'Amortisation schedule'),
        cols: [
          { ar: 'الشهر', en: 'Month' }, { ar: 'قيمة الشهر', en: 'Charge', num: true },
          { ar: 'التراكمي', en: 'Cumulative', num: true }, { ar: 'المتبقي', en: 'Remaining', num: true }
        ],
        rows,
        totalsRow: [LBL('الإجمالي', 'Total'), total, '', '']
      }],
      sheet: LBL('جدول الاستحقاقات', 'Accrual schedule')
    };
  }
};

/* ---------------- 4. مطابقة أرصدة ---------------- */
const recon = {
  id: 'recon', cat: 'settle', icon: 'table',
  ar: 'مطابقة أرصدة', en: 'Balance matching',
  descAr: 'يطابق قائمتين (دفاترنا وكشف الطرف الآخر) ويطلع المتطابق وغير المتطابق والفرق.',
  descEn: 'Matches two lists (our ledger vs the counterparty statement) and reports differences.',
  fields: [
    { id: 'tol', type: 'money', def: 0, ar: 'حد التسامح في المبلغ', en: 'Amount tolerance' },
    { id: 'labelA', type: 'text', def: 'دفاترنا', ar: 'اسم القائمة الأولى', en: 'First list name' },
    { id: 'labelB', type: 'text', def: 'كشف الطرف الآخر', ar: 'اسم القائمة الثانية', en: 'Second list name' }
  ],
  table: {
    ar: 'بنود القائمتين', en: 'Both lists',
    cols: [
      { id: 'side', type: 'select', ar: 'القائمة', en: 'List', options: [
        { v: 'A', ar: 'الأولى', en: 'First' }, { v: 'B', ar: 'الثانية', en: 'Second' }
      ]},
      { id: 'ref', type: 'text', ar: 'المرجع', en: 'Reference' },
      { id: 'amount', type: 'money', ar: 'المبلغ', en: 'Amount' }
    ]
  },
  example: () => ({ fields: { tol: 1 }, rows: [
    { side: 'A', ref: 'INV-1041', amount: 12000 }, { side: 'A', ref: 'INV-1042', amount: 8750 }, { side: 'A', ref: 'INV-1043', amount: 4300 },
    { side: 'B', ref: 'INV-1041', amount: 12000 }, { side: 'B', ref: 'INV-1042', amount: 8700 }, { side: 'B', ref: 'INV-1049', amount: 2600 }
  ]}),
  run(input) {
    const rows = (input.rows || []).filter(r => r && r.side && N(r.amount) !== null);
    const A = rows.filter(r => r.side === 'A').map(r => ({ ref: r.ref || '', amount: N(r.amount), used: false }));
    const B = rows.filter(r => r.side === 'B').map(r => ({ ref: r.ref || '', amount: N(r.amount), used: false }));
    if (!A.length || !B.length) return { missing: [LBL('سطر واحد على الأقل في كل قائمة', 'At least one row in each list')] };
    const tol = Math.abs(N(input.tol) || 0);
    const pairs = [];
    const take = (a, pred, type) => {
      const b = B.find(x => !x.used && pred(x, a));
      if (!b) return false;
      b.used = true; a.used = true;
      pairs.push({ type, ref: a.ref || b.ref, a: a.amount, b: b.amount, diff: round2(a.amount - b.amount) });
      return true;
    };
    for (const a of A) take(a, (x, y) => x.ref && y.ref && x.ref === y.ref && Math.abs(x.amount - y.amount) <= tol, 'exact');
    for (const a of A) if (!a.used) take(a, (x, y) => Math.abs(x.amount - y.amount) <= tol, 'amount');
    for (const a of A) if (!a.used) take(a, (x, y) => x.ref && y.ref && x.ref === y.ref, 'ref');

    const onlyA = A.filter(a => !a.used);
    const onlyB = B.filter(b => !b.used);
    const totA = round2(sum(A.map(a => a.amount)));
    const totB = round2(sum(B.map(b => b.amount)));
    const typeLabel = {
      exact: LBL('مطابق تمامًا', 'Exact'),
      amount: LBL('مطابق بالمبلغ', 'Amount match'),
      ref: LBL('مطابق بالمرجع — فرق مبلغ', 'Ref match — amount differs')
    };

    return {
      summary: [
        { ar: 'متطابق', en: 'Matched', value: String(pairs.length), tone: 'green' },
        { ar: 'في القائمة الأولى فقط', en: 'Only in first', value: String(onlyA.length), tone: onlyA.length ? 'red' : '' },
        { ar: 'في القائمة الثانية فقط', en: 'Only in second', value: String(onlyB.length), tone: onlyB.length ? 'red' : '' },
        { ar: 'فرق الإجمالي', en: 'Total difference', value: fmtNum(round2(totA - totB), 2), tone: Math.abs(totA - totB) < 0.005 ? 'green' : 'red' }
      ],
      notes: [(onlyA.length || onlyB.length)
        ? { type: 'warn', ar: `${onlyA.length + onlyB.length} بند غير مطابق. كل بند يحتاج مستندًا أو تسوية قبل الإقفال.`, en: `${onlyA.length + onlyB.length} unmatched row(s) need a document or an adjustment before closing.` }
        : { type: 'ok', ar: 'كل البنود مطابقة.', en: 'Every row is matched.' }],
      tables: [
        { title: LBL('البنود المطابقة', 'Matched rows'), cols: [
          { ar: 'المرجع', en: 'Ref' }, { ar: 'الأولى', en: 'First', num: true }, { ar: 'الثانية', en: 'Second', num: true },
          { ar: 'الفرق', en: 'Diff', num: true }, { ar: 'نوع المطابقة', en: 'Match' }
        ], rows: pairs.map(p => [p.ref || '—', p.a, p.b, p.diff, typeLabel[p.type]]) },
        { title: LBL('غير مطابق', 'Unmatched'), cols: [
          { ar: 'القائمة', en: 'List' }, { ar: 'المرجع', en: 'Ref' }, { ar: 'المبلغ', en: 'Amount', num: true }
        ], rows: [...onlyA.map(a => ['A', a.ref || '—', a.amount]), ...onlyB.map(b => ['B', b.ref || '—', b.amount])] }
      ],
      sheet: LBL('مطابقة الأرصدة', 'Balance matching')
    };
  }
};

/* ---------------- 5. مراجعة قيود ---------------- */
const journal = {
  id: 'journal', cat: 'analyse', icon: 'clipboard',
  ar: 'مراجعة قيود', en: 'Journal review',
  descAr: 'يتحقق من توازن القيود ويكشف التكرار والمراجع الناقصة والأرقام الدائرية.',
  descEn: 'Checks entry balance and flags duplicates, missing references and round amounts.',
  table: {
    ar: 'القيود', en: 'Journal lines',
    cols: [
      { id: 'date', type: 'date', ar: 'التاريخ', en: 'Date' },
      { id: 'ref', type: 'text', ar: 'رقم القيد', en: 'Entry no.' },
      { id: 'account', type: 'text', ar: 'الحساب', en: 'Account' },
      { id: 'desc', type: 'text', ar: 'البيان', en: 'Description' },
      { id: 'debit', type: 'money', ar: 'مدين', en: 'Debit' },
      { id: 'credit', type: 'money', ar: 'دائن', en: 'Credit' }
    ]
  },
  example: () => ({ rows: [
    { date: '2026-12-05', ref: 'JV-1001', account: 'مصروف إيجار', desc: 'إيجار ديسمبر', debit: 36000, credit: 0 },
    { date: '2026-12-05', ref: 'JV-1001', account: 'البنك', desc: 'إيجار ديسمبر', debit: 0, credit: 36000 },
    { date: '2026-12-11', ref: 'JV-1002', account: 'مصروف تسويق', desc: 'حملة', debit: 15000, credit: 0 },
    { date: '2026-12-11', ref: 'JV-1002', account: 'مورد إعلانات', desc: 'حملة', debit: 0, credit: 14000 },
    { date: '2026-12-14', ref: '', account: 'عهدة نقدية', desc: 'بدون مرجع', debit: 5000, credit: 0 },
    { date: '2026-12-20', ref: 'JV-1004', account: 'مصروف صيانة', desc: 'رقم دائري', debit: 20000, credit: 0 },
    { date: '2026-12-20', ref: 'JV-1004', account: 'البنك', desc: 'رقم دائري', debit: 0, credit: 20000 }
  ]}),
  run(input) {
    const rows = (input.rows || []).filter(r => r && (N(r.debit) !== null || N(r.credit) !== null || r.account || r.ref));
    if (!rows.length) return { missing: [LBL('سطر واحد على الأقل من القيود', 'At least one journal line')] };

    const groups = new Map();
    rows.forEach((r, i) => {
      const key = (r.ref || '').trim() || ('__' + (r.date || '') + '_' + i);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(r);
    });

    const issues = [];
    const entryRows = [];
    let unbalanced = 0, totalD = 0, totalC = 0;
    for (const [ref, lines] of groups) {
      const d = round2(sum(lines.map(l => N(l.debit) || 0)));
      const c = round2(sum(lines.map(l => N(l.credit) || 0)));
      totalD = round2(totalD + d); totalC = round2(totalC + c);
      const diff = round2(d - c);
      const ok = Math.abs(diff) < 0.005;
      if (!ok) {
        unbalanced++;
        issues.push({ ar: `القيد ${ref.startsWith('__') ? '(بدون مرجع)' : ref}: غير متوازن بفرق ${fmtNum(diff, 2)}`, en: `Entry ${ref.startsWith('__') ? '(no ref)' : ref}: unbalanced by ${fmtNum(diff, 2)}` });
      }
      entryRows.push([ref.startsWith('__') ? '—' : ref, lines.length, d, c, diff, ok ? LBL('متوازن', 'Balanced') : LBL('غير متوازن', 'Unbalanced')]);
    }

    const seen = new Set();
    let dupCount = 0, roundCount = 0, noRef = 0, bothSides = 0;
    for (const r of rows) {
      const key = [r.date, r.ref, r.account, N(r.debit) || 0, N(r.credit) || 0].join('|');
      if (seen.has(key)) {
        dupCount++;
        issues.push({ ar: `سطر مكرر: ${r.ref || '(بدون مرجع)'} — ${r.account || ''} بمبلغ ${fmtNum((N(r.debit) || 0) + (N(r.credit) || 0), 2)}`, en: `Duplicate: ${r.ref || '(no ref)'} — ${r.account || ''} for ${fmtNum((N(r.debit) || 0) + (N(r.credit) || 0), 2)}` });
      }
      seen.add(key);
      const amt = Math.max(N(r.debit) || 0, N(r.credit) || 0);
      if (amt >= 10000 && amt % 1000 === 0) {
        roundCount++;
        issues.push({ ar: `رقم دائري: ${r.ref || '(بدون مرجع)'} — ${fmtNum(amt, 0)} على ${r.account || ''}`, en: `Round number: ${r.ref || '(no ref)'} — ${fmtNum(amt, 0)} on ${r.account || ''}` });
      }
      if (!(r.ref || '').trim()) noRef++;
      if ((N(r.debit) || 0) > 0 && (N(r.credit) || 0) > 0) {
        bothSides++;
        issues.push({ ar: `سطر به مدين ودائن معًا: ${r.ref || '(بدون مرجع)'}`, en: `Line with both debit and credit: ${r.ref || '(no ref)'}` });
      }
    }

    const diff = round2(totalD - totalC);
    return {
      summary: [
        { ar: 'عدد القيود', en: 'Entries', value: String(groups.size) },
        { ar: 'قيود غير متوازنة', en: 'Unbalanced', value: String(unbalanced), tone: unbalanced ? 'red' : 'green' },
        { ar: 'أسطر مكررة', en: 'Duplicates', value: String(dupCount), tone: dupCount ? 'red' : 'green' },
        { ar: 'فرق المدين والدائن', en: 'Debit − credit', value: fmtNum(diff, 2), tone: Math.abs(diff) < 0.005 ? 'green' : 'red' }
      ],
      notes: [
        Math.abs(diff) < 0.005
          ? { type: 'ok', ar: 'إجمالي المدين يساوي إجمالي الدائن.', en: 'Total debits equal total credits.' }
          : { type: 'bad', ar: `الملف غير متوازن بفرق ${fmtNum(diff, 2)}.`, en: `The file is out of balance by ${fmtNum(diff, 2)}.` },
        ...(noRef ? [{ type: 'warn', ar: `${noRef} سطر بدون رقم قيد — يحتاج مرجعًا للتتبع.`, en: `${noRef} line(s) without an entry number.` }] : []),
        ...(roundCount ? [{ type: 'warn', ar: `${roundCount} مبلغ دائري (مضاعف 1000) — راجع المستند.`, en: `${roundCount} round amount(s) (multiple of 1,000).` }] : [])
      ],
      tables: [
        { title: LBL('ملخص القيود', 'Entry summary'), cols: [
          { ar: 'القيد', en: 'Entry' }, { ar: 'عدد الأسطر', en: 'Lines', num: true }, { ar: 'مدين', en: 'Debit', num: true },
          { ar: 'دائن', en: 'Credit', num: true }, { ar: 'الفرق', en: 'Diff', num: true }, { ar: 'الحالة', en: 'Status' }
        ], rows: entryRows, totalsRow: [LBL('الإجمالي', 'Total'), rows.length, totalD, totalC, diff, ''] },
        ...(issues.length ? [{ title: LBL('ملاحظات المراجعة', 'Review findings'), cols: [{ ar: 'الملاحظة', en: 'Finding' }], rows: issues.map(i => [i]) }] : [])
      ],
      sheet: LBL('مراجعة القيود', 'Journal review')
    };
  }
};

/* ---------------- 6. حساب الإقفال ---------------- */
const closingCalc = {
  id: 'closing', cat: 'close', icon: 'lock',
  ar: 'حساب الإقفال', en: 'Closing calculation',
  descAr: 'يحسب مجمل وربح التشغيل وصافي الربح، ويطلع قيود الإقفال وحركة الأرباح المحتجزة.',
  descEn: 'Computes gross, operating and net profit, plus the closing entries and retained earnings roll-forward.',
  fields: [
    { id: 'revenue', type: 'money', required: true, ar: 'إجمالي الإيرادات', en: 'Total revenue' },
    { id: 'cogs', type: 'money', def: 0, ar: 'تكلفة المبيعات', en: 'Cost of sales' },
    { id: 'opex', type: 'money', def: 0, ar: 'المصروفات التشغيلية', en: 'Operating expenses' },
    { id: 'otherIncome', type: 'money', def: 0, ar: 'إيرادات أخرى', en: 'Other income' },
    { id: 'otherExpense', type: 'money', def: 0, ar: 'مصروفات أخرى', en: 'Other expenses' },
    { id: 'taxRate', type: 'num', def: 0, ar: 'نسبة ضريبة الدخل (%)', en: 'Income tax rate (%)' },
    { id: 'openingRetained', type: 'money', def: 0, ar: 'الأرباح المحتجزة الافتتاحية', en: 'Opening retained earnings' },
    { id: 'dividends', type: 'money', def: 0, ar: 'توزيعات الأرباح', en: 'Dividends paid' }
  ],
  example: () => ({ fields: { revenue: 452000, cogs: 268000, opex: 172600, otherIncome: 0, otherExpense: 3000, taxRate: 20, openingRetained: 150000, dividends: 20000 }, rows: [] }),
  run(input) {
    const revenue = N(input.revenue);
    if (revenue === null) return { missing: [LBL('إجمالي الإيرادات', 'Total revenue')] };
    const cogs = N(input.cogs) || 0, opex = N(input.opex) || 0;
    const otherIncome = N(input.otherIncome) || 0, otherExpense = N(input.otherExpense) || 0;
    const taxRate = N(input.taxRate) || 0;
    const opening = N(input.openingRetained) || 0, dividends = N(input.dividends) || 0;

    const gross = round2(revenue - cogs);
    const operating = round2(gross - opex);
    const pbt = round2(operating + otherIncome - otherExpense);
    const tax = round2(pbt > 0 ? pbt * taxRate / 100 : 0);
    const net = round2(pbt - tax);
    const retainedEnd = round2(opening + net - dividends);

    const revA = acctByRole('revenue'), expA = acctByRole('expense-default'), vatA = acctByRole('vat');
    const revN = revA ? `${revA.ar} (${revA.id})` : 'الإيرادات';
    const expN = expA ? `${expA.ar} (${expA.id})` : 'المصروفات التشغيلية';
    const vatN = vatA ? `${vatA.ar} (${vatA.id})` : 'ضريبة الدخل المستحقة';
    const entries = [
      [`من ح/ ${revN} — إلى ح/ ملخص الدخل`, 'Dr. Revenue / Cr. Income summary', revenue],
      ['من ح/ ملخص الدخل — إلى ح/ تكلفة المبيعات', 'Dr. Income summary / Cr. Cost of sales', cogs],
      [`من ح/ ملخص الدخل — إلى ح/ ${expN}`, 'Dr. Income summary / Cr. Operating expenses', opex]
    ];
    if (otherIncome) entries.push(['من ح/ إيرادات أخرى — إلى ح/ ملخص الدخل', 'Dr. Other income / Cr. Income summary', otherIncome]);
    if (otherExpense) entries.push(['من ح/ ملخص الدخل — إلى ح/ مصروفات أخرى', 'Dr. Income summary / Cr. Other expenses', otherExpense]);
    if (tax) entries.push([`من ح/ ملخص الدخل — إلى ح/ ${vatN}`, 'Dr. Income summary / Cr. Tax payable', tax]);
    entries.push(['من ح/ ملخص الدخل — إلى ح/ الأرباح المحتجزة', 'Dr. Income summary / Cr. Retained earnings', net]);
    if (dividends) entries.push(['من ح/ الأرباح المحتجزة — إلى ح/ توزيعات مستحقة', 'Dr. Retained earnings / Cr. Dividends payable', dividends]);

    return {
      summary: [
        { ar: 'مجمل الربح', en: 'Gross profit', value: fmtNum(gross, 2), tone: 'primary' },
        { ar: 'ربح التشغيل', en: 'Operating profit', value: fmtNum(operating, 2) },
        { ar: 'الربح قبل الضريبة', en: 'Profit before tax', value: fmtNum(pbt, 2) },
        { ar: 'صافي الربح', en: 'Net profit', value: fmtNum(net, 2), tone: net >= 0 ? 'green' : 'red' }
      ],
      notes: [
        { type: 'info', ar: `هامش مجمل الربح ${revenue ? fmtNum(gross / revenue * 100, 1) : '—'}%، وهامش صافي الربح ${revenue ? fmtNum(net / revenue * 100, 1) : '—'}%.`, en: `Gross margin ${revenue ? fmtNum(gross / revenue * 100, 1) : '—'}%, net margin ${revenue ? fmtNum(net / revenue * 100, 1) : '—'}%.` },
        ...(pbt <= 0 ? [{ type: 'warn', ar: 'لا توجد ضريبة مستحقة لأن الربح قبل الضريبة صفر أو سالب.', en: 'No tax due: profit before tax is zero or negative.' }] : [])
      ],
      tables: [
        { title: LBL('قائمة الدخل المختصرة', 'Condensed income statement'), cols: [
          { ar: 'البيان', en: 'Line' }, { ar: 'المبلغ', en: 'Amount', num: true }
        ], rows: [
          [LBL('الإيرادات', 'Revenue'), revenue],
          [LBL('(−) تكلفة المبيعات', '(−) Cost of sales'), -cogs],
          [LBL('= مجمل الربح', '= Gross profit'), gross],
          [LBL('(−) المصروفات التشغيلية', '(−) Operating expenses'), -opex],
          [LBL('= ربح التشغيل', '= Operating profit'), operating],
          [LBL('(+) إيرادات أخرى', '(+) Other income'), otherIncome],
          [LBL('(−) مصروفات أخرى', '(−) Other expenses'), -otherExpense],
          [LBL('= الربح قبل الضريبة', '= Profit before tax'), pbt],
          [LBL('(−) ضريبة الدخل', '(−) Income tax'), -tax],
          [LBL('= صافي الربح', '= Net profit'), net]
        ] },
        { title: LBL('قيود الإقفال المقترحة', 'Suggested closing entries'), cols: [
          { ar: 'القيد', en: 'Entry' }, { ar: 'In English', en: 'In English' }, { ar: 'المبلغ', en: 'Amount', num: true }
        ], rows: entries },
        { title: LBL('حركة الأرباح المحتجزة', 'Retained earnings roll-forward'), cols: [
          { ar: 'البيان', en: 'Line' }, { ar: 'المبلغ', en: 'Amount', num: true }
        ], rows: [
          [LBL('الرصيد الافتتاحي', 'Opening balance'), opening],
          [LBL('(+) صافي الربح', '(+) Net profit'), net],
          [LBL('(−) توزيعات', '(−) Dividends'), -dividends],
          [LBL('= الرصيد الختامي', '= Closing balance'), retainedEnd]
        ], totalsRow: [LBL('الرصيد الختامي', 'Closing balance'), retainedEnd] }
      ],
      sheet: LBL('حساب الإقفال', 'Closing calculation')
    };
  }
};

/* ---------------- 7. تقرير مصروفات ---------------- */
const expenseReport = {
  id: 'expenses', cat: 'close', icon: 'receipt',
  ar: 'تقرير مصروفات', en: 'Expense report',
  descAr: 'يجمع المصروفات بالتصنيف ويطلع النسب وأعلى البنود والإجمالي مع الضريبة.',
  descEn: 'Groups expenses by category with shares, top items, VAT and totals.',
  table: {
    ar: 'المصروفات', en: 'Expenses',
    cols: [
      { id: 'date', type: 'date', ar: 'التاريخ', en: 'Date' },
      { id: 'desc', type: 'text', ar: 'الوصف', en: 'Description' },
      { id: 'category', type: 'text', ar: 'التصنيف', en: 'Category' },
      { id: 'amount', type: 'money', ar: 'المبلغ قبل الضريبة', en: 'Net amount' },
      { id: 'vat', type: 'money', ar: 'الضريبة', en: 'VAT' }
    ]
  },
  example: () => ({ rows: [
    { date: '2026-12-02', desc: 'إيجار المكتب', category: 'إيجار', amount: 30000, vat: 4500 },
    { date: '2026-12-04', desc: 'فاتورة كهرباء', category: 'خدمات', amount: 4200, vat: 630 },
    { date: '2026-12-08', desc: 'اشتراك برنامج محاسبة', category: 'اشتراكات', amount: 1800, vat: 270 },
    { date: '2026-12-10', desc: 'حملة إعلانية', category: 'تسويق', amount: 12000, vat: 1800 },
    { date: '2026-12-15', desc: 'وقود ومندوبين', category: 'تشغيل', amount: 2600, vat: 390 },
    { date: '2026-12-22', desc: 'صيانة مكيفات', category: 'خدمات', amount: 1500, vat: 225 }
  ]}),
  run(input) {
    const rows = (input.rows || []).filter(r => r && N(r.amount) !== null);
    if (!rows.length) return { missing: [LBL('سطر واحد على الأقل من المصروفات', 'At least one expense line')] };
    const items = rows.map(r => ({ date: r.date || '', desc: r.desc || '—', cat: (r.category || '').trim() || LBL('غير مصنف', 'Uncategorised'), net: N(r.amount) || 0, vat: N(r.vat) || 0 }));
    const byCat = new Map();
    for (const it of items) {
      const key = typeof it.cat === 'string' ? it.cat : (it.cat.ar || 'غير مصنف');
      const label = it.cat;
      if (!byCat.has(key)) byCat.set(key, { label, count: 0, net: 0, vat: 0 });
      const g = byCat.get(key);
      g.count++; g.net = round2(g.net + it.net); g.vat = round2(g.vat + it.vat);
    }
    const totalNet = round2(sum(items.map(i => i.net)));
    const totalVat = round2(sum(items.map(i => i.vat)));
    const cats = [...byCat.values()].sort((a, b) => b.net - a.net).map(g => ({ ...g, total: round2(g.net + g.vat), share: totalNet ? g.net / totalNet : 0 }));
    const top = [...items].sort((a, b) => b.net - a.net).slice(0, 5);

    return {
      summary: [
        { ar: 'الإجمالي قبل الضريبة', en: 'Total net', value: fmtNum(totalNet, 2), tone: 'primary' },
        { ar: 'إجمالي الضريبة', en: 'Total VAT', value: fmtNum(totalVat, 2) },
        { ar: 'الإجمالي مع الضريبة', en: 'Total gross', value: fmtNum(round2(totalNet + totalVat), 2) },
        { ar: 'عدد التصنيفات', en: 'Categories', value: String(cats.length) }
      ],
      notes: [{ type: 'info', ar: `أعلى تصنيف: ${typeof cats[0].label === 'string' ? cats[0].label : cats[0].label.ar} بنسبة ${fmtNum(cats[0].share * 100, 1)}% من إجمالي المصروفات.`, en: `Largest category: ${typeof cats[0].label === 'string' ? cats[0].label : cats[0].label.en} at ${fmtNum(cats[0].share * 100, 1)}% of total.` }],
      tables: [
        { title: LBL('المصروفات بالتصنيف', 'Expenses by category'), cols: [
          { ar: 'التصنيف', en: 'Category' }, { ar: 'العدد', en: 'Count', num: true }, { ar: 'قبل الضريبة', en: 'Net', num: true },
          { ar: 'الضريبة', en: 'VAT', num: true }, { ar: 'الإجمالي', en: 'Total', num: true }, { ar: 'النسبة', en: 'Share', num: true }
        ], rows: cats.map(g => [g.label, g.count, g.net, g.vat, g.total, fmtNum(g.share * 100, 1) + '%']),
          totalsRow: [LBL('الإجمالي', 'Total'), items.length, totalNet, totalVat, round2(totalNet + totalVat), '100%'] },
        { title: LBL('أعلى 5 بنود', 'Top 5 items'), cols: [
          { ar: 'التاريخ', en: 'Date' }, { ar: 'الوصف', en: 'Description' }, { ar: 'التصنيف', en: 'Category' }, { ar: 'المبلغ', en: 'Amount', num: true }
        ], rows: top.map(i => [i.date || '—', i.desc, i.cat, i.net]) }
      ],
      sheet: LBL('تقرير المصروفات', 'Expense report')
    };
  }
};

/* ---------------- 8. مطابقة ضريبة القيمة المضافة ---------------- */
const vatRecon = {
  id: 'vat', cat: 'settle', icon: 'shield',
  ar: 'مطابقة ضريبة القيمة المضافة', en: 'VAT reconciliation',
  descAr: 'يطابق ضريبة المخرجات والمدخلات بين النظام والدفاتر ويحسب الصافي المستحق.',
  descEn: 'Matches output and input VAT between the invoicing system and the books, then computes the net due.',
  fields: [
    { id: 'outSys', type: 'money', required: true, ar: 'ضريبة المخرجات من نظام الفوترة', en: 'Output VAT per invoicing system' },
    { id: 'outBooks', type: 'money', required: true, ar: 'ضريبة المخرجات في الدفاتر', en: 'Output VAT in the books' },
    { id: 'inSys', type: 'money', required: true, ar: 'ضريبة المدخلات من فواتير الموردين', en: 'Input VAT per supplier invoices' },
    { id: 'inBooks', type: 'money', required: true, ar: 'ضريبة المدخلات في الدفاتر', en: 'Input VAT in the books' },
    { id: 'prior', type: 'money', def: 0, ar: 'رصيد ضريبي سابق (دائن +)', en: 'Prior VAT balance (credit +)' },
    { id: 'adjust', type: 'money', def: 0, ar: 'تسويات أخرى', en: 'Other adjustments' }
  ],
  example: () => ({ fields: { outSys: 67800, outBooks: 67800, inSys: 41250, inBooks: 40400, prior: 0, adjust: 0 }, rows: [] }),
  run(input) {
    const missing = [];
    const req = [['outSys', 'ضريبة المخرجات من النظام', 'Output VAT per system'], ['outBooks', 'ضريبة المخرجات في الدفاتر', 'Output VAT in books'],
      ['inSys', 'ضريبة المدخلات من الفواتير', 'Input VAT per invoices'], ['inBooks', 'ضريبة المدخلات في الدفاتر', 'Input VAT in books']];
    for (const [k, ar, en] of req) if (N(input[k]) === null) missing.push(LBL(ar, en));
    if (missing.length) return { missing };

    const outSys = N(input.outSys), outBooks = N(input.outBooks);
    const inSys = N(input.inSys), inBooks = N(input.inBooks);
    const prior = N(input.prior) || 0, adjust = N(input.adjust) || 0;

    const outDiff = round2(outBooks - outSys);
    const inDiff = round2(inBooks - inSys);
    const netDue = round2(outBooks - inBooks + prior + adjust);

    return {
      summary: [
        { ar: 'صافي الضريبة المستحقة', en: 'Net VAT due', value: fmtNum(netDue, 2), tone: 'primary' },
        { ar: 'فرق ضريبة المخرجات', en: 'Output VAT difference', value: fmtNum(outDiff, 2), tone: Math.abs(outDiff) < 0.005 ? 'green' : 'red' },
        { ar: 'فرق ضريبة المدخلات', en: 'Input VAT difference', value: fmtNum(inDiff, 2), tone: Math.abs(inDiff) < 0.005 ? 'green' : 'red' }
      ],
      notes: [
        (Math.abs(outDiff) < 0.005 && Math.abs(inDiff) < 0.005)
          ? { type: 'ok', ar: 'ضريبة المخرجات والمدخلات متطابقة بين النظام والدفاتر. جاهز لتقديم الإقرار.', en: 'Output and input VAT agree between system and books. Ready to file.' }
          : { type: 'bad', ar: `يوجد فرق بين النظام والدفاتر (${fmtNum(outDiff, 2)} مخرجات، ${fmtNum(inDiff, 2)} مدخلات). لا تقدّم الإقرار قبل تسويته.`, en: `System and books disagree (${fmtNum(outDiff, 2)} output, ${fmtNum(inDiff, 2)} input). Settle it before filing.` },
        { type: 'info', ar: 'الفروق عادة سببها فاتورة لم تُرحّل، أو فاتورة بدون رقم ضريبي صحيح، أو إشعار دائن لم يُسجل.', en: 'Differences usually come from an unposted invoice, an invoice without a valid VAT number, or an unrecorded credit note.' }
      ],
      tables: [{
        title: LBL('الإقرار المبدئي', 'Draft return'),
        cols: [{ ar: 'البيان', en: 'Line' }, { ar: 'المبلغ', en: 'Amount', num: true }],
        rows: [
          [LBL('ضريبة المخرجات (الدفاتر)', 'Output VAT (books)'), outBooks],
          [LBL('(−) ضريبة المدخلات (الدفاتر)', '(−) Input VAT (books)'), -inBooks],
          [LBL('(+) رصيد سابق', '(+) Prior balance'), prior],
          [LBL('(+) تسويات', '(+) Adjustments'), adjust],
          [LBL('= صافي المستحق', '= Net due'), netDue]
        ],
        totalsRow: [LBL('صافي المستحق', 'Net due'), netDue]
      }],
      sheet: LBL('مطابقة الضريبة', 'VAT reconciliation')
    };
  }
};

export const AGENTS = [bankRec, variance, accrual, recon, journal, closingCalc, expenseReport, vatRecon];
export const AGENT_BY_ID = Object.fromEntries(AGENTS.map(a => [a.id, a]));

export function runAgent(id, input) {
  const agent = AGENT_BY_ID[id];
  if (!agent) return { missing: [LBL('وكيل غير معروف', 'Unknown agent')] };
  try {
    return agent.run(input || {});
  } catch (e) {
    return { error: String(e && e.message || e) };
  }
}
