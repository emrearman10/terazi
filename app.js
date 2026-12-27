import * as L from './logic.js';
import { FOODS } from './foods.js';
import { EMPTY, load, save, validBackup } from './store.js';

/* ---------- küçük yardımcılar ---------- */
const $ = (s, r = document) => r.querySelector(s);
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = v => v instanceof Raw ? v.s : Array.isArray(v) ? v.map(esc).join('') : v === null || v === undefined || v === false ? '' : String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const h = (s, ...v) => new Raw(s.reduce((o, x, i) => o + x + (i < v.length ? esc(v[i]) : ''), ''));
const fmt = (n, d = 0) => (Math.round(n * 10 ** d) / 10 ** d || 0).toLocaleString('tr-TR', { maximumFractionDigits: d });
const inp = n => n === null || n === undefined || Number.isNaN(n) ? '' : String(Math.round(n * 100) / 100).replace('.', ',');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const dateText = (k, o = { weekday: 'long', day: 'numeric', month: 'long' }) => L.toDate(k).toLocaleDateString('tr-TR', o);
const WD = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
const weekday = k => (L.toDate(k).getDay() + 6) % 7;

const MEALS = [['k', 'Kahvaltı'], ['o', 'Öğle'], ['a', 'Akşam'], ['r', 'Ara öğün']];
// MET değerleri: Compendium of Physical Activities (2011), yaklaşık
const ACTS = [['Yürüyüş, sakin (4 km/s)', 3], ['Yürüyüş, normal (5 km/s)', 3.5], ['Yürüyüş, tempolu (5,5 km/s)', 4.3], ['Koşu, 8 km/s', 8.3], ['Koşu, 9,5 km/s', 9.8], ['Koşu, 11 km/s', 11], ['Bisiklet, orta tempo', 6.8], ['Bisiklet, hızlı', 8], ['Eliptik', 5], ['Yüzme, orta tempo', 5.8], ['Ağırlık, normal tempo', 3.5], ['Ağırlık, yoğun', 6], ['Devre antrenmanı / HIIT', 8], ['Futbol', 7], ['Basketbol', 6.5], ['Tenis', 7.3], ['İp atlama', 11.8], ['Pilates', 3], ['Yoga', 2.5], ['Ev temizliği', 3.3]];

const VERSION = 4;
let S, ui = { tab: 'today', d: L.dayKey(), range: 30, ex: null, tilt: 0 };
const today = () => L.dayKey();
const kgNow = (d = today()) => L.weightOn(S.weights, d);
let calCache = null;
const cal = () => calCache ??= L.calibrate(S, today());
const factor = () => S.profile.useCal !== false && cal().ok ? cal().factor : L.REST_FACTOR;

let saving = Promise.resolve();
function commit() {
  calCache = null;
  const copy = structuredClone(S);
  saving = saving.then(() => save(copy)).catch(e => { console.error(e); toast('Kaydedilemedi. Ayarlardan yedek al.'); });
  render();
}
let toastT;
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 2600); }

/* ---------- ana ekranlar ---------- */
function render() {
  if (!S.profile) { $('#nav').hidden = true; $('#nav').style.display = 'none'; $('#app').innerHTML = welcome(); return; }
  $('#nav').style.display = '';
  $('#nav').innerHTML = h`${[['today', 'Bugün'], ['train', 'Antrenman'], ['progress', 'İlerleme'], ['settings', 'Ayarlar']].map(([k, n]) => h`<button data-a="tab" data-x="${k}" ${ui.tab === k ? new Raw('aria-current="page"') : ''}>${n}</button>`)}`;
  $('#app').innerHTML = { today: todayView, train: trainView, progress: progressView, settings: settingsView }[ui.tab]();
  if (ui.tab === 'today') tiltScale();
}

const profileFields = p => h`
  <label class="f">Cinsiyet<select name="sex"><option value="m" ${p.sex === 'm' && 'selected'}>Erkek</option><option value="f" ${p.sex === 'f' && 'selected'}>Kadın</option></select></label>
  <div class="grid">
    <label class="f">Doğum yılı<input name="birthYear" inputmode="numeric" value="${p.birthYear}" required></label>
    <label class="f">Boy (cm)<input name="height" inputmode="decimal" value="${inp(p.height)}" required></label>
  </div>`;
const welcome = () => h`<form data-s="welcome" class="stack">
  <h1>Terazi</h1>
  <p>Yediğini ve yaktığını tartar, gün sonundaki kalori açığını gösterir. Başlamak için dört bilgi yeter.</p>
  ${profileFields({ sex: 'm' })}
  <label class="f">Kilo (kg)<input name="kg" inputmode="decimal" required></label>
  <button class="btn wide">Başla</button>
  <button type="button" class="link" data-a="import">Yedekten geri yükle</button>
  <p class="soft">Bilgilerin sadece bu telefonda kalır. Sürüm ${VERSION}</p></form>`;

let shown = { k: 0, tilt: 0 };
function scaleSvg(t) {
  const pan = (x, cls, n, l, fill) => h`<g class="pan ${cls}"><path class="cord" d="M${x} 30L${x - 71} 128M${x} 30L${x + 71} 128"/><path d="M${x - 72} 128h144a72 34 0 0 1-144 0z" fill="var(${fill})"/><text class="n" x="${x}" y="102">${n}</text><text class="l" x="${x}" y="120">${l}</text></g>`;
  return h`<svg class="scale" viewBox="0 0 360 200" role="img" aria-label="Yediğin ${fmt(t.k)}, yaktığın ${fmt(t.burn)} kilokalori">
    <path class="metal" d="M180 30V190M140 190h80"/>
    ${pan(80, 'l', fmt(t.k), 'yediğin', '--food')}${pan(280, 'r', fmt(t.burn), 'yaktığın', '--burn')}
    <path class="metal beam" d="M80 30H280"/><circle cx="180" cy="30" r="8" fill="var(--ink)"/></svg>`;
}
function tiltScale() {
  const set = a => {
    const dy = 100 * Math.sin(a * Math.PI / 180);
    if (!$('.scale')) return;
    $('.scale .beam').style.transform = `rotate(${a}deg)`;
    $('.scale .pan.l').style.transform = `translateY(${-dy}px)`; $('.scale .pan.r').style.transform = `translateY(${dy}px)`;
  };
  set(shown.tilt); $('.scale').getBoundingClientRect(); set(ui.tilt); shown.tilt = ui.tilt;
}

