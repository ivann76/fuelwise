'use strict';
/* Fuelwise v2 — odometer + full-tank-to-full-tank tracking
   A "tank" runs from one FULL fill-up to the next FULL fill-up.
   km driven   = odometer(next full) − odometer(start full)
   litres used = litres added after the start fill, up to and including the next full fill
   The tank is credited to the brand that was in it at the start (the first full fill-up). */

const $ = id => document.getElementById(id);
const KEY = 'fuelwise.records.v2', LKEY = 'fuelwise.records.v1', SKEY = 'fuelwise.settings.v1';
const BRANDS = ['Petronas', 'Shell', 'Petron', 'Caltex', 'BHPetrol'];
const GRADES = ['RON 95', 'RON 97', 'RON 98', 'Diesel', 'Other'];
const MIN_TANKS = 3; // tanks needed per brand before it is ranked
const colors = { Petronas: '#269e94', Shell: '#d4ae39', Petron: '#486f9f', Caltex: '#bb675e', BHPetrol: '#d89148' };

let records = [], demo = false, page = 'dashboard', A = { fills: [], tanks: [], open: null };
let settings = { grade: 'RON 95', metric: 'eff', strict: false, skip: [], legacyDismissed: false };

const today = () => new Date().toLocaleDateString('en-CA');
const thisMonth = () => today().slice(0, 7);
let month = thisMonth();
const monthName = (m, long) => m === 'all' ? 'All time' : new Date(m + '-15T12:00:00').toLocaleDateString('en-GB', { month: long ? 'long' : 'short', year: 'numeric' });
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const number = (n, d = 1) => Number(n).toLocaleString('en-MY', { maximumFractionDigits: d, minimumFractionDigits: d });
const sum = (a, k) => a.reduce((t, r) => t + Number(r[k] || 0), 0);
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const sd = a => { if (a.length < 2) return 0; const m = mean(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)) };
const uid = () => (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
function toast(t) { $('toast').textContent = t; $('toast').style.display = 'block'; setTimeout(() => $('toast').style.display = 'none', 3000) }

/* ---------- Storage ---------- */
const validRec = r => r && typeof r === 'object' && typeof r.id === 'string' && typeof r.brand === 'string' && r.brand.trim() && r.brand.length <= 50
  && typeof r.grade === 'string' && typeof r.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && !isNaN(Date.parse(r.date))
  && Number.isFinite(r.odo) && r.odo > 0 && Number.isFinite(r.litres) && r.litres > 0 && typeof r.full === 'boolean'
  && (r.cost === null || (Number.isFinite(r.cost) && r.cost >= 0));
const normalise = r => ({ id: r.id, date: r.date, ts: Number.isFinite(r.ts) ? r.ts : Date.parse(r.date + 'T12:00:00'), brand: r.brand.trim(), grade: r.grade, odo: r.odo, litres: r.litres, cost: r.cost, full: r.full, notes: typeof r.notes === 'string' ? r.notes.slice(0, 300) : '' });
const readRecords = () => { try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a.filter(validRec).map(normalise) : [] } catch { return [] } };
const legacy = () => { try { const a = JSON.parse(localStorage.getItem(LKEY) || '[]'); return Array.isArray(a) ? a : [] } catch { return [] } };
const saveLegacy = a => { try { localStorage.setItem(LKEY, JSON.stringify(a)) } catch { } };
const saveSettings = () => { try { localStorage.setItem(SKEY, JSON.stringify(settings)) } catch { } };
function save() { try { localStorage.setItem(KEY, JSON.stringify(records)); return true } catch { toast('Storage is unavailable. Export a backup before leaving.'); return false } }
try { Object.assign(settings, JSON.parse(localStorage.getItem(SKEY) || '{}')) } catch { }
if (!GRADES.includes(settings.grade)) settings.grade = 'RON 95';
if (!['eff', 'cost'].includes(settings.metric)) settings.metric = 'eff';
if (!Array.isArray(settings.skip)) settings.skip = [];
records = readRecords();

/* ---------- Tank analysis ---------- */
const sameFuel = (a, b) => !!a && !!b && a.brand === b.brand && a.grade === b.grade;
const byOdo = (a, b) => a.odo - b.odo || a.ts - b.ts;

