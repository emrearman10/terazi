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

// Türkçe (n) ve İngilizce (e) adda arar. Türkçe adda kelime başından tutanlar öne gelir.
const index = new WeakMap();
const words = s => fold(s).split(/[^a-z0-9%]+/).filter(Boolean);
function keyOf(f) {
  if (!index.has(f)) index.set(f, { n: ' ' + words(f.n).join(' '), e: ' ' + words(f.e || '').join(' ') });
  return index.get(f);
}
export function searchFoods(foods, q) {
  const find = ws => foods.flatMap((f, i) => {
    const k = keyOf(f);
    if (!ws.every(w => k.n.includes(w) || k.e.includes(w))) return [];
    const exact = ws.every(w => `${k.n} `.includes(` ${w} `)), tr = ws.every(w => k.n.includes(' ' + w)), en = ws.every(w => k.e.includes(' ' + w));
    const score = (exact ? 0 : tr ? 8 : en ? 20 : 40) + (k.n.startsWith(' ' + ws[0]) ? 0 : 4) + (f.dish || f.s ? 0 : 2);
    return [{ f, i, score, len: k.n.length }];
  }).sort((a, b) => a.score - b.score || a.len - b.len || a.i - b.i).map(x => x.f);
  const ws = words(q);
  if (!ws.length) return [];
  const hit = find(ws);
  // "tavuk göğsü", "mercimek çorbası" gibi ekli yazımlar için kelime sonlarını kısaltıp bir daha dene
  return hit.length ? hit : find(ws.map(w => w.slice(0, Math.max(3, w.length - 2))));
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

// Hazır ev yemeğinin malzemelerini gıda listesinden bulup 100 g değerlerini hesaplar
export function buildDish(d, byId) {
  const items = d.items.map(([id, g]) => { const { n, k, p, c, f } = byId.get(id); return { n, k, p, c, f, g }; });
  return { ...d, ...recipePer100(items, d.cooked), items, dish: true };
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
// Saatin günlük aktif kalorisi girildiyse o gün için tek kaynak odur: antrenmanlar zaten içindedir.
export const watchOn = (S, date) => S.watch?.[date];
export const burnedOn = (S, date) => watchOn(S, date) ?? S.acts.filter(a => a.d === date).reduce((s, a) => s + a.kcal, 0);
// Saat gün içindeki ufak hareketleri de ölçer; temel yakımdaki hareket payı o gün düşülür, iki kez sayılmaz.
export const MOVE_SHARE = 0.1;
const restFactor = (S, date, factor) => factor - (watchOn(S, date) === undefined ? 0 : MOVE_SHARE);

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
    if (k >= rest * 0.5) days.push({ k, act: burnedOn(S, d) - (watchOn(S, d) === undefined ? 0 : MOVE_SHARE * rest), rest });   // yarım bırakılmış günler sayılmaz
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
  const base = bmr(S.profile, weightOn(S.weights, date), date) * restFactor(S, date, factor);
  return { ...eaten, act, base, burn: base + act, gap: base + act - eaten.k };
}

// Günlük limit sabittir: spor ya da saat verisi değiştirmez. Elle limit yazıldıysa o geçerlidir.
export function dayLimit(S, date, factor = REST_FACTOR) {
  const rest = bmr(S.profile, weightOn(S.weights, date), date) * factor;
  const limit = S.profile.limit ?? Math.max(0, rest - S.profile.deficit);
  return { limit, rest, deficit: rest - limit };
}

// Panodan gelen "523,4 kcal", "1.234" gibi yazılardan sayıyı alır
export function parseKcal(text) {
  const s = String(text).match(/\d[\d.,]*/)?.[0].replace(/[.,]$/, '');
  if (!s) return NaN;
  return /^\d\.\d{3}$/.test(s) ? Number(s.replace('.', '')) : num(s);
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

// TürKomp gıda sayfasından kopyalanan metni okur (100 g, ortalama sütunu). Karbonhidrat orada da lifsizdir.
export function parseTurkomp(text) {
  const val = re => { const m = text.match(re); return m ? num(m[1]) : NaN; };
  const gap = '[\\s|*]+', n = '([\\d.]*\\d(?:,\\d+)?)';
  const x = {
    k: val(new RegExp(`Enerji${gap}kcal${gap}${n}`, 'i')), p: val(new RegExp(`Protein${gap}g${gap}${n}`, 'i')),
    c: val(new RegExp(`Karbonhidrat${gap}g${gap}${n}`, 'i')), f: val(new RegExp(`Yağ, toplam${gap}g${gap}${n}`, 'i')),
  };
  if (Object.values(x).some(Number.isNaN)) return null;
  const lines = text.split(/\n+/).map(s => s.trim()).filter(Boolean), at = lines.findIndex(s => /^Türkomp Gıda Kodu/i.test(s));
  const name = text.match(/Veri Bankası - (.+?) - Türkomp/)?.[1] ?? (at > 0 ? lines[at - 1] : '');
  return { n: /VERİ TABANI/i.test(name) ? '' : name, ...x };
}

// Aynı adla başlayan hazır kaydın porsiyonunu önerir ("Simit, İzmir" -> simit, 1 adet = 100 g)
export function suggestPortion(name, foods) {
  const head = words(name.split(',')[0]).join(' ');
  return head ? foods.find(f => f.u && words(f.n.split(',')[0]).join(' ') === head)?.u ?? null : null;
}