function todayView() {
  const d = ui.d, t = L.dayTotals(S, d, factor()), now = today(), p = S.profile, isToday = d === now;
  ui.tilt = Math.max(-1, Math.min(1, t.gap / (t.burn * 0.6))) * 9;
  const room = t.gap - p.deficit;
  const goalP = p.protein ?? 1.6 * kgNow(d);
  // Kalori hedefinin %30'u yağ, proteinden kalanı karbonhidrat
  const goalK = Math.max(0, t.burn - p.deficit), goalF = goalK * 0.3 / 9, goalC = Math.max(0, (goalK - goalP * 4 - goalF * 9) / 4);
  const macro = (n, v, goal) => h`<div class="m"><div><b>${n}</b><span>${fmt(v)}${goal ? ` / ${fmt(goal)}` : ''} g</span></div>${goal && h`<div class="bar"><i style="width:${Math.min(100, v / goal * 100)}%"></i></div>`}</div>`;
  const acts = S.acts.filter(a => a.d === d), log = S.log.filter(e => e.d === d);
  const plan = S.program.filter(x => x.wd.includes(weekday(d)) && !S.sessions.some(s => s.d === d && s.pid === x.id));
  return h`<div class="top"><button data-a="day" data-x="-1" aria-label="Önceki gün">‹</button>
    <div class="day"><h1>${isToday ? 'Bugün' : d === L.addDays(now, -1) ? 'Dün' : dateText(d, { day: 'numeric', month: 'long' })}</h1><span class="soft">${dateText(d)}</span></div>
    <button data-a="day" data-x="1" aria-label="Sonraki gün" ${isToday && 'disabled'}>›</button></div>
  ${scaleSvg(t)}
  <div class="verdict">${log.length || !isToday
    ? h`<strong class="${t.gap >= 0 ? 'gap' : 'over'}">${fmt(Math.abs(t.gap))} kcal ${t.gap >= 0 ? 'açık' : 'fazla'}</strong><span class="soft">${!log.length ? 'Bu gün için yemek kaydı yok.' : !isToday ? 'Günün sonucu' : room >= 0 ? `Günü böyle bitirirsen. ${fmt(p.deficit)} açık hedefin için ${fmt(room)} kcal daha yiyebilirsin.` : `Günü böyle bitirirsen. ${fmt(p.deficit)} açık hedefini ${fmt(-room)} kcal geçtin.`}</span>`
    : h`<strong>Terazi boş</strong><span class="soft">İlk öğününü ekleyince açığını burada görürsün.</span>`}</div>
  ${needBackup() && h`<div class="note warn">Son yedeğin üzerinden iki haftadan fazla geçti. <button class="link" data-a="export">Yedek al</button></div>`}
  <div class="label"><h2>Besin değerleri</h2>${macro('Protein', t.p, goalP)}${macro('Karbonhidrat', t.c, goalC)}${macro('Yağ', t.f, goalF)}</div>
  ${MEALS.map(([m, name]) => {
    const es = log.filter(e => e.m === m), s = L.sum(es.map(e => L.scale(e, e.g))), y = S.log.some(e => e.d === L.addDays(d, -1) && e.m === m);
    return h`<section><div class="head"><h2>${name}</h2><div class="row">${es.length ? h`<span class="sum">${fmt(s.k)} kcal</span>` : ''}<button class="plus" data-a="addFood" data-x="${m}" aria-label="${name}: yemek ekle">+</button></div></div>
    ${es.map(e => { const x = L.scale(e, e.g); return h`<button class="item" data-a="editEntry" data-x="${e.id}"><span class="grow">${e.n}<small>${fmt(e.g, 1)} g, ${fmt(x.p)} g protein</small></span><span class="v">${fmt(x.k)}</span></button>`; })}
    ${!es.length && y ? h`<button class="link" data-a="copyMeal" data-x="${m}">Önceki günün aynısını ekle</button>` : ''}</section>`; })}
  <section><div class="head"><h2>Aktivite</h2><div class="row">${acts.length ? h`<span class="sum">${fmt(t.act)} kcal</span>` : ''}<button class="plus burn" data-a="addAct" aria-label="Aktivite ekle">+</button></div></div>
    ${plan.map(x => h`<button class="item" data-a="startWorkout" data-x="${x.id}"><span class="grow">${x.name}<small>Programında bu gün var</small></span><span class="v gap">Başla</span></button>`)}
    ${acts.map(a => h`<button class="item" data-a="editAct" data-x="${a.id}"><span class="grow">${a.n}<small>${a.min ? `${fmt(a.min)} dk` : 'Elle girildi'}</small></span><span class="v">${fmt(a.kcal)}</span></button>`)}
    <p class="soft">Hareketsiz halde günlük yakım: ${fmt(t.base)} kcal${factor() !== L.REST_FACTOR ? ' (kilo değişimine göre düzeltildi)' : ' (formülle tahmin)'}</p></section>`;
}
const needBackup = () => S.log.length > 30 && (!S.lastBackup || L.daysBetween(S.lastBackup, today()) > 14);

function trainView() {
  return h`<h1>Antrenman</h1>
  ${S.draft && h`<div class="note"><b>${S.draft.name}</b> yarım kaldı. <button class="link" data-a="resume">Devam et</button></div>`}
  <section><div class="head"><h2>Programım</h2><button class="plus burn" data-a="editPlan" data-x="" aria-label="Antrenman günü ekle">+</button></div>
  ${S.program.length ? S.program.map(x => h`<div class="item"><button class="grow" style="text-align:left;min-height:44px" data-a="editPlan" data-x="${x.id}">${x.name}<small>${x.wd.map(i => WD[i]).join(', ') || 'Gün seçilmedi'}, ${x.exs.length} hareket</small></button><button class="btn burn" data-a="startWorkout" data-x="${x.id}">Başla</button></div>`) : h`<p class="soft">Bir antrenman günü ekle, örneğin “Göğüs ve arka kol”. Günlerini seçersen Bugün ekranında da çıkar.</p>`}</section>
  <section><div class="head"><h2>Geçmiş</h2></div>
  ${S.sessions.length ? S.sessions.slice().sort((a, b) => b.d.localeCompare(a.d)).slice(0, 30).map(s => h`<button class="item" data-a="viewSession" data-x="${s.id}"><span class="grow">${s.name}<small>${dateText(s.d)}</small></span><span class="v">${fmt(s.min)} dk</span></button>`) : h`<p class="soft">Bitirdiğin antrenmanlar burada birikir.</p>`}</section>`;
}

