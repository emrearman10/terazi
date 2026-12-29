import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from './logic.js';
import { FOODS } from './foods.js';
import { FOODS_EN } from './foods-en.js';
import { DISHES } from './dishes.js';
const byId = new Map(FOODS.map(f => [f.id, f])), dishes = DISHES.map(d => L.buildDish(d, byId));

const near = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} ≈ ${b}`);
const me = { sex: 'm', birthYear: 1996, height: 180 };

test('sayı okuma', () => {
  assert.equal(L.num('72,5'), 72.5); assert.equal(L.num('1.250,5'), 1250.5); assert.equal(L.num('72.5'), 72.5);
  assert.ok(Number.isNaN(L.num(''))); assert.ok(Number.isNaN(L.num('12a'))); assert.ok(Number.isNaN(L.num('-5')));
});
test('günler: ay, yıl ve yaz saati geçişi', () => {
  assert.equal(L.addDays('2026-12-31', 1), '2027-01-01'); assert.equal(L.daysBetween('2026-03-01', '2026-04-01'), 31);
});
test('porsiyon ve toplam', () => {
  const t = L.sum([L.scale({ k: 165, p: 31, c: 0, f: 3.6 }, 200), L.scale({ k: 130, p: 2.7, c: 28, f: .3 }, 150)]);
  near(t.k, 525); near(t.p, 66.05); near(t.c, 42); near(t.f, 7.65);
});
test('tarif: su kaybı 100 g değerini yükseltir', () => {
  const r = L.recipePer100([{ k: 100, p: 10, c: 5, f: 2, g: 500 }], 400);
  near(r.k, 125); near(r.p, 12.5);
});
test('Mifflin-St Jeor', () => { near(L.bmr(me, 80, '2026-06-01'), 1780); near(L.bmr({ ...me, sex: 'f' }, 80, '2026-06-01'), 1614); });
test('aktivite, temel yakımı ikinci kez saymaz', () => { near(L.activityKcal(8.3, 80, 60), 568); assert.equal(L.activityKcal(1, 80, 60), 0); });
test('o güne ait kilo', () => {
  const w = { '2026-06-01': 80, '2026-06-10': 79 };
  assert.equal(L.weightOn(w, '2026-05-01'), 80); assert.equal(L.weightOn(w, '2026-06-09'), 80); assert.equal(L.weightOn(w, '2026-07-01'), 79);
});
function history(realFactor, days = 28, logEvery = 1) {   // gerçek yakımı bilinen yapay geçmiş
  const S = { profile: me, log: [], acts: [], weights: {} }; let kg = 80;
  for (let i = days; i >= 1; i--) {
    const d = L.addDays('2026-06-30', -i); S.weights[d] = kg;
    if (i % logEvery === 0) S.log.push({ d, g: 100, k: 2000, p: 0, c: 0, f: 0 });
    S.acts.push({ d, kcal: 200 });
    kg += (2000 - 200 - L.bmr(me, kg, d) * realFactor) / L.KCAL_PER_KG;
  }
  return S;
}
test('düzeltme gerçek yakımı bulur', () => { const c = L.calibrate(history(1.35), '2026-06-30'); assert.ok(c.ok); near(c.factor, 1.35, 0.01); });
test('az veri veya eksik günle düzeltme yapılmaz', () => {
  assert.equal(L.calibrate(history(1.35, 10), '2026-06-30').why, 'weights');
  assert.equal(L.calibrate(history(1.35, 28, 2), '2026-06-30').why, 'days');
  assert.equal(L.calibrate(history(2.4), '2026-06-30').why, 'range');
});
test('günün açığı', () => {
  const S = { profile: me, weights: { '2026-06-01': 80 }, acts: [{ d: '2026-06-01', kcal: 300 }], log: [{ d: '2026-06-01', g: 200, k: 500, p: 0, c: 0, f: 0 }] };
  near(L.dayTotals(S, '2026-06-01').gap, 1780 * 1.2 + 300 - 1000);
});
test('barkod', () => { assert.ok(L.eanValid('4006381333931')); assert.ok(!L.eanValid('4006381333932')); assert.ok(L.eanValid('96385074')); });
test('Open Food Facts: kJ çevrimi ve eksik alan', () => {
  const f = L.parseOFF({ product: { product_name: 'X', brands: 'Y,Z', nutriments: { energy_100g: 418.4, proteins_100g: 0, fat_100g: 1 } } });
  assert.deepEqual(f, { n: 'X, Y', k: 100, p: 0, c: null, f: 1 }); assert.equal(L.parseOFF({ status: 0 }), null);
});
test('arama Türkçe harfe takılmaz', () => {
  assert.ok(L.searchFoods(FOODS, 'yogurt').length >= 4); assert.ok(L.searchFoods(FOODS, 'ISPANAK').length >= 2);
  assert.match(L.searchFoods(FOODS, 'gogus tavuk pismis')[0].n, /Tavuk göğüs.*pişmiş/);
});
test('gıda listesi: geçerli ve tekrarsız', () => {
  const all = [...FOODS, ...FOODS_EN, ...dishes];
  assert.equal(new Set(all.map(f => f.id)).size, all.length); assert.equal(new Set(FOODS.map(f => f.n)).size, FOODS.length);
  for (const f of all) assert.ok(f.n && f.k >= 0 && f.k <= 902 && f.p >= 0 && f.c >= 0 && f.f >= 0 && f.p + f.c + f.f <= 101.5, f.n);
});
test('ilk 195 gıdanın numaraları duruyor (eski kayıtlar için)', () => { for (const id of ['u01123', 'u01019', 'u05064', 'u14355', 'u19411']) assert.ok(byId.has(id)); });
const top = (q, n = 3) => L.searchFoods([...dishes, ...FOODS], q).slice(0, n).map(f => f.n).join(' | ');
test('iki dilde arama', () => {
  assert.match(top('chicken breast grilled'), /Tavuk göğüs, derisiz, ızgara/); assert.match(top('tavuk göğsü'), /Tavuk göğüs/);
  assert.match(top('patatesli yumurta', 1), /^Patatesli yumurta$/); assert.match(top('menemen', 1), /^Menemen/); assert.match(top('lentils'), /[Mm]ercimek/);
  assert.match(top('kıyma', 1), /kıyma, |kıyma %/); assert.match(top('elma', 1), /^Elma/); assert.match(top('yumurta', 1), /^Yumurta/); assert.match(top('egg boiled'), /Yumurta, haşlanmış/);
  assert.ok(L.searchFoods(FOODS_EN, 'beef chuck').length > 5);
});
test('ev yemeği malzemelerinden hesaplanır', () => {
  const m = dishes.find(d => d.n === 'Patatesli yumurta'); near(m.k * 4, 77 * 3 + 143 * 1.5 + 884 * .2, .5);
  assert.ok(dishes.every(d => d.items.length && d.u[0][1] <= d.cooked));
});
const TK = (sep, name = 'Örnek Çörek, Deneme') => ['ULUSAL GIDA KOMPOZİSYON VERİ TABANI', name, 'Türkomp Gıda Kodu :', '00.00.0000', ['Bileşen','Birim','Ort. Ortalama'].join(sep), ['Enerji','kcal','312','300','320'].join(sep), ['Enerji','kJ','1.305','1.255','1.339'].join(sep), ['Protein','g','8,25','8,00','8,50'].join(sep), ['Yağ, toplam','g','10,40','10,00','11,00'].join(sep), ['Karbonhidrat','g','45,10','44,00','46,00'].join(sep)].join('\n');
test('TürKomp metni: sekme, satır ve tablo biçimi', () => {
  for (const sep of ['\t', '\n', ' | ', '  ']) assert.deepEqual(L.parseTurkomp(TK(sep)), { n: 'Örnek Çörek, Deneme', k: 312, p: 8.25, c: 45.1, f: 10.4 });
  assert.equal(L.parseTurkomp('Enerji kcal 100'), null); assert.equal(L.parseTurkomp(''), null);
});
test('porsiyon önerisi sadece aynı gıdaya', () => {
  const all = [...FOODS, ...dishes];
  assert.deepEqual(L.suggestPortion('Simit, Deneme', all), [['adet', 100]]); assert.equal(L.suggestPortion('Örnek Çörek', all), null); assert.equal(L.suggestPortion('', all), null);
});
test('saat verisi aktivitelerin yerine geçer, hareket payı iki kez sayılmaz', () => {
  const d = '2026-06-01', S = { profile: me, weights: { [d]: 80 }, acts: [{ d, kcal: 300 }], log: [], watch: { [d]: 500 } }, t = L.dayTotals(S, d);
  near(t.act, 500); near(t.base, 1780 * 1.1);
  const H = history(1.35); H.watch = {}; for (const a of H.acts) H.watch[a.d] = a.kcal + 0.1 * L.bmr(me, H.weights[a.d], a.d);
  near(L.calibrate(H, '2026-06-30').factor, 1.35, .01);
});
test('günlük limit sabit: aktivite ve saat verisi eklenmez', () => {
  const d = '2026-06-01', S = { profile: { ...me, deficit: 400 }, weights: { [d]: 80 }, acts: [], log: [] };
  near(L.dayLimit(S, d).limit, 1780 * 1.2 - 400);
  S.acts.push({ d, kcal: 600 }); S.watch = { [d]: 700 }; near(L.dayLimit(S, d).limit, 1780 * 1.2 - 400);
  S.profile.limit = 1900; assert.equal(L.dayLimit(S, d).limit, 1900); near(L.dayLimit(S, d).deficit, 1780 * 1.2 - 1900);
});
test('panodaki kalori', () => {
  assert.equal(L.parseKcal('523,4 kcal'), 523.4); assert.equal(L.parseKcal('1.234'), 1234); assert.equal(L.parseKcal('523.456'), 523.456); assert.equal(L.parseKcal('1.234,5'), 1234.5); assert.ok(Number.isNaN(L.parseKcal('merhaba')));
});
test('ölçüler: geçerli, tekrarsız ve makul', () => {
  for (const f of [...FOODS, ...FOODS_EN, ...dishes]) if (f.u) { assert.equal(new Set(f.u.map(u => u[0])).size, f.u.length, f.n); for (const [n, g] of f.u) assert.ok(n && !/^1 /.test(n) && g > 0 && g <= 1500, `${f.n} ${n} ${g}`); }
  const g = (q, un) => [...dishes, ...FOODS].find(f => f.n === q).u.find(u => u[0] === un)[1];
  assert.equal(g('Yumurta, haşlanmış', 'adet'), 50); assert.equal(g('Mercimek çorbası', 'kase'), 250); near(g('Zeytinyağı', 'yemek kaşığı'), 13.5); near(g('Süt, tam yağlı', 'su bardağı'), 200, 6);
});
