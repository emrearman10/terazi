import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from './logic.js';
import { FOODS } from './foods.js';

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
test('gıda listesi: kalori ile makrolar tutarlı', () => {
  const haric = ['u14003', 'u14096', 'u19165'];   // alkolün enerjisi makroda yok; kakaoda USDA özel katsayı kullanıyor
  const bad = FOODS.filter(f => !haric.includes(f.id) && Math.abs(4*f.p + 4*f.c + 9*f.f - f.k) > Math.max(30, .25 * f.k)).map(f => f.n);
  assert.deepEqual(bad, []);
});