/* ---------- ilerleme ---------- */
function lineChart(pts, unit) {   // pts: [gün, değer]
  if (pts.length < 2) return h`<p class="soft">Grafik için en az iki kayıt gerekiyor.</p>`;
  const W = 340, H = 150, ys = pts.map(p => p[1]), pad = Math.max(.5, (Math.max(...ys) - Math.min(...ys)) * .15), lo = Math.min(...ys) - pad, hi = Math.max(...ys) + pad;
  const span = Math.max(1, L.daysBetween(pts[0][0], pts.at(-1)[0]));
  const xy = pts.map(([d, v]) => [38 + L.daysBetween(pts[0][0], d) / span * (W - 50), 10 + (hi - v) / (hi - lo) * (H - 35)]);
  const o = { day: 'numeric', month: 'short' };
  return h`<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${fmt(ys[0], 1)} ${unit} değerinden ${fmt(ys.at(-1), 1)} ${unit} değerine">
    <text x="0" y="16">${fmt(hi, 1)}</text><text x="0" y="${H - 25}">${fmt(lo, 1)}</text>
    <path d="M38 ${H - 24}H${W}" stroke="var(--line)"/><polyline points="${xy.map(p => p.map(n => n.toFixed(1)).join()).join(' ')}" fill="none" stroke="var(--ink)" stroke-width="2.5" stroke-linejoin="round"/>
    ${xy.map(([x, y]) => h`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3" fill="var(--ink)"/>`)}
    <text x="38" y="${H - 6}">${dateText(pts[0][0], o)}</text><text x="${W}" y="${H - 6}" text-anchor="end">${dateText(pts.at(-1)[0], o)}</text></svg>`;
}
function gapChart(days) {
  const W = 340, H = 150, max = Math.max(300, ...days.map(d => Math.abs(d.gap ?? 0))), w = W / days.length, mid = H / 2;
  return h`<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Son ${days.length} günün kalori açıkları"><path d="M0 ${mid}H${W}" stroke="var(--soft)"/>
    ${days.map((d, i) => d.gap === null ? '' : h`<rect x="${(i * w + w * .15).toFixed(1)}" width="${(w * .7).toFixed(1)}" y="${(d.gap >= 0 ? mid - d.gap / max * (mid - 14) : mid).toFixed(1)}" height="${(Math.abs(d.gap) / max * (mid - 14)).toFixed(1)}" fill="var(${d.gap >= 0 ? '--burn' : '--food'})"/>`)}
    <text x="0" y="11">açık</text><text x="0" y="${H - 3}">fazla</text></svg>`;
}
const calText = c => c.ok ? `Kilonun gidişatına göre toplam yakımın günde yaklaşık ${fmt(c.total)} kcal. Formül yerine bu kullanılıyor.`
  : c.why === 'weights' ? `Düzeltme için son 28 günde en az 6 tartı ve aralarında 14 gün gerekiyor. Şu an ${c.need.weighIns} tartı, ${c.need.span} gün var.`
  : c.why === 'days' ? `Düzeltme için günlerin en az %80’inde tam yemek kaydı gerekiyor. Şu an ${c.need.span} günün ${c.need.days} tanesi dolu.`
  : 'Kayıtlardan çıkan yakım gerçekçi değil. Eksik yazılmış öğün ya da hatalı tartı olabilir, o yüzden formül kullanılıyor.';
function progressView() {
  const now = today(), from = L.addDays(now, -ui.range);
  const ws = Object.entries(S.weights).filter(([d]) => d >= from).sort();
  const days = Array.from({ length: 14 }, (_, i) => { const d = L.addDays(now, i - 14), t = L.dayTotals(S, d, factor()); return { d, gap: t.k > 0 ? t.gap : null, p: t.p, k: t.k }; });
  const wk = days.slice(7).filter(d => d.gap !== null), avg = f => wk.reduce((s, d) => s + d[f], 0) / wk.length;
  const names = [...new Set(S.sessions.flatMap(s => s.exs.map(e => e.name)))].sort((a, b) => a.localeCompare(b, 'tr')), ex = names.includes(ui.ex) ? ui.ex : names[0];
  const exPts = S.sessions.filter(s => s.d >= from).sort((a, b) => a.d.localeCompare(b.d)).flatMap(s => { const m = Math.max(0, ...s.exs.filter(e => e.name === ex).flatMap(e => e.sets.map(x => x.kg))); return m ? [[s.d, m]] : []; });
  return h`<h1>İlerleme</h1><div class="chips" style="margin:.75rem 0 1.25rem">${[30, 90, 365].map(r => h`<button class="chip" data-a="range" data-x="${r}" aria-pressed="${ui.range === r}">${r === 365 ? '1 yıl' : `${r} gün`}</button>`)}</div>
  <section><div class="head"><h2>Kilo</h2><button class="plus burn" data-a="addWeight" aria-label="Tartı ekle">+</button></div>${lineChart(ws, 'kg')}<p class="soft">Günlük oynamalar çoğunlukla sudur, çizginin yönüne bak.</p></section>
  <section><div class="head"><h2>Günlük açık</h2><span class="soft">son 14 gün</span></div>${gapChart(days)}
    ${wk.length ? h`<div class="quad" style="grid-template-columns:repeat(3,1fr)"><div><b>${fmt(avg('gap'))}</b>ort. açık</div><div><b>${fmt(avg('k'))}</b>ort. kcal</div><div><b>${fmt(avg('p'))} g</b>ort. protein</div></div><p class="soft">Son 7 günden kayıt girilen ${wk.length} günün ortalaması, bugün hariç.</p>` : h`<p class="soft">Son 7 günde yemek kaydı yok.</p>`}</section>
  <section><div class="head"><h2>Gerçek yakımın</h2></div><p>${calText(cal())}</p></section>
  <section><div class="head"><h2>Kaldırdığın ağırlık</h2></div>${names.length ? h`<select data-c="ex" aria-label="Hareket" style="margin:.75rem 0">${names.map(n => h`<option ${n === ex && 'selected'}>${n}</option>`)}</select>${lineChart(exPts, 'kg')}` : h`<p class="soft">Antrenman bitirdikçe her hareketin en ağır seti burada görünür.</p>`}</section>`;
}

function settingsView() {
  const p = S.profile;
  return h`<h1>Ayarlar</h1><form data-s="profile" class="stack" style="margin:.75rem 0 2rem">${profileFields(p)}
    <label class="f">Günlük açık hedefi (kcal)<input name="deficit" inputmode="numeric" value="${inp(p.deficit)}" required></label>
    <label class="f">Protein hedefi (g)<input name="protein" inputmode="numeric" value="${inp(p.protein)}" placeholder="${fmt(1.6 * kgNow())} (kilo başına 1,6 g)"></label>
    <label class="row"><input type="checkbox" name="useCal" ${p.useCal !== false && 'checked'}><span>Yakımı kilo değişimime göre düzelt</span></label>
    <button class="btn wide">Kaydet</button></form>
  <section><div class="head"><h2>Yedek</h2></div><p class="soft">Kayıtların yalnızca bu telefonda. ${S.lastBackup ? `Son yedek: ${dateText(S.lastBackup)}.` : 'Henüz yedek almadın.'}</p>
    <div class="grid"><button class="btn" data-a="export">Yedek al</button><button class="btn quiet" data-a="import">Geri yükle</button></div></section>
  <section><div class="head"><h2>Kayıtlı yiyeceklerim</h2><button class="plus" data-a="newFood" aria-label="Yiyecek ekle">+</button></div>
    ${S.foods.map(f => h`<button class="item" data-a="editFood" data-x="${f.id}"><span class="grow">${f.n}<small>100 g: ${fmt(f.k)} kcal, ${fmt(f.p, 1)} g protein${f.items ? ', tarif' : ''}</small></span></button>`)}</section>
  <p class="soft">Temel gıdalar: USDA SR28. Barkodlar: Open Food Facts. Aktivite: Compendium of Physical Activities. Hepsi tahmindir, tıbbi tavsiye değildir. Sürüm ${VERSION}</p>`;
}

/* ---------- alttan açılan sayfa ---------- */
let sheet = null, stopCam = null;
function closeCam() { stopCam?.(); stopCam = null; }
function openSheet(view, st = {}) { closeCam(); sheet = { view, st }; drawSheet(); if (!$('#sheet').open) $('#sheet').showModal(); $('.sheet').scrollTop = 0; }
function drawSheet() { const y = $('.sheet')?.scrollTop ?? 0; $('#sheet').innerHTML = h`<div class="sheet">${views[sheet.view](sheet.st)}</div>`; $('.sheet').scrollTop = y; }
function closeSheet() { closeCam(); sheet = null; $('#sheet').close(); $('#sheet').innerHTML = ''; }
$('#sheet').addEventListener('cancel', e => { e.preventDefault(); closeSheet(); });
const bar = (t, back) => h`<header><h2>${t}</h2><button class="link" data-a="${back || 'close'}">${back ? 'Geri' : 'Kapat'}</button></header><p class="note warn" id="err" hidden></p>`;
const fail = t => { const e = $('#err'); if (!e) return toast(t); e.textContent = t; e.hidden = false; $('.sheet').scrollTop = 0; };
const quad = x => h`<div class="quad" id="quad"><div><b>${fmt(x.k)}</b>kcal</div><div><b>${fmt(x.p, 1)}</b>protein</div><div><b>${fmt(x.c, 1)}</b>karb.</div><div><b>${fmt(x.f, 1)}</b>yağ</div></div>`;
const allFoods = () => [...S.foods, ...FOODS];
const foodById = id => allFoods().find(f => f.id === id);

function frequent() {
  const m = new Map();
  for (const e of S.log.slice(-400)) { const x = m.get(e.fid) || { c: 0 }; x.c++; x.g = e.g; m.set(e.fid, x); }
  return [...m].map(([id, x]) => ({ f: foodById(id), ...x })).filter(x => x.f).sort((a, b) => b.c - a.c).slice(0, 25);
}
function results(st) {
  const forRecipe = !!st.recipe, q = st.q || '';
  const list = q.trim() ? L.searchFoods(allFoods(), q).slice(0, 60).map(f => ({ f })) : forRecipe ? [] : frequent();
  if (!list.length) return q.trim() ? h`<p>“${q}” bulunamadı. Paketliyse barkodunu okut, değilse etiketinden kendin ekle.</p>` : h`<p class="soft">Adını yazmaya başla. ${forRecipe ? '' : 'Sık yediklerin sonra burada çıkar.'}</p>`;
  return h`${!q.trim() ? h`<h3 style="margin-top:1rem">Sık yediklerin</h3>` : ''}${list.map(({ f, g }) => h`<div class="item"><button class="grow" style="text-align:left;min-height:44px" data-a="pick" data-x="${f.id}">${f.n}<small>100 g: ${fmt(f.k)} kcal, ${fmt(f.p, 1)} g protein</small></button>${g ? h`<button class="chip" data-a="quick" data-x="${f.id}" data-g="${g}" aria-label="${f.n}, ${fmt(g, 1)} gram ekle">+ ${fmt(g, 1)} g</button>` : ''}</div>`)}`;
}

const views = {
  food: st => h`${bar(st.recipe ? 'Malzeme seç' : MEALS.find(m => m[0] === st.m)[1], st.recipe && 'backRecipe')}
    <input type="search" data-i="search" placeholder="Yemek ara" value="${st.q}" aria-label="Yemek ara" autocomplete="off">
    <div class="chips" style="margin-top:.75rem"><button class="chip" data-a="scan">Barkod okut</button><button class="chip" data-a="newFood">Etiketten ekle</button>${!st.recipe && h`<button class="chip" data-a="newRecipe">Tarif oluştur</button>`}</div>
    <div id="results">${results(st)}</div>`,

  amount: st => h`${bar(st.f.n, st.entry ? '' : 'backFood')}<form data-s="amount" class="stack">
    <label class="f big"><span class="soft">Gram (sıvılarda ml)</span><input name="g" data-i="grams" inputmode="decimal" value="${inp(st.g)}" autocomplete="off" required></label>
    ${st.f.u && h`<div class="chips">${st.f.u.map(([n, g]) => h`<button type="button" class="chip" data-a="unit" data-x="${g}">${n}, yaklaşık ${fmt(g, 1)} g</button>`)}</div>`}
    ${quad(L.scale(st.f, st.g || 0))}
    ${st.entry && h`<label class="f">Öğün<select name="m">${MEALS.map(([k, n]) => h`<option value="${k}" ${k === st.entry.m && 'selected'}>${n}</option>`)}</select></label>`}
    <button class="btn food wide">${st.entry ? 'Kaydet' : 'Ekle'}</button>
    ${st.entry && h`<button type="button" class="link del" data-a="delEntry" data-x="${st.entry.id}">Bu kaydı sil</button>`}</form>`,

  foodForm: st => h`${bar(st.f.id ? 'Yiyeceği düzenle' : 'Etiketten ekle', st.m || st.recipe ? 'backFood' : '')}${st.info && h`<p class="note">${st.info}</p>`}<form data-s="food" class="stack">
    <label class="f">Ad<input name="n" value="${st.f.n}" required></label><p class="soft">Etiketteki 100 g (ya da 100 ml) değerlerini yaz.</p>
    <div class="grid">${[['k', 'Kalori (kcal)'], ['p', 'Protein (g)'], ['c', 'Karbonhidrat (g)'], ['f', 'Yağ (g)']].map(([k, n]) => h`<label class="f">${n}<input name="${k}" inputmode="decimal" value="${inp(st.f[k])}" autocomplete="off" required></label>`)}</div>
    <label class="f">Bir porsiyon kaç gram? (isteğe bağlı)<input name="u" inputmode="decimal" value="${inp(st.f.u?.[0]?.[1])}"></label>
    <button class="btn food wide">Kaydet</button>${st.f.id && h`<button type="button" class="link del" data-a="delFood" data-x="${st.f.id}">Listemden sil</button>`}</form>`,

  recipe: st => h`${bar(st.r.id ? 'Tarifi düzenle' : 'Tarif oluştur', st.m ? 'backFood' : '')}<form data-s="recipe" class="stack">
    <label class="f">Yemeğin adı<input name="n" data-i="rname" value="${st.r.n}" placeholder="Örneğin mercimek çorbası" required></label>
    <div class="head"><h3>Malzemeler</h3><button type="button" class="plus" data-a="addIng" aria-label="Malzeme ekle">+</button></div>
    ${st.r.items.length ? st.r.items.map((x, i) => h`<div class="row"><span class="grow">${x.n}</span><input style="width:6rem" inputmode="decimal" data-i="ing" data-x="${i}" value="${inp(x.g)}" aria-label="${x.n}, gram"> g <button type="button" class="link del" data-a="delIng" data-x="${i}" aria-label="${x.n} malzemesini çıkar">Çıkar</button></div>`) : h`<p class="soft">Yağı da ekle, en çok unutulan malzeme odur.</p>`}
    <label class="f">Pişmiş toplam ağırlık (g)<input name="cooked" data-i="cooked" inputmode="decimal" value="${inp(st.r.cooked)}" required></label>
    <p class="soft">Yemeği tencereyle tart, boş tencerenin ağırlığını çıkar.</p>
    <button class="btn food wide">Tarifi kaydet</button>${st.r.id && h`<button type="button" class="link del" data-a="delFood" data-x="${st.r.id}">Tarifi sil</button>`}</form>`,

  scan: st => h`${bar('Barkod okut', 'backFood')}<video id="cam" muted playsinline></video><p class="soft" id="scanmsg">Kamera açılıyor…</p>
    <form data-s="code" class="stack"><label class="f">Ya da numarayı yaz<input name="code" inputmode="numeric" autocomplete="off"></label><button class="btn quiet wide">Ürünü bul</button></form>`,

  act: st => h`${bar(st.a ? 'Aktiviteyi düzenle' : 'Aktivite ekle')}<div class="chips" style="margin-bottom:1rem"><button class="chip" data-a="actMode" data-x="met" aria-pressed="${st.mode === 'met'}">Tür ve süre</button><button class="chip" data-a="actMode" data-x="kcal" aria-pressed="${st.mode === 'kcal'}">Saatimdeki kalori</button></div>
    <form data-s="act" class="stack">${st.mode === 'met' ? h`<label class="f">Aktivite<select name="i" data-i="act">${ACTS.map(([n], i) => h`<option value="${i}" ${n === st.a?.n && 'selected'}>${n}</option>`)}</select></label>
      <label class="f">Süre (dakika)<input name="min" data-i="act" inputmode="numeric" value="${inp(st.a?.min)}" required></label><p class="big gap" id="actk"></p><p class="soft">Oturarak da yakacağın kısım düşülmüştür, o yüzden başka uygulamalardan düşük çıkabilir.</p>`
      : h`<label class="f">Ad<input name="n" value="${st.a?.n || 'Antrenman'}" required></label><label class="f">Aktif kalori (kcal)<input name="kcal" inputmode="numeric" value="${inp(st.a?.kcal)}" required></label><p class="soft">Toplam kaloriyi değil aktif kaloriyi yaz. Saatler sık sık yüksek gösterir.</p>`}
      <button class="btn burn wide">Kaydet</button>${st.a && h`<button type="button" class="link del" data-a="delAct" data-x="${st.a.id}">Bu aktiviteyi sil</button>`}</form>`,

  weight: () => h`${bar('Tartı ekle')}<form data-s="weight" class="stack"><label class="f">Tarih<input type="date" name="d" value="${today()}" max="${today()}" required></label><label class="f big"><span class="soft">Kilo (kg)</span><input name="kg" inputmode="decimal" value="${inp(kgNow())}" required></label><p class="soft">Sabah, tuvaletten sonra ve kahvaltıdan önce tartılırsan sonuçlar karşılaştırılabilir olur.</p><button class="btn burn wide">Kaydet</button></form>
    ${Object.entries(S.weights).sort().reverse().slice(0, 15).map(([d, kg], _, all) => h`<div class="item"><span class="grow">${dateText(d)}</span><span class="v">${fmt(kg, 1)} kg</span>${all.length > 1 ? h`<button class="link del" data-a="delWeight" data-x="${d}">Sil</button>` : ''}</div>`)}`,

  plan: st => h`${bar(st.x.id ? 'Antrenmanı düzenle' : 'Antrenman günü ekle')}<form data-s="plan" class="stack"><label class="f">Ad<input data-i="pname" value="${st.x.name}" required placeholder="Örneğin göğüs ve arka kol"></label>
    <div class="chips" role="group" aria-label="Günler">${WD.map((n, i) => h`<button type="button" class="chip" data-a="planDay" data-x="${i}" aria-pressed="${st.x.wd.includes(i)}">${n}</button>`)}</div>
    <div class="head"><h3>Hareketler</h3><button type="button" class="plus burn" data-a="addEx" aria-label="Hareket ekle">+</button></div>
    ${st.x.exs.map((e, i) => h`<div class="stack" style="border-bottom:1px solid var(--line);padding-bottom:.75rem"><input data-i="ex" data-k="name" data-x="${i}" value="${e.name}" placeholder="Hareket adı" aria-label="Hareket adı" required>
      <div class="row"><input data-i="ex" data-k="sets" data-x="${i}" inputmode="numeric" value="${e.sets}" aria-label="Set sayısı"> set <input data-i="ex" data-k="reps" data-x="${i}" inputmode="numeric" value="${e.reps}" aria-label="Tekrar sayısı"> tekrar <button type="button" class="link del" data-a="delEx" data-x="${i}">Çıkar</button></div></div>`)}
    <button class="btn burn wide">Kaydet</button>${st.x.id && h`<button type="button" class="link del" data-a="delPlan" data-x="${st.x.id}">Bu antrenmanı sil</button>`}</form>`,

  workout: () => { const w = S.draft; return h`${bar(w.name)}<p class="soft">Kapatsan da yazdıkların kalır. Ağırlıksız hareketlerde kg’ı boş bırak.</p><form data-s="workout" class="stack">
    ${w.exs.map((e, i) => { const last = lastSets(e.name); return h`<div><h3>${e.name}</h3><p class="soft">${last ? `Geçen sefer: ${last.map(s => `${s.kg ? `${fmt(s.kg, 2)} kg × ` : ''}${fmt(s.reps)}`).join(', ')}` : `Hedef: ${e.target}`}</p>
      <table class="sets"><thead><tr><th>Set</th><th>kg</th><th>Tekrar</th></tr></thead><tbody>${e.sets.map((s, j) => h`<tr><td>${j + 1}</td>${['kg', 'reps'].map(k => h`<td><input data-i="set" data-x="${i}" data-j="${j}" data-k="${k}" inputmode="decimal" value="${s[k]}" placeholder="${inp(last?.[j]?.[k] || null)}" aria-label="${e.name}, ${j + 1}. set, ${k === 'kg' ? 'kilo' : 'tekrar'}"></td>`)}</tr>`)}</tbody></table>
      <button type="button" class="link" data-a="addSet" data-x="${i}">Set ekle</button></div>`; })}
    <div class="grid"><label class="f">Süre (dakika)<input name="min" inputmode="numeric" value="${Math.min(180, Math.max(1, Math.round((Date.now() - w.start) / 6e4)))}" required></label><label class="f">Tempo<select name="met"><option value="3.5">Normal</option><option value="6">Yoğun</option></select></label></div>
    <button class="btn burn wide">Antrenmanı bitir</button><button type="button" class="link del" data-a="dropWorkout">Kaydetmeden sil</button></form>`; },

  session: st => h`${bar(st.s.name)}<p class="soft">${dateText(st.s.d)}, ${fmt(st.s.min)} dakika</p>${st.s.exs.map(e => h`<div class="item"><span class="grow">${e.name}<small>${e.sets.map(s => `${s.kg ? `${fmt(s.kg, 2)} kg × ` : ''}${fmt(s.reps)}`).join(', ')}</small></span></div>`)}<button class="link del" data-a="delSession" data-x="${st.s.id}">Bu antrenmanı sil</button>`,

  restore: () => h`${bar('Yedekten geri yükle')}<div class="stack"><label class="f">Yedek dosyasını seç<input type="file" data-c="backup" style="height:auto"></label>
    <form data-s="restore" class="stack"><label class="f">Dosya seçilmiyorsa: yedeği aç, tüm yazıyı kopyala ve buraya yapıştır<textarea name="t" rows="5" style="width:100%;font-size:1rem;padding:.5rem;margin-top:.25rem;border:1.5px solid var(--line);border-radius:8px;background:var(--field);color:var(--ink)" autocomplete="off" autocapitalize="off" spellcheck="false"></textarea></label><button class="btn food wide">Yapıştırdığımı geri yükle</button></form></div>`,

  confirm: st => h`${bar(st.t)}<p>${st.p}</p><div class="stack"><button class="btn food wide" data-a="yes">${st.b}</button><button class="btn quiet wide" data-a="close">Vazgeç</button></div>`,
};
const lastSets = name => S.sessions.slice().sort((a, b) => b.d.localeCompare(a.d) || b.at - a.at).flatMap(s => s.exs).find(e => e.name === name)?.sets;
const confirmSheet = (t, p, b, yes) => openSheet('confirm', { t, p, b, yes });

/* ---------- barkod ---------- */
const loadZxing = () => window.ZXingBrowser ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'zxing-browser.min.js'; s.onload = ok; s.onerror = no; document.head.append(s); });
async function startScan() {
  const mine = sheet, alive = () => sheet === mine && sheet?.view === 'scan', msg = t => { if (alive()) $('#scanmsg').textContent = t; };
  let done = false;
  try {
    await loadZxing(); if (!alive()) return;
    const reader = new ZXingBrowser.BrowserMultiFormatOneDReader();
    const ctl = await reader.decodeFromConstraints({ video: { facingMode: 'environment', width: { ideal: 1280 } } }, $('#cam'), res => {
      const code = res?.getText(); if (done || !alive() || !code || !L.eanValid(code)) return;
      done = true; lookup(code);
    });
    if (!alive()) return ctl.stop();
    stopCam = () => ctl.stop(); msg('Barkodu çerçeveye yatay tut.');
  } catch (e) { console.warn(e); msg(e?.name === 'NotAllowedError' ? 'Kamera izni kapalı. iPhone Ayarlar’dan izin ver ya da numarayı aşağıya yaz.' : 'Kamera açılamadı. Numarayı aşağıya yazabilirsin.'); }
}
async function lookup(code) {
  const { m, recipe } = sheet.st, ctx = { m, recipe }, mine = sheet;
  const own = S.foods.find(f => f.code === code);
  if (own) return pick(own, ctx);
  closeCam(); const el = $('#scanmsg'); if (el) el.textContent = `${code} aranıyor…`;
  let f = null, info;
  try {
    const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,product_name_tr,brands,nutriments`, { signal: AbortSignal.timeout?.(12000) });
    if (!r.ok && r.status !== 404) throw new Error(r.status);
    f = L.parseOFF(await r.json());
    info = f ? 'Open Food Facts’ten geldi. Bu verileri kullanıcılar girer, kaydetmeden önce paketle karşılaştır.' : 'Bu ürün veritabanında yok. Etiketten bir kez gir, sonraki okutuşta hazır gelir.';
  } catch { info = 'İnternete ulaşılamadı. Etiketten girebilirsin, barkod da kaydedilir.'; }
  if (sheet === mine) openSheet('foodForm', { ...ctx, f: { ...(f || {}), code }, info });
}