function makeTank(f, s, e, added) {
  const st = f[s], partials = f.slice(s + 1, e === null ? f.length : e);
  const t = {
    start: st, end: e === null ? null : f[e], open: e === null, litres: added,
    mixed: partials.some(p => !sameFuel(p, st)), // top-ups of another brand/grade inside the tank
    clean: s > 0 && sameFuel(f[s - 1], st)       // previous fill-up was the same fuel, so no leftover from another brand
  };
  if (!t.open) {
    t.km = t.end.odo - st.odo;
    t.valid = t.km > 0 && t.litres > 0;
    if (t.valid) {
      t.eff = t.km / t.litres;
      if (st.cost !== null && st.cost > 0) { t.price = st.cost / st.litres; t.cpk = t.price / t.eff } // RM per km, at the price paid for this brand
    }
    t.counted = t.valid && !t.mixed && (!settings.strict || t.clean);
  }
  return t;
}

function analyse() {
  const f = [...records].sort(byOdo), tanks = [];
  let s = -1, added = 0;
  for (let j = 0; j < f.length; j++) {
    const r = f[j];
    if (s >= 0) {
      added += r.litres;
      if (r.full) { tanks.push(makeTank(f, s, j, added)); s = j; added = 0 }
    } else if (r.full) { s = j; added = 0 }
  }
  return { fills: f, tanks, open: s >= 0 ? makeTank(f, s, null, added) : null };
}

/* Per-brand results for the selected grade and metric */
function compare() {
  const hi = settings.metric === 'eff', m = {};
  A.tanks.filter(t => t.counted && t.start.grade === settings.grade).forEach(t => {
    const v = hi ? t.eff : t.cpk; if (v === undefined) return;
    const b = t.start.brand, a = m[b] || (m[b] = { brand: b, n: 0, km: 0, litres: 0, cost: 0, vals: [] });
    a.n++; a.km += t.km; a.litres += t.litres; if (t.cpk !== undefined) a.cost += t.cpk * t.km; a.vals.push(v);
  });
  const list = Object.values(m).map(a => ({ ...a, value: hi ? a.km / a.litres : a.cost / a.km, mean: mean(a.vals), sd: sd(a.vals), min: Math.min(...a.vals), max: Math.max(...a.vals) }));
  list.sort((a, b) => (b.n >= MIN_TANKS) - (a.n >= MIN_TANKS) || (hi ? b.value - a.value : a.value - b.value));
  const ok = list.filter(a => a.n >= MIN_TANKS);
  let leader = null, second = null, clear = false, gap = 0;
  if (ok.length >= 2) {
    leader = ok[0]; second = ok[1];
    const se = a => a.sd / Math.sqrt(a.n);
    clear = Math.abs(leader.mean - second.mean) > 2 * Math.hypot(se(leader), se(second)); // gap larger than the tank-to-tank noise
    gap = Math.abs(leader.value - second.value) / second.value * 100;
  }
  return { list, ok, leader, second, clear, gap, hi };
}

/* Which brand to fill next, so every brand gets enough tanks */
function suggestion() {
  const pool = [...new Set([...BRANDS, ...records.map(r => r.brand)])].filter(b => !settings.skip.includes(b));
  if (!pool.length) return null;
  const g = settings.grade, counted = {};
  pool.forEach(b => counted[b] = 0);
  A.tanks.forEach(t => { if (t.counted && t.start.grade === g && counted[t.start.brand] !== undefined) counted[t.start.brand]++ });
  const projected = { ...counted }, o = A.open; // the tank in progress will add one more result
  if (o && o.start.grade === g && !o.mixed && (!settings.strict || o.clean) && projected[o.start.brand] !== undefined) projected[o.start.brand]++;
  const last = {}; A.fills.forEach((r, i) => { last[r.brand] = i });
  const lru = (x, y) => (last[x] ?? -1) - (last[y] ?? -1); // least recently used first
  const least = src => { const min = Math.min(...pool.map(b => src[b])); return pool.filter(b => src[b] === min).sort(lru)[0] };
  if (Math.min(...pool.map(b => projected[b])) < MIN_TANKS) { const b = least(projected); return { kind: 'data', brand: b, n: projected[b] } }
  const c = compare();
  if (c.ok.length < 2) { const b = least(counted); return { kind: 'data', brand: b, n: counted[b] } }
  if (c.clear) return { kind: 'settled', brand: c.leader.brand };
  const pair = [c.leader, c.second].sort((x, y) => x.n - y.n || lru(x.brand, y.brand));
  return { kind: 'close', brand: pair[0].brand, other: pair[1].brand };
}

