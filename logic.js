// Saf hesaplamalar: ekran ve depolama bilmez, testleri logic.test.js içinde.

export const KCAL_PER_KG = 7700;   // 1 kg vücut ağırlığı değişiminin yaklaşık enerji karşılığı
export const REST_FACTOR = 1.2;    // hareketsiz bir günün, bazal metabolizmaya oranı

const pad = n => String(n).padStart(2, '0');
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const noon = key => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const toDate = noon;
export const addDays = (key, n) => { const d = noon(key); d.setDate(d.getDate() + n); return dayKey(d); };
export const daysBetween = (a, b) => Math.round((noon(b) - noon(a)) / 864e5);

// "72,5" -> 72.5, "1.250,5" -> 1250.5, geçersizse NaN
export function num(v) {
  let s = String(v ?? '').trim();
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  return /^\d*\.?\d+$|^\d+\.$/.test(s) ? Number(s) : NaN;
}

export const fold = s => s.toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i');

export function searchFoods(foods, q) {
  const words = fold(q).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return foods
    .map(f => ({ f, n: fold(f.n) }))
    .filter(({ n }) => words.every(w => n.includes(w)))
    .sort((a, b) => (b.n.startsWith(words[0]) - a.n.startsWith(words[0])) || a.n.length - b.n.length)
    .map(({ f }) => f);
}

const MACROS = ['k', 'p', 'c', 'f'];
export const scale = (per100, g) => Object.fromEntries(MACROS.map(m => [m, per100[m] * g / 100]));
export const sum = list => list.reduce((t, x) => { for (const m of MACROS) t[m] += x[m]; return t; }, { k: 0, p: 0, c: 0, f: 0 });

// Malzemelerden pişmiş yemeğin 100 g değerleri
export function recipePer100(items, cookedGrams) {
  const t = sum(items.map(i => scale(i, i.g)));
  return Object.fromEntries(MACROS.map(m => [m, t[m] / cookedGrams * 100]));
}

// Etiketteki kalori ile makroların toplamı belirgin çelişiyor mu? (yazım hatası yakalamak için)
export function labelMismatch({ k, p, c, f }) {
  const calc = 4 * p + 4 * c + 9 * f;
  return Math.abs(calc - k) > Math.max(30, 0.2 * k) ? Math.round(calc) : null;
}

// Verilen günde geçerli kilo: o güne kadarki son tartı, yoksa ilk tartı
export function weightOn(weights, date) {
  const keys = Object.keys(weights).sort();
  if (!keys.length) return null;
  return weights[keys.filter(k => k <= date).pop() ?? keys[0]];
}

export const ageOn = (birthYear, date) => Number(date.slice(0, 4)) - birthYear;

// Mifflin-St Jeor
export const bmr = (p, kg, date) => 10 * kg + 6.25 * p.height - 5 * ageOn(p.birthYear, date) + (p.sex === 'm' ? 5 : -161);

// Aktivitenin, zaten sayılan günlük temel yakımın ÜSTÜNE eklediği kalori
export const activityKcal = (met, kg, min) => Math.max(0, (met - REST_FACTOR) * kg * min / 60);

function slope(points) {
  const n = points.length, mx = points.reduce((s, p) => s + p[0], 0) / n, my = points.reduce((s, p) => s + p[1], 0) / n;
  return points.reduce((s, [x, y]) => s + (x - mx) * (y - my), 0) / points.reduce((s, [x]) => s + (x - mx) ** 2, 0);
}

export const intakeOn = (S, date) => sum(S.log.filter(e => e.d === date).map(e => scale(e, e.g)));
export const burnedOn = (S, date) => S.acts.filter(a => a.d === date).reduce((s, a) => s + a.kcal, 0);

// Gerçek kilo değişiminden temel yakımı düzeltir. Bugün hariç son 28 güne bakar.
export function calibrate(S, today) {
  const from = addDays(today, -28), to = addDays(today, -1);
  const ws = Object.entries(S.weights).filter(([d]) => d >= from && d <= to).sort();
  const span = ws.length ? daysBetween(ws[0][0], ws.at(-1)[0]) : 0;
  const need = { weighIns: ws.length, span, days: 0 };
  if (ws.length < 6 || span < 14) return { ok: false, why: 'weights', need };
  const days = [];
  for (let d = ws[0][0]; d < ws.at(-1)[0]; d = addDays(d, 1)) {
    const k = intakeOn(S, d).k, rest = bmr(S.profile, weightOn(S.weights, d), d);
    if (k >= rest * 0.5) days.push({ k, act: burnedOn(S, d), rest });   // yarım bırakılmış günler sayılmaz
  }
  need.days = days.length;
  if (days.length < span * 0.8) return { ok: false, why: 'days', need };
  const avg = f => days.reduce((s, d) => s + f(d), 0) / days.length;
  const perDay = slope(ws.map(([d, kg]) => [daysBetween(ws[0][0], d), kg]));
  const total = avg(d => d.k) - perDay * KCAL_PER_KG;
  const factor = (total - avg(d => d.act)) / avg(d => d.rest);
  if (factor < 0.9 || factor > 1.8) return { ok: false, why: 'range', need, factor };
  return { ok: true, factor, total, perWeek: perDay * 7, need };
}

export function dayTotals(S, date, factor = REST_FACTOR) {
  const eaten = intakeOn(S, date), act = burnedOn(S, date);
  const base = bmr(S.profile, weightOn(S.weights, date), date) * factor;
  return { ...eaten, act, base, burn: base + act, gap: base + act - eaten.k };
}

export function eanValid(code) {
  if (!/^(\d{8}|\d{12,13})$/.test(code)) return false;
  const d = [...code].map(Number), check = d.pop();
  return (10 - d.reverse().reduce((s, x, i) => s + x * (i % 2 ? 1 : 3), 0) % 10) % 10 === check;
}

// Open Food Facts yanıtını 100 g değerlerine çevirir; eksik alan null kalır
export function parseOFF(json) {
  const p = json?.product, n = p?.nutriments;
  if (!p) return null;
  const v = x => (x === undefined || x === null || x === '' || !isFinite(x) ? null : Math.round(x * 100) / 100);
  const kj = v(n?.energy_100g);
  return {
    n: [p.product_name_tr || p.product_name, (p.brands || '').split(',')[0]].filter(Boolean).join(', '),
    k: v(n?.['energy-kcal_100g']) ?? (kj === null ? null : Math.round(kj / 4.184)),
    p: v(n?.proteins_100g), c: v(n?.carbohydrates_100g), f: v(n?.fat_100g),
  };
}