/* ---------- eylemler ---------- */
const pick = (f, ctx) => openSheet('amount', { ...ctx, f, g: S.log.findLast?.(e => e.fid === f.id)?.g ?? f.u?.[0]?.[1] ?? 100 });
const entry = (f, g, m) => ({ id: uid(), d: ui.d, m, fid: f.id, n: f.n, g, k: f.k, p: f.p, c: f.c, f: f.f });
const back = st => openSheet('food', { m: st.m, recipe: st.recipe, q: st.q });
const saveDraftSoon = (() => { let t; return () => { clearTimeout(t); t = setTimeout(() => { const c = structuredClone(S); saving = saving.then(() => save(c)).catch(console.error); }, 400); }; })();

const A = {
  close: closeSheet, yes: () => sheet.st.yes(),
  tab: x => { ui.tab = x; if (x === 'today') ui.d = today(); render(); scrollTo(0, 0); },
  day: x => { ui.d = L.addDays(ui.d, +x); render(); },
  range: x => { ui.range = +x; render(); },
  addFood: m => openSheet('food', { m, q: '' }), backFood: () => back(sheet.st), backRecipe: () => openSheet('recipe', { m: sheet.st.m, r: sheet.st.recipe }),
  pick: id => pick(foodById(id), sheet.st),
  quick: (id, el) => { const f = foodById(id); S.log.push(entry(f, +el.dataset.g, sheet.st.m)); closeSheet(); commit(); toast(`${f.n} eklendi`); },
  unit: g => { const i = $('[name=g]'), cur = L.num(i.value); i.value = inp(sheet.st.unit === g ? cur + +g : +g); sheet.st.unit = g; $('#quad').outerHTML = quad(L.scale(sheet.st.f, L.num(i.value))); },
  editEntry: id => { const e = S.log.find(x => x.id === id); openSheet('amount', { entry: e, f: { ...e, u: foodById(e.fid)?.u }, g: e.g }); },
  delEntry: id => { S.log = S.log.filter(e => e.id !== id); closeSheet(); commit(); toast('Kayıt silindi'); },
  copyMeal: m => { S.log.push(...S.log.filter(e => e.d === L.addDays(ui.d, -1) && e.m === m).map(e => ({ ...e, id: uid(), d: ui.d }))); commit(); },
  newFood: () => openSheet('foodForm', { m: sheet?.st.m, recipe: sheet?.st.recipe, f: { n: sheet?.st.q || '' } }),
  editFood: id => { const f = S.foods.find(x => x.id === id); f.items ? openSheet('recipe', { r: structuredClone(f) }) : openSheet('foodForm', { f }); },
  delFood: id => { S.foods = S.foods.filter(f => f.id !== id); closeSheet(); commit(); toast('Silindi. Eski kayıtların duruyor.'); },
  newRecipe: () => openSheet('recipe', { m: sheet.st.m, r: { n: sheet.st.q || '', items: [] } }),
  addIng: () => openSheet('food', { m: sheet.st.m, recipe: sheet.st.r, q: '' }), delIng: i => { sheet.st.r.items.splice(i, 1); drawSheet(); },
  scan: () => { openSheet('scan', sheet.st); startScan(); },
  addAct: () => { openSheet('act', { mode: 'met' }); actPreview(); },
  editAct: id => { const a = S.acts.find(x => x.id === id); openSheet('act', { a, mode: ACTS.some(([n]) => n === a.n) ? 'met' : 'kcal' }); actPreview(); },
  actMode: x => { sheet.st.mode = x; drawSheet(); actPreview(); }, delAct: id => { S.acts = S.acts.filter(a => a.id !== id); closeSheet(); commit(); },
  addWeight: () => openSheet('weight'), delWeight: d => { delete S.weights[d]; commit(); drawSheet(); },
  editPlan: id => openSheet('plan', { x: id ? structuredClone(S.program.find(p => p.id === id)) : { name: '', wd: [], exs: [{ name: '', sets: '3', reps: '10' }] } }),
  planDay: i => { const w = sheet.st.x.wd, n = +i; w.includes(n) ? w.splice(w.indexOf(n), 1) : w.push(n); w.sort(); drawSheet(); },
  addEx: () => { sheet.st.x.exs.push({ name: '', sets: '3', reps: '10' }); drawSheet(); }, delEx: i => { sheet.st.x.exs.splice(i, 1); drawSheet(); },
  delPlan: id => { S.program = S.program.filter(p => p.id !== id); closeSheet(); commit(); },
  startWorkout: id => {
    const p = S.program.find(x => x.id === id), go = () => { S.draft = { pid: id, name: p.name, d: ui.tab === 'today' ? ui.d : today(), start: Date.now(), exs: p.exs.map(e => ({ name: e.name, target: `${e.sets} × ${e.reps}`, sets: Array.from({ length: Math.min(20, +e.sets || 1) }, () => ({ kg: '', reps: '' })) })) }; commit(); openSheet('workout'); };
    if (S.draft?.pid === id) return openSheet('workout');
    S.draft ? confirmSheet('Yarım antrenman var', `“${S.draft.name}” kaydedilmedi. Yenisine başlarsan silinir.`, 'Sil ve yenisine başla', go) : go();
  },
  resume: () => openSheet('workout'), addSet: i => { S.draft.exs[i].sets.push({ kg: '', reps: '' }); saveDraftSoon(); drawSheet(); },
  dropWorkout: () => confirmSheet('Antrenman silinsin mi?', 'Yazdığın setler kaybolur.', 'Antrenmanı sil', () => { S.draft = null; closeSheet(); commit(); }),
  viewSession: id => openSheet('session', { s: S.sessions.find(s => s.id === id) }),
  delSession: id => { S.sessions = S.sessions.filter(s => s.id !== id); S.acts = S.acts.filter(a => a.sid !== id); closeSheet(); commit(); toast('Antrenman ve kalorisi silindi'); },
  export: async () => {
    const file = new File([JSON.stringify({ ...S, lastBackup: today() })], `terazi-${today()}.json`, { type: 'application/json' });
    try {
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
      else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); }
      S.lastBackup = today(); commit(); toast('Yedek alındı');
    } catch (e) { if (e.name !== 'AbortError') toast('Yedek alınamadı, tekrar dene.'); }
  },
  import: () => openSheet('restore'),
};
function actPreview() { const f = $('form[data-s=act]'), el = $('#actk'); if (el) el.textContent = `${fmt(L.activityKcal(ACTS[f.i.value][1], kgNow(ui.d), L.num(f.min.value) || 0))} kcal`; }