/* ---------- Rendering ---------- */
function renderNext() {
  const s = suggestion(); let h = '<span class="tipicon">◎</span>';
  if (!s) h += '<h3>Fill next</h3><p>Every brand is skipped. Show them again to get a suggestion.</p>';
  else if (s.kind === 'data') h += `<h3>Fill next: ${esc(s.brand)}</h3><p>${esc(s.brand)} has ${s.n} of ${MIN_TANKS} tanks recorded for ${esc(settings.grade)}. Filling the brand with the least data keeps the comparison fair.</p>${settings.strict ? '<p class="small">Clean mode is on: fill it twice in a row so a tank counts.</p>' : ''}`;
  else if (s.kind === 'close') h += `<h3>Fill next: ${esc(s.brand)}</h3><p>${esc(s.brand)} and ${esc(s.other)} are too close to call. More ${esc(s.brand)} tanks will settle it.</p>`;
  else h += `<h3>Enough data</h3><p>${esc(s.brand)} is clearly ahead. Fill it with confidence, or keep logging other brands to stay up to date.</p>`;
  h += '<p class="small">Always fill to full (nozzle click-off) so each tank can be measured.</p>';
  if (s && s.kind !== 'settled') h += `<button class="textbutton" type="button" data-skip="${esc(s.brand)}">Skip ${esc(s.brand)} (not near me)</button>`;
  if (settings.skip.length) h += `<button class="textbutton" type="button" data-unskip>Show ${settings.skip.length} skipped brand${settings.skip.length === 1 ? '' : 's'}</button>`;
  $('next').innerHTML = h;
}

function renderInsight(c) {
  const unit = c.hi ? 'km/L' : 'RM/km', f = v => number(v, c.hi ? 1 : 3); let h;
  if (!records.length) h = '<h3>Meet your car’s<br>favourite fuel.</h3><p>Fill to full, log the odometer, and repeat with different brands. We’ll work out which one takes you furthest.</p><p class="small">Your first insight is a couple of full tanks away.</p>';
  else if (!c.leader) h = `<h3>Still collecting<br>data.</h3><p><b>${A.tanks.filter(t => t.counted).length}</b> tank${A.tanks.filter(t => t.counted).length === 1 ? '' : 's'} measured so far.</p><p>A brand is ranked once it has ${MIN_TANKS} tanks, and two brands must get there before a winner is named.</p><p class="small">“Fill next” shows which brand needs data.</p>`;
  else {
    const L = c.leader, S = c.second;
    h = `<h3>${esc(L.brand)}<br>${c.clear ? 'takes the lead.' : 'is slightly ahead.'}</h3><p><b>${f(L.value)} ${unit}</b> across ${L.n} tanks (range ${f(L.min)}–${f(L.max)}).</p><p>${c.clear ? `About ${number(c.gap, 1)}% ${c.hi ? 'further per litre' : 'cheaper per km'} than ${esc(S.brand)}.` : `Too close to call against ${esc(S.brand)}. More tanks will settle it.`}</p><p class="small">Routes, traffic and driving style also affect your results.</p>`;
  }
  $('insight').innerHTML = h;
}

