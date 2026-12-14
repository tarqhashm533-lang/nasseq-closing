/* ==========================================================================
   تخزين محلي (IndexedDB مع بديل localStorage) + أدوات تاريخ وأرقام
   ========================================================================== */

const DB_NAME = 'nasseq_close';
const DB_VER = 1;
const STORE = 'kv';

let dbPromise = null;
let useFallback = false;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('no-idb')); return; }
    let req;
    try { req = indexedDB.open(DB_NAME, DB_VER); } catch (e) { reject(e); return; }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('idb-error'));
    req.onblocked = () => reject(new Error('idb-blocked'));
  }).catch(err => { useFallback = true; return null; });
  return dbPromise;
}

function lsKey(k) { return 'nasseq_close:' + k; }

export const DB = {
  async get(key, fallback = null) {
    const db = await openDB();
    if (!db) {
      try { const raw = localStorage.getItem(lsKey(key)); return raw ? JSON.parse(raw) : fallback; }
      catch (e) { return fallback; }
    }
    return new Promise(resolve => {
      let tx;
      try { tx = db.transaction(STORE, 'readonly'); } catch (e) { resolve(fallback); return; }
      const r = tx.objectStore(STORE).get(key);
      r.onsuccess = () => resolve(r.result === undefined ? fallback : r.result);
      r.onerror = () => resolve(fallback);
    });
  },
  async set(key, value) {
    const db = await openDB();
    if (!db) {
      try { localStorage.setItem(lsKey(key), JSON.stringify(value)); return true; } catch (e) { return false; }
    }
    return new Promise(resolve => {
      let tx;
      try { tx = db.transaction(STORE, 'readwrite'); } catch (e) { resolve(false); return; }
      tx.objectStore(STORE).put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    });
  },
  async del(key) {
    const db = await openDB();
    if (!db) { try { localStorage.removeItem(lsKey(key)); } catch (e) {} return true; }
    return new Promise(resolve => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    });
  },
  async all() {
    const db = await openDB();
    if (!db) {
      const out = {};
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith('nasseq_close:')) out[k.slice('nasseq_close:'.length)] = JSON.parse(localStorage.getItem(k));
        }
      } catch (e) {}
      return out;
    }
    return new Promise(resolve => {
      const out = {};
      const tx = db.transaction(STORE, 'readonly');
      const os = tx.objectStore(STORE);
      const cur = os.openCursor();
      cur.onsuccess = () => {
        const c = cur.result;
        if (c) { out[c.key] = c.value; c.continue(); } else resolve(out);
      };
      cur.onerror = () => resolve(out);
    });
  }
};

/* ---------------- dates ---------------- */

export function pad2(n) { return String(n).padStart(2, '0'); }

export function todayKey(d = new Date()) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function monthKeyOf(d = new Date()) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

export function parseMonthKey(key) {
  const [y, m] = key.split('-').map(Number);
  return { y, m };
}

export function shiftMonth(key, delta) {
  const { y, m } = parseMonthKey(key);
  const d = new Date(y, m - 1 + delta, 1);
  return monthKeyOf(d);
}

export function daysInMonth(y, m) { return new Date(y, m, 0).getDate(); }

/** Due date for an item: last day of the closing month + offset days. */
export function dueDate(key, offset) {
  const { y, m } = parseMonthKey(key);
  const last = daysInMonth(y, m);
  const d = new Date(y, m - 1, last + offset);
  return todayKey(d);
}

export function dateFromKey(k) {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDaysKey(k, n) {
  const d = dateFromKey(k);
  d.setDate(d.getDate() + n);
  return todayKey(d);
}

export function daysBetween(aKey, bKey) {
  const a = dateFromKey(aKey), b = dateFromKey(bKey);
  return Math.round((b - a) / 86400000);
}

export function fmtDate(lang, key) {
  if (!key) return '—';
  const [y, m, d] = key.split('-');
  return lang === 'ar' ? `${d}/${m}/${y}` : `${y}-${m}-${d}`;
}

/* ---------------- numbers ---------------- */

export function fmtNum(n, digits = 0) {
  if (n === null || n === undefined || n === '' || Number.isNaN(Number(n))) return '—';
  return new Intl.NumberFormat('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(Number(n));
}

export function fmtMoney(n, digits = 2) { return fmtNum(n, digits); }

export function fmtPct(n, digits = 0) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '—';
  return fmtNum(Number(n) * 100, digits) + '%';
}

export function toNum(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v).replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x0660))
    .replace(/[,\s\u00A0]/g, '').replace(/[−–]/g, '-');
  if (s === '' || s === '-') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function round2(n) { return Math.round((n + Number.EPSILON) * 100) / 100; }

/* ---------------- misc ---------------- */

export function uid(prefix = 'id') {
  return prefix + '-' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
}

export function esc(s) {
  return String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1500);
}

export function safeUrl(u) {
  const s = String(u || '').trim();
  if (!s) return '';
  if (/^(https?:|mailto:|tel:)/i.test(s)) return s;
  return '';
}