const I = {   // yazarken
  search: el => { sheet.st.q = el.value; $('#results').innerHTML = results(sheet.st); },
  grams: el => { sheet.st.unit = null; $('#quad').outerHTML = quad(L.scale(sheet.st.f, L.num(el.value) || 0)); },
  rname: el => { sheet.st.r.n = el.value; }, cooked: el => { sheet.st.r.cooked = L.num(el.value); }, ing: el => { sheet.st.r.items[el.dataset.x].g = L.num(el.value); },
  act: actPreview, pname: el => { sheet.st.x.name = el.value; }, ex: el => { sheet.st.x.exs[el.dataset.x][el.dataset.k] = el.value; },
  set: el => { S.draft.exs[el.dataset.x].sets[el.dataset.j][el.dataset.k] = el.value; saveDraftSoon(); },
};

function restore(text) {
  let x; try { x = JSON.parse(text.trim()); } catch { return fail('Dosya okunamadı. Terazi’den aldığın .json dosyasını seçtiğinden emin ol.'); }
  if (!validBackup(x) || !x.profile) return fail('Bu dosya bir Terazi yedeği değil.');
  const go = () => { S = { ...structuredClone(EMPTY), ...x }; ui.tab = 'today'; ui.d = today(); closeSheet(); commit(); toast('Yedek geri yüklendi'); };
  S.profile ? confirmSheet('Yedek geri yüklensin mi?', `Telefondaki ${S.log.length} yemek kaydının yerine yedekteki ${x.log.length} kayıt gelir.`, 'Geri yükle', go) : go();
}