function render() {
  A = analyse();
  const c = compare(), unit = c.hi ? 'km/L' : 'RM/km', fmt = v => number(v, c.hi ? 1 : 3);
  $('grade-filter').value = settings.grade; $('metric-filter').value = settings.metric;
  $('strict-toggle').textContent = 'Clean tanks only: ' + (settings.strict ? 'On' : 'Off');

  /* Stats */
  const valid = A.tanks.filter(t => t.valid), gc = A.tanks.filter(t => t.counted && t.start.grade === settings.grade);
  const km = sum(valid, 'km'), gkm = sum(gc, 'km'), glit = sum(gc, 'litres');
  let months = [...new Set([thisMonth(), ...records.map(r => r.date.slice(0, 7))])].sort().reverse();
  if (month !== 'all' && !months.includes(month)) month = thisMonth();
  $('month-filter').innerHTML = months.map(m => `<option value="${m}"${m === month ? ' selected' : ''}>${monthName(m, true)}</option>`).join('') + `<option value="all"${month === 'all' ? ' selected' : ''}>All time</option>`;
  const mrec = month === 'all' ? records : records.filter(r => r.date.slice(0, 7) === month), mlabel = monthName(month), mcost = mrec.filter(r => r.cost !== null).length;
  $('stats').innerHTML = [
    ['Total distance', number(km, 0), 'km', 'Across ' + valid.length + ' measured tank' + (valid.length === 1 ? '' : 's'), '↗'],
    ['Average efficiency', glit ? number(gkm / glit) : '—', 'km/L', settings.grade + ' · ' + gc.length + ' counted tank' + (gc.length === 1 ? '' : 's'), '◉'],
    ['Fuel logged · ' + mlabel, number(sum(mrec, 'litres')), 'L', mrec.length + ' fill-up' + (mrec.length === 1 ? '' : 's') + (month === 'all' ? ' recorded' : ' in ' + mlabel), '♧'],
    ['Fuel spend · ' + mlabel, number(sum(mrec, 'cost'), 2), 'RM', mcost ? 'From ' + mcost + ' record' + (mcost === 1 ? '' : 's') + ' with a cost' : 'No costs logged', '◷']
  ].map(([label, v, u, note, icon]) => `<div class="stat"><span class="stat-label">${label}</span><span class="stat-icon">${icon}</span><div class="stat-value">${v}<span>${u}</span></div><small>${note}</small></div>`).join('');

  /* Brand comparison */
  const best = c.list.length ? (c.hi ? Math.max(...c.list.map(a => a.value)) : Math.min(...c.list.map(a => a.value))) : 1;
  const width = a => Math.max(4, (c.hi ? a.value / best : best / a.value) * 100);
  $('chart').innerHTML = c.list.length ? c.list.map(a => `<div class="barrow${a.n < MIN_TANKS ? ' thin' : ''}"><span>${esc(a.brand)}<br><small>${a.n < MIN_TANKS ? a.n + ' of ' + MIN_TANKS + ' tanks' : a.n + ' tanks'}</small></span><div class="bartrack"><div class="bar ${a === c.leader ? 'best' : ''}" style="width:${width(a)}%;background:${a === c.leader ? '#317753' : colors[a.brand] || '#9bb49a'}"></div></div><b>${fmt(a.value)} <small>${unit}</small><small class="rng">${fmt(a.min)}–${fmt(a.max)}</small></b></div>`).join('')
    : `<div class="chartempty"><b>${records.length ? 'Your first tanks are being measured.' : 'Your next discovery starts here.'}</b><span>${records.length ? 'Fill to full again to finish a tank. Each full-to-full tank adds one result.' : 'Log a full fill-up with your odometer, then fill to full again to measure a tank.'}</span>${records.length ? '' : '<button class="textbutton" id="load-demo">Explore with sample data</button>'}</div>`;
  renderInsight(c);
  renderNext();

  /* Tank in progress */
  const o = A.open;
  $('current').innerHTML = o ? `<div class="tank"><div><b>${esc(o.start.brand)} · ${esc(o.start.grade)}</b><p>Full tank at ${number(o.start.odo, 0)} km · ${esc(o.start.date)}${o.litres ? ' · +' + number(o.litres) + ' L top-ups' : ''}</p>${o.mixed ? '<p>Top-ups of another brand: this tank won’t be counted.</p>' : ''}</div><button class="finish" type="button" data-finish>Finish tank</button></div>`
    : '<div class="empty-state">No tank being measured. Log a full fill-up to start one.</div>';

  /* History */
  const tankOf = new Map(); A.tanks.forEach(t => tankOf.set(t.start.id, t)); if (o) tankOf.set(o.start.id, o);
  let sorted = [...records].sort((a, b) => byOdo(b, a)); if (page === 'dashboard') sorted = sorted.slice(0, 5);
  $('records').innerHTML = sorted.map(r => {
    const t = tankOf.get(r.id); let dist = '—', eff = '—', chip = r.full ? 'Full tank' : 'Top-up', cls = '';
    if (t) {
      if (t.open) { chip = 'Measuring'; cls = 'open' }
      else if (!t.valid) { chip = 'Check odometer'; cls = 'warn' }
      else {
        dist = number(t.km, 0) + ' km'; eff = number(t.eff) + ' km/L';
        if (t.mixed) { chip = 'Mixed fuel · skipped'; cls = 'warn' }
        else if (settings.strict && !t.clean) { chip = 'Brand switch · skipped'; cls = 'warn' }
        else chip = 'Counted';
      }
    }
    return `<tr><td data-label="Date">${new Date(r.date + 'T12:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}</td><td data-label="Petrol brand"><span class="brandmark" style="color:${colors[r.brand] || '#236b49'}">${esc(r.brand.charAt(0))}</span><b>${esc(r.brand)}</b><br><small>${esc(r.grade)} · ${number(r.odo, 0)} km</small></td><td data-label="Fuel">${number(r.litres)} L</td><td data-label="Tank distance">${dist}</td><td data-label="Tank efficiency"><b>${eff}</b></td><td data-label="Cost">${r.cost === null ? '—' : 'RM ' + number(r.cost, 2)}</td><td data-label="Status / actions"><span class="status ${cls}">${chip}</span><button class="rowaction" data-edit="${esc(r.id)}">Edit</button><button class="rowaction" data-delete="${esc(r.id)}" aria-label="Delete record">Delete</button></td></tr>`;
  }).join('');
  $('empty').innerHTML = records.length ? '' : '<div class="empty-state"><h3>A fresh start for every fill-up.</h3><p>Fill to full, then log the brand, litres, cost and odometer. Your next full fill-up measures the tank.</p><button class="primary" id="empty-add">＋ Log your first fill-up</button></div>';

  /* Banners and page chrome */
  $('demo-banner').hidden = !demo;
  $('demo-banner').innerHTML = 'You’re exploring sample data. <button class="textbutton" id="leave-demo">Return to my records</button>';
  const lg = legacy().length, showLg = lg && !settings.legacyDismissed && !demo;
  $('legacy-banner').hidden = !showLg;
  $('legacy-banner').innerHTML = showLg ? `${lg} older fill-up${lg === 1 ? '' : 's'} from the previous version ${lg === 1 ? 'is' : 'are'} kept in your backup but not used, because ${lg === 1 ? 'it has' : 'they have'} no odometer reading. <button class="textbutton" id="legacy-dismiss">Dismiss</button>` : '';
  $('dashboard').hidden = page !== 'dashboard';
  $('history-title').textContent = page === 'dashboard' ? 'Recent fill-ups' : 'All fill-ups';
  $('viewall').hidden = page !== 'dashboard';
  $('page-title').innerHTML = page === 'dashboard' ? 'Your fuel, at a glance<span>.</span>' : 'Your fuel history<span>.</span>';
  document.querySelectorAll('.nav').forEach(n => { const active = n.dataset.page === page; n.classList.toggle('active', active); if (active) n.setAttribute('aria-current', 'page'); else n.removeAttribute('aria-current') });
}

/* ---------- Fill-up form ---------- */
function showFields() { $('custom-label').hidden = $('brand').value !== 'Other'; $('custom').required = $('brand').value === 'Other' }

function updatePreview() {
  const el = $('fill-preview');
  if ($('record-id').value) { el.hidden = true; return }
  const odo = Number($('odo').value), lit = Number($('litres').value), full = $('full').value === 'yes', o = A.open, lines = [];
  if (!full) lines.push('A top-up doesn’t end the tank. Fill to full next time to measure it.');
  else if (!o) lines.push('This full fill-up starts measuring your first tank. Your next full fill-up finishes it.');
  else if (!(odo > 0)) lines.push(`Enter the odometer to finish your ${esc(o.start.brand)} tank.`);
  else if (odo > o.start.odo) {
    const k = odo - o.start.odo, l = o.litres + (lit > 0 ? lit : 0);
    lines.push(`Finishes your ${esc(o.start.brand)} tank: <b>${number(k, 0)} km</b> driven${lit > 0 ? ` · about <b>${number(k / l)} km/L</b>` : ''}.`);
  } else lines.push(`Odometer should be above ${number(o.start.odo, 0)} km, where your open tank started.`);
  const s = suggestion(); if (s && s.kind !== 'settled') lines.push(`Suggested brand: ${esc(s.brand)}.`);
  el.innerHTML = lines.join('<br>'); el.hidden = false;
}