const between = (v, lo, hi) => v >= lo && v <= hi;
function readProfile(f) {
  const p = { sex: f.sex.value, birthYear: L.num(f.birthYear.value), height: L.num(f.height.value) }, age = new Date().getFullYear() - p.birthYear;
  return !between(age, 18, 100) ? 'Doğum yılını dört haneli yaz (18 yaş ve üstü).' : !between(p.height, 120, 230) ? 'Boyunu santimetre olarak yaz, örneğin 178.' : p;
}
const F = {   // form gönderimleri
  restore: f => f.t.value.trim() ? restore(f.t.value) : fail('Önce yedeğin yazısını kutuya yapıştır.'),
  welcome: f => { const p = readProfile(f), kg = L.num(f.kg.value); if (typeof p === 'string') return toast(p); if (!between(kg, 30, 300)) return toast('Kilonu kg olarak yaz, örneğin 78,5.'); S.profile = { ...p, deficit: 400, protein: null }; S.weights[today()] = kg; navigator.storage?.persist?.(); commit(); },
  profile: f => { const p = readProfile(f); if (typeof p === 'string') return toast(p); const deficit = L.num(f.deficit.value), protein = f.protein.value.trim() ? L.num(f.protein.value) : null; if (!between(deficit, 0, 1000)) return toast('Açık hedefi 0 ile 1000 kcal arasında olmalı.'); if (protein !== null && !between(protein, 20, 400)) return toast('Protein hedefini gram olarak yaz.'); S.profile = { ...S.profile, ...p, deficit, protein, useCal: f.useCal.checked }; commit(); toast('Kaydedildi'); },
  amount: f => {
    const g = L.num(f.g.value), st = sheet.st; if (!between(g, .1, 5000)) return fail('Miktarı gram olarak yaz.');
    if (st.recipe) { const { n, k, p, c, f: fat } = st.f; st.recipe.items.push({ n, k, p, c, f: fat, g }); return openSheet('recipe', { m: st.m, r: st.recipe }); }
    if (st.entry) Object.assign(st.entry, { g, m: f.m.value }); else S.log.push(entry(st.f, g, st.m));
    closeSheet(); commit(); toast(st.entry ? 'Kaydedildi' : `${st.f.n} eklendi`);
  },
  food: f => {
    const st = sheet.st, x = { n: f.n.value.trim() }; for (const k of 'kpcf') x[k] = L.num(f[k].value);
    if (!x.n) return fail('Bir ad yaz.'); if (!'kpcf'.split('').every(k => between(x[k], 0, k === 'k' ? 902 : 100))) return fail('Değerler 100 g içindir: kalori en çok 902, diğerleri en çok 100 olabilir. Yoksa 0 yaz.');
    if (x.p + x.c + x.f > 101) return fail('Protein, karbonhidrat ve yağ toplamı 100 gramı geçiyor. Etiketi tekrar kontrol et.');
    const calc = L.labelMismatch(x); if (calc !== null && st.warned !== JSON.stringify(x)) { st.warned = JSON.stringify(x); return fail(`Bu makrolar yaklaşık ${fmt(calc)} kcal eder, sen ${fmt(x.k)} yazdın. Etiket gerçekten böyleyse tekrar Kaydet’e bas.`); }
    const u = L.num(f.u.value); x.u = u > 0 ? [['1 porsiyon', u]] : undefined; if (st.f.code) x.code = st.f.code;
    let food; if (st.f.id) food = Object.assign(S.foods.find(y => y.id === st.f.id), x); else S.foods.push(food = { id: uid(), ...x });
    commit(); st.m || st.recipe ? pick(food, { m: st.m, recipe: st.recipe }) : (closeSheet(), toast('Kaydedildi'));
  },
  recipe: () => {
    const { r, m } = sheet.st; if (!r.items.length) return fail('En az bir malzeme ekle.'); if (!r.items.every(i => i.g > 0)) return fail('Her malzemenin gramını yaz.'); if (!(r.cooked > 0)) return fail('Pişmiş toplam ağırlığı yaz.');
    const per = L.recipePer100(r.items, r.cooked); if (per.k > 902) return fail('Pişmiş ağırlık malzemelere göre çok düşük. Tartıyı kontrol et.');
    const food = { ...r, ...per, n: r.n.trim(), id: r.id || uid() }; S.foods = [...S.foods.filter(f => f.id !== food.id), food]; commit(); m ? pick(food, { m }) : (closeSheet(), toast('Tarif kaydedildi'));
  },
  code: f => { const c = f.code.value.replace(/\s/g, ''); L.eanValid(c) ? lookup(c) : fail('Numara hatalı görünüyor. Barkodun altındaki 8 ya da 13 haneyi yaz.'); },
  act: f => {
    const st = sheet.st, x = {}; if (st.mode === 'met') { const [n, met] = ACTS[f.i.value], min = L.num(f.min.value); if (!between(min, 1, 1000)) return fail('Süreyi dakika olarak yaz.'); Object.assign(x, { n, min, kcal: L.activityKcal(met, kgNow(ui.d), min) }); }
    else { const kcal = L.num(f.kcal.value); if (!between(kcal, 1, 8000)) return fail('Kaloriyi rakamla yaz.'); Object.assign(x, { n: f.n.value.trim() || 'Antrenman', kcal, min: st.a?.min }); }
    st.a ? Object.assign(st.a, x) : S.acts.push({ id: uid(), d: ui.d, ...x }); closeSheet(); commit(); toast('Aktivite kaydedildi');
  },
  weight: f => { const kg = L.num(f.kg.value); if (!between(kg, 30, 300)) return fail('Kiloyu kg olarak yaz, örneğin 78,5.'); if (!f.d.value || f.d.value > today()) return fail('Bugün ya da daha önceki bir tarih seç.'); S.weights[f.d.value] = kg; closeSheet(); commit(); toast('Tartı kaydedildi'); },
  plan: () => { const x = sheet.st.x; x.name = x.name.trim(); x.exs = x.exs.map(e => ({ ...e, name: e.name.trim() })).filter(e => e.name); if (!x.name || !x.exs.length) { drawSheet(); return fail('Bir ad ve en az bir hareket yaz.'); } x.id ? S.program = S.program.map(p => p.id === x.id ? x : p) : S.program.push({ ...x, id: uid() }); closeSheet(); commit(); toast('Program kaydedildi'); },
  workout: f => {
    const w = S.draft, min = L.num(f.min.value), met = +f.met.value; if (!between(min, 1, 600)) return fail('Süreyi dakika olarak yaz.');
    const exs = w.exs.map(e => ({ name: e.name, sets: e.sets.map(s => ({ kg: L.num(s.kg) || 0, reps: L.num(s.reps) || 0 })).filter(s => s.reps > 0) })).filter(e => e.sets.length);
    if (!exs.length) return fail('En az bir setin tekrar sayısını yaz.');
    const id = uid(); S.sessions.push({ id, d: w.d, at: Date.now(), pid: w.pid, name: w.name, min, exs }); S.acts.push({ id: uid(), sid: id, d: w.d, n: w.name, min, kcal: L.activityKcal(met, kgNow(w.d), min) });
    S.draft = null; closeSheet(); commit(); toast('Antrenman kaydedildi');
  },
};