function openForm(id) {
  if (demo) { toast('Return to your records to add or edit fill-ups.'); return }
  const r = records.find(x => x.id === id), lastFill = A.fills[A.fills.length - 1], s = suggestion();
  $('record-form').reset();
  $('record-id').value = r?.id || '';
  $('modal-title').textContent = r ? 'Edit fill-up' : 'Fill up & finish tank';
  $('date').value = r?.date || today(); $('date').max = today();
  $('odo').value = r?.odo ?? '';
  const b = r ? r.brand : (s && s.kind !== 'settled' ? s.brand : lastFill?.brand) || BRANDS[0];
  $('brand').value = BRANDS.includes(b) ? b : 'Other'; $('custom').value = BRANDS.includes(b) ? '' : b;
  $('grade').value = r?.grade || lastFill?.grade || settings.grade;
  $('litres').value = r?.litres ?? ''; $('cost').value = r?.cost ?? '';
  $('full').value = r ? (r.full ? 'yes' : 'no') : 'yes';
  $('notes').value = r?.notes || '';
  $('form-error').textContent = '';
  showFields(); updatePreview(); $('modal').showModal();
}

$('record-form').addEventListener('submit', e => {
  e.preventDefault();
  const id = $('record-id').value, old = records.find(x => x.id === id);
  const r = {
    id: id || uid(), date: $('date').value, ts: old?.ts ?? Date.now(),
    brand: $('brand').value === 'Other' ? $('custom').value.trim() : $('brand').value, grade: $('grade').value,
    odo: Number($('odo').value), litres: Number($('litres').value), cost: $('cost').value === '' ? null : Number($('cost').value),
    full: $('full').value === 'yes', notes: $('notes').value.trim()
  };
  const fail = m => { $('form-error').textContent = m };
  if (!r.brand || !r.date) return fail('Please enter a date and petrol brand.');
  if (!Number.isFinite(r.odo) || r.odo <= 0) return fail('Please enter the odometer reading.');
  if (!Number.isFinite(r.litres) || r.litres <= 0) return fail('Please enter the litres filled.');
  if (r.cost === null || !Number.isFinite(r.cost) || r.cost < 0) return fail('Please enter the total cost so RM per km can be worked out.');
  const others = records.filter(x => x.id !== r.id);
  const before = others.filter(x => x.date <= r.date).reduce((m, x) => !m || x.odo > m.odo ? x : m, null);
  const after = others.filter(x => x.date > r.date).reduce((m, x) => !m || x.odo < m.odo ? x : m, null);
  if (before && r.odo <= before.odo) return fail(`Odometer must be above ${number(before.odo, 0)} km (your fill-up on ${before.date}).`);
  if (after && r.odo >= after.odo) return fail(`Odometer must be below ${number(after.odo, 0)} km (your fill-up on ${after.date}).`);
  const i = records.findIndex(x => x.id === r.id);
  if (i < 0) records.push(r); else records[i] = r;
  save(); $('modal').close(); render(); toast('Fill-up saved');
});

/* ---------- Events ---------- */
$('brand').onchange = () => { showFields(); updatePreview() };
['odo', 'litres'].forEach(k => $(k).addEventListener('input', updatePreview));
$('full').onchange = updatePreview;
$('close').onclick = () => $('modal').close();
$('add').onclick = () => openForm();
$('nav-add').onclick = () => openForm();
$('grade-filter').onchange = e => { settings.grade = e.target.value; saveSettings(); render() };
$('metric-filter').onchange = e => { settings.metric = e.target.value; saveSettings(); render() };
$('month-filter').onchange = e => { month = e.target.value; render() };
$('viewall').onclick = () => { page = 'history'; render() };