document.addEventListener('click', e => { const el = e.target.closest('[data-a]'); if (el) A[el.dataset.a](el.dataset.x, el); });
document.addEventListener('input', e => { const k = e.target.dataset?.i; if (k) I[k](e.target); });
document.addEventListener('change', e => { const k = e.target.dataset?.c;
  if (k === 'ex') { ui.ex = e.target.value; render(); }
  if (k === 'backup' && e.target.files[0]) { const r = new FileReader(); r.onload = () => restore(r.result); r.onerror = () => fail('Dosya açılamadı. Yazısını kopyalayıp aşağıya yapıştır.'); r.readAsText(e.target.files[0]); }
});
document.addEventListener('submit', e => { const k = e.target.dataset.s; if (k) { e.preventDefault(); F[k](e.target); } });
// Uygulama gece açık kaldıysa yeni güne geç
let seen = today();
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (sheet?.view === 'scan') closeSheet(); return; } if (today() !== seen) { if (ui.d === seen) ui.d = today(); seen = today(); calCache = null; if (S) render(); } });

load().then(s => { S = s; render(); }, e => { console.error(e); $('#app').textContent = 'Kayıtlar açılamadı. Uygulamayı kapatıp yeniden aç.'; });
navigator.serviceWorker?.register('sw.js').catch(console.warn);