document.addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.page) { page = t.dataset.page; render(); return }
  if (t.dataset.edit) { openForm(t.dataset.edit); return }
  if (t.hasAttribute('data-finish')) { openForm(); return }
  if (t.dataset.delete) {
    if (demo) { toast('Sample records are read-only.'); return }
    if (confirm('Delete this fill-up? Tank results around it will be recalculated.')) { records = records.filter(r => r.id !== t.dataset.delete); save(); render(); toast('Record deleted') }
    return;
  }
  if (t.dataset.skip) { settings.skip.push(t.dataset.skip); saveSettings(); render(); return }
  if (t.hasAttribute('data-unskip')) { settings.skip = []; saveSettings(); render(); return }
  if (t.id === 'strict-toggle') { settings.strict = !settings.strict; saveSettings(); render(); return }
  if (t.id === 'load-demo') loadDemo();
  if (t.id === 'leave-demo') { demo = false; records = readRecords(); render() }
  if (t.id === 'empty-add') openForm();
  if (t.id === 'legacy-dismiss') { settings.legacyDismissed = true; saveSettings(); render() }
});

function loadDemo() {
  if (records.length) { toast('Sample data is available when your tracker is empty.'); return }
  const plan = [['Petronas', 12.4], ['Shell', 12.9], ['Caltex', 11.8], ['Petron', 12.3], ['Petronas', 12.1], ['Shell', 13.1], ['Caltex', 12.0], ['Petron', 12.5], ['Petronas', 12.6], ['Shell', 12.7], ['Caltex', 12.2], ['Petron', 12.0]];
  const burn = [34.5, 36.2, 33.8, 35.1, 34.9, 35.6, 34.2, 36.0, 35.3, 34.7, 35.8, 34.4];
  let odo = 40000; const out = [];
  for (let k = 0; k <= plan.length; k++) {
    const litres = k === 0 ? 38 : burn[k - 1], d = new Date(); d.setDate(d.getDate() - (plan.length - k) * 6);
    out.push({ id: 'sample-' + k, date: d.toLocaleDateString('en-CA'), ts: d.getTime(), brand: k < plan.length ? plan[k][0] : 'Petronas', grade: 'RON 95', odo: Math.round(odo), litres, cost: Math.round(litres * 2.05 * 100) / 100, full: true, notes: '' });
    if (k < plan.length) odo += plan[k][1] * burn[k];
  }
  demo = true; records = out; render();
}

/* ---------- Backup ---------- */
$('export').onclick = () => {
  if (demo) { toast('Return to your records to export your data.'); return }
  const blob = new Blob([JSON.stringify({ app: 'fuelwise', version: 2, records, legacy: legacy() }, null, 2)], { type: 'application/json' }), url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = 'fuelwise-backup-' + new Date().toISOString().slice(0, 10) + '.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
};
$('import').onclick = () => { if (demo) { toast('Return to your records before importing.'); return } $('file').click() };
function mergeLegacy(arr) {
  if (arr.length > 5000 || !arr.every(r => r && typeof r === 'object' && typeof r.id === 'string')) throw Error();
  const have = legacy(), ids = new Set(have.map(r => r.id)), add = arr.filter(r => { if (ids.has(r.id)) return false; ids.add(r.id); return true });
  saveLegacy([...have, ...add]); return add.length;
}
$('file').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    if (f.size > 5e6) throw Error();
    const data = JSON.parse(await f.text());
    if (data.app !== 'fuelwise' || !Array.isArray(data.records) || ![1, 2].includes(data.version)) throw Error();
    let added = 0, old = 0;
    if (data.version === 2) {
      const incoming = data.records.map(r => { if (!validRec(r)) throw Error(); return normalise(r) });
      const ids = new Set(records.map(r => r.id)), fresh = incoming.filter(r => { if (ids.has(r.id)) return false; ids.add(r.id); return true });
      records.push(...fresh); added = fresh.length; save();
    } else old += mergeLegacy(data.records);
    if (Array.isArray(data.legacy)) old += mergeLegacy(data.legacy);
    render(); toast(added + ' records imported' + (old ? ' · ' + old + ' older (no odometer) kept aside' : ''));
  } catch { toast('Invalid backup. Choose a valid Fuelwise JSON export.') }
  e.target.value = '';
};

render();
