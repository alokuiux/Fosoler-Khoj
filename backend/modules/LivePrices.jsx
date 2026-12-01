// LivePrices.jsx — Real-time market prices (additive to the Market Prices module; nothing in MarketPrices.jsx is changed).
//
//  • 10 major agricultural markets + 5 super shops, 8 products, three price levels (Farmer Direct / Wholesale / Retail).
//  • LIVE data comes from an external price provider that YOU configure in backend/.env (LIVE_PRICES_URL, LIVE_PRICES_API_KEY).
//    The key stays on the server; the browser only ever talks to /api/prices/live.
//  • When the provider is not configured, is down, or sends nothing usable, the latest Admin-updated (verified) prices are shown instead.
//    Every row says where it came from (live / admin / sample) and the exact date and time it was last updated.
//
// Routes: GET  /api/prices/live[?refresh=1]      any logged-in user
//         POST /api/prices/live/verified         admin only — publish verified prices (single object or { updates: [...] })
const { fail, db, auth, allow, wrap } = require('./common.js');

const T = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
const tables = [
  `CREATE TABLE IF NOT EXISTS live_price_updates (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    outlet_key VARCHAR(40) NOT NULL,
    product VARCHAR(80) NOT NULL,
    unit VARCHAR(20) NOT NULL DEFAULT 'kg',
    farmer_price DECIMAL(12,2) NULL,
    wholesale_price DECIMAL(12,2) NULL,
    retail_price DECIMAL(12,2) NULL,
    source VARCHAR(20) NOT NULL DEFAULT 'admin',
    updated_by INT UNSIGNED NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    INDEX idx_lpu_outlet_product (outlet_key, product, updated_at),
    CONSTRAINT fk_lpu_user FOREIGN KEY (updated_by) REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL
  ) ${T}`,
];

/* ───────── catalogue ───────── */
const MARKETS = [
  { key: 'karwan', type: 'market', name: { en: 'Karwan Bazar', bn: 'কারওয়ান বাজার' }, area: { en: 'Tejgaon', bn: 'তেজগাঁও' }, district: { en: 'Dhaka', bn: 'ঢাকা' }, factor: 1.0 },
  { key: 'shyam', type: 'market', name: { en: 'Shyambazar', bn: 'শ্যামবাজার' }, area: { en: 'Sutrapur (Old Dhaka)', bn: 'সূত্রাপুর (পুরান ঢাকা)' }, district: { en: 'Dhaka', bn: 'ঢাকা' }, factor: 0.98 },
  { key: 'khatunganj', type: 'market', name: { en: 'Khatunganj', bn: 'খাতুনগঞ্জ' }, area: { en: 'Kotwali', bn: 'কোতোয়ালী' }, district: { en: 'Chattogram', bn: 'চট্টগ্রাম' }, factor: 1.03 },
  { key: 'reazuddin', type: 'market', name: { en: 'Reazuddin Bazar', bn: 'রিয়াজউদ্দিন বাজার' }, area: { en: 'Kotwali', bn: 'কোতোয়ালী' }, district: { en: 'Chattogram', bn: 'চট্টগ্রাম' }, factor: 1.04 },
  { key: 'shaheb', type: 'market', name: { en: 'Shaheb Bazar', bn: 'সাহেব বাজার' }, area: { en: 'Boalia', bn: 'বোয়ালিয়া' }, district: { en: 'Rajshahi', bn: 'রাজশাহী' }, factor: 0.96 },
  { key: 'kazir', type: 'market', name: { en: 'Kazir Bazar', bn: 'কাজীর বাজার' }, area: { en: 'Sylhet Sadar', bn: 'সিলেট সদর' }, district: { en: 'Sylhet', bn: 'সিলেট' }, factor: 1.06 },
  { key: 'khulna', type: 'market', name: { en: 'Khulna Boro Bazar', bn: 'খুলনা বড় বাজার' }, area: { en: 'Khulna Sadar', bn: 'খুলনা সদর' }, district: { en: 'Khulna', bn: 'খুলনা' }, factor: 0.97 },
  { key: 'chowmatha', type: 'market', name: { en: 'Chowmatha Bazar', bn: 'চৌমাথা বাজার' }, area: { en: 'Barishal Sadar', bn: 'বরিশাল সদর' }, district: { en: 'Barishal', bn: 'বরিশাল' }, factor: 1.02 },
  { key: 'tajhat', type: 'market', name: { en: 'Tajhat Bazar', bn: 'তাজহাট বাজার' }, area: { en: 'Rangpur Sadar', bn: 'রংপুর সদর' }, district: { en: 'Rangpur', bn: 'রংপুর' }, factor: 0.94 },
  { key: 'churamankati', type: 'market', name: { en: 'Churamankati Bazar', bn: 'চুড়ামনকাটি বাজার' }, area: { en: 'Jashore Sadar', bn: 'যশোর সদর' }, district: { en: 'Jashore', bn: 'যশোর' }, factor: 0.93 },
];
const SHOPS = [
  { key: 'agora', type: 'shop', name: { en: 'Agora', bn: 'আগোরা' }, area: { en: 'Dhaka outlets', bn: 'ঢাকার আউটলেট' }, district: { en: 'Dhaka', bn: 'ঢাকা' }, factor: 1.0 },
  { key: 'shwapno', type: 'shop', name: { en: 'Shwapno', bn: 'স্বপ্ন' }, area: { en: 'Dhaka outlets', bn: 'ঢাকার আউটলেট' }, district: { en: 'Dhaka', bn: 'ঢাকা' }, factor: 0.97 },
  { key: 'meenabazar', type: 'shop', name: { en: 'Meena Bazar', bn: 'মীনা বাজার' }, area: { en: 'Dhaka outlets', bn: 'ঢাকার আউটলেট' }, district: { en: 'Dhaka', bn: 'ঢাকা' }, factor: 1.03 },
  { key: 'unimart', type: 'shop', name: { en: 'Unimart', bn: 'ইউনিমার্ট' }, area: { en: 'Gulshan, Dhaka', bn: 'গুলশান, ঢাকা' }, district: { en: 'Dhaka', bn: 'ঢাকা' }, factor: 1.08 },
  { key: 'princebazar', type: 'shop', name: { en: 'Prince Bazar', bn: 'প্রিন্স বাজার' }, area: { en: 'Dhaka outlets', bn: 'ঢাকার আউটলেট' }, district: { en: 'Dhaka', bn: 'ঢাকা' }, factor: 0.99 },
];
const OUTLETS = [...MARKETS, ...SHOPS];
// base = typical wholesale price (BDT per kg); the same crops the Market Prices page already tracks
const PRODUCTS = [
  { key: 'rice', name: { en: 'Rice', bn: 'চাল' }, unit: 'kg', base: 54 }, { key: 'wheat', name: { en: 'Wheat', bn: 'গম' }, unit: 'kg', base: 46 },
  { key: 'potato', name: { en: 'Potato', bn: 'আলু' }, unit: 'kg', base: 32 }, { key: 'onion', name: { en: 'Onion', bn: 'পেঁয়াজ' }, unit: 'kg', base: 62 },
  { key: 'tomato', name: { en: 'Tomato', bn: 'টমেটো' }, unit: 'kg', base: 48 }, { key: 'brinjal', name: { en: 'Brinjal', bn: 'বেগুন' }, unit: 'kg', base: 44 },
  { key: 'green-chilli', name: { en: 'Green chilli', bn: 'কাঁচা মরিচ' }, unit: 'kg', base: 110 }, { key: 'mustard', name: { en: 'Mustard', bn: 'সরিষা' }, unit: 'kg', base: 92 },
];
const TIERS = ['farmer', 'wholesale', 'retail'];
const SAMPLE = 'sample';
const norm = (s) => String(s == null ? '' : s).trim().toLowerCase().replace(/\s+/g, ' ');
const outletOf = (v) => { const n = norm(v); return OUTLETS.find((o) => o.key === n || norm(o.name.en) === n || norm(o.name.bn) === n) || null; };
const productOf = (v) => { const n = norm(v); return PRODUCTS.find((p) => p.key === n || norm(p.name.en) === n || norm(p.name.bn) === n || p.key.replace(/-/g, ' ') === n) || null; };
const r2 = (x) => Math.round(Number(x) * 100) / 100;
const price = (v) => { const n = Number(v); return v !== '' && v != null && Number.isFinite(n) && n > 0 && n <= 10000000 ? r2(n) : null; };
const iso = (d) => (d ? new Date(d).toISOString() : null);

/* ───────── baseline (sample) prices: used only until an admin publishes verified ones ───────── */
function baseline(outlet, product) {
  const wholesale = product.base * outlet.factor;
  return outlet.type === 'shop' ? { farmer: null, wholesale: null, retail: r2(wholesale * 1.24) } : { farmer: r2(wholesale * 0.86), wholesale: r2(wholesale), retail: r2(wholesale * 1.14) };
}
function sampleRows(now = Date.now()) {
  const rows = [];
  OUTLETS.forEach((o, oi) => PRODUCTS.forEach((p, pi) => {
    const cur = baseline(o, p), w = Math.sin(oi * 1.7 + pi * 2.3) * 0.04; // deterministic ±4 % move versus the previous record
    const prev = Object.fromEntries(TIERS.map((t) => [t, cur[t] == null ? null : r2(cur[t] / (1 + w))]));
    rows.push([o.key, p.name.en, p.unit, prev.farmer, prev.wholesale, prev.retail, SAMPLE, null, new Date(now - 864e5)]);
    rows.push([o.key, p.name.en, p.unit, cur.farmer, cur.wholesale, cur.retail, SAMPLE, null, new Date(now)]);
  }));
  return rows;
}
const COLS = 'INSERT INTO live_price_updates(outlet_key,product,unit,farmer_price,wholesale_price,retail_price,source,updated_by,updated_at)';
const INSERT = COLS + ' VALUES ?'; // for pool.query (seed)
const INSERT_ONE = COLS + ' VALUES (?,?,?,?,?,?,?,?,?)'; // for db.run
async function seed(pool) {
  const [r] = await pool.query('SELECT COUNT(*) AS n FROM live_price_updates');
  if (Number(r[0]?.n || 0) > 0) return;
  const rows = sampleRows();
  await pool.query(INSERT, [rows]);
  console.log(`Seeded ${rows.length} sample real-time-price records (replace them from Market Prices → Real-Time Prices → Update verified prices)`);
}

/* ───────── live provider (server side only) ───────── */
const cfg = () => ({
  url: (process.env.LIVE_PRICES_URL || '').trim(),
  key: (process.env.LIVE_PRICES_API_KEY || '').trim(),
  header: (process.env.LIVE_PRICES_API_KEY_HEADER || 'Authorization').trim(),
  timeout: Number(process.env.LIVE_PRICES_TIMEOUT_MS) || 8000,
  cacheMs: (Number(process.env.LIVE_PRICES_CACHE_SECONDS) || 60) * 1000,
  maxAgeMs: (Number(process.env.LIVE_PRICES_MAX_AGE_HOURS) || 72) * 3600e3,
});

/* Turns the provider JSON into Map("outletKey|productKey" → record). Throws when nothing usable is inside. */
function parseLive(json, now = Date.now(), maxAgeMs = 72 * 3600e3) {
  const list = Array.isArray(json) ? json : json && json.prices;
  if (!Array.isArray(list)) throw new Error('unexpected live response');
  const top = Date.parse(json && json.updated_at);
  const map = new Map();
  for (const r of list.slice(0, 5000)) {
    if (!r || typeof r !== 'object') continue;
    const o = outletOf(r.outlet ?? r.market ?? r.shop), p = productOf(r.product ?? r.crop);
    if (!o || !p) continue;
    const pick = (src, t) => price(src && (src[t] ?? src[t + '_price']));
    const prices = Object.fromEntries(TIERS.map((t) => [t, o.type === 'shop' && t !== 'retail' ? null : pick(r, t)]));
    if (!TIERS.some((t) => prices[t] != null)) continue;
    const previous = Object.fromEntries(TIERS.map((t) => [t, o.type === 'shop' && t !== 'retail' ? null : pick(r.previous, t)]));
    let t = Date.parse(r.updated_at); if (!Number.isFinite(t)) t = top;
    const stamped = Number.isFinite(t) && t <= now + 5 * 60e3;
    const at = stamped ? t : now;
    if (stamped && now - at > maxAgeMs) continue; // too old to call "live"
    map.set(o.key + '|' + p.key, { prices, previous, updated_at: new Date(at).toISOString(), time_from: stamped ? 'provider' : 'fetched' });
  }
  if (!map.size) throw new Error('live response had no usable prices');
  return map;
}

let cache = { at: 0, ok: false, map: null, error: null, fetchedAt: null };
async function getLive({ force = false, now = Date.now() } = {}) {
  const c = cfg();
  if (!c.url) return { configured: false, ok: false, map: null, error: null, fetchedAt: null };
  const age = now - cache.at;
  const ttl = cache.ok ? c.cacheMs : Math.min(c.cacheMs, 15000); // a failure is remembered briefly so a dead provider is not hammered
  if (cache.at && (force ? age < 5000 : age < ttl)) return { configured: true, ...cache, cached: true };
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), c.timeout);
  try {
    const headers = { accept: 'application/json' };
    if (c.key) headers[c.header] = c.header.toLowerCase() === 'authorization' && !/^(bearer|basic)\s/i.test(c.key) ? 'Bearer ' + c.key : c.key;
    const r = await fetch(c.url, { headers, signal: ctl.signal });
    if (!r.ok) throw new Error('provider http ' + r.status);
    const text = await r.text(); if (text.length > 5e6) throw new Error('provider response too large');
    cache = { at: Date.now(), ok: true, map: parseLive(JSON.parse(text), Date.now(), c.maxAgeMs), error: null, fetchedAt: new Date().toISOString() };
  } catch (e) {
    console.warn('Live price provider unavailable, showing verified prices:', e.message);
    cache = { at: Date.now(), ok: false, map: null, error: e.name === 'AbortError' ? 'timeout' : 'unavailable', fetchedAt: null };
  } finally { clearTimeout(timer); }
  return { configured: true, ...cache, cached: false };
}

/* ───────── merge live + verified into what the page shows ───────── */
const change = (cur, prev) => (cur == null || prev == null ? null : { abs: r2(cur - prev), pct: prev ? r2(((cur - prev) / prev) * 100) : null });

// verified: Map("outletKey|productKey" → [latest, previous]) of { prices, updated_at, source }; live: Map or null
function buildView(verified, live) {
  let liveRows = 0, total = 0, latest = '';
  const build = (o) => ({
    ...o, items: PRODUCTS.map((p) => {
      total++;
      const k = o.key + '|' + p.key, [v, vPrev] = verified.get(k) || [], l = live && live.get(k);
      const prices = {}, chg = {}; let at = v ? v.updated_at : null, source = v ? v.source : null, partial = false, basis = 'previous';
      for (const t of TIERS) {
        if (o.type === 'shop' && t !== 'retail') { prices[t] = null; chg[t] = null; continue; }
        if (l && l.prices[t] != null) { prices[t] = l.prices[t]; chg[t] = change(l.prices[t], l.previous[t] != null ? l.previous[t] : v && v.prices[t]); }
        else { prices[t] = v ? v.prices[t] : null; chg[t] = v && vPrev ? change(v.prices[t], vPrev.prices[t]) : null; if (l) partial = true; }
      }
      if (l) { liveRows++; at = l.updated_at; source = 'live'; basis = TIERS.some((t) => l.previous[t] != null) ? 'previous' : 'last_verified'; }
      if (at && at > latest) latest = at;
      return { product: p.key, name: p.name, unit: p.unit, prices, change: chg, updated_at: at, source, partial, change_basis: basis, time_from: l ? l.time_from : 'admin' };
    }),
  });
  const markets = MARKETS.map(build), shops = SHOPS.map(build);
  return { markets, shops, products: PRODUCTS.map((p) => ({ key: p.key, name: p.name, unit: p.unit })), liveRows, totalRows: total, lastUpdated: latest || null,
    hasSample: [...markets, ...shops].some((o) => o.items.some((i) => i.source === SAMPLE)) };
}

async function loadVerified() {
  const rows = await db.all(`SELECT outlet_key, product, farmer_price, wholesale_price, retail_price, source, updated_at FROM live_price_updates ORDER BY updated_at DESC, id DESC LIMIT 20000`);
  const map = new Map();
  for (const r of rows) {
    const p = productOf(r.product); if (!p || !outletOf(r.outlet_key)) continue;
    const k = outletOf(r.outlet_key).key + '|' + p.key; const a = map.get(k) || [];
    if (a.length < 2) { a.push({ prices: { farmer: r.farmer_price == null ? null : Number(r.farmer_price), wholesale: r.wholesale_price == null ? null : Number(r.wholesale_price), retail: r.retail_price == null ? null : Number(r.retail_price) }, updated_at: iso(r.updated_at), source: r.source }); map.set(k, a); }
  }
  return map;
}

function readUpdate(b) {
  b = b || {};
  const o = outletOf(b.outlet), p = productOf(b.product);
  if (!o) return { error: 'Choose one of the listed markets or super shops.' };
  if (!p) return { error: 'Choose one of the listed products.' };
  const farmer = price(b.farmer), wholesale = price(b.wholesale), retail = price(b.retail);
  if (o.type === 'shop') { if (retail == null) return { error: 'Enter the shop’s retail price (more than 0).' }; return { values: [o.key, p.name.en, p.unit, null, null, retail] }; }
  if (farmer == null || wholesale == null || retail == null) return { error: 'Enter Farmer Direct, Wholesale and Retail prices (each more than 0).' };
  return { values: [o.key, p.name.en, p.unit, farmer, wholesale, retail] };
}

module.exports = function mountLivePrices(app) {
  app.get('/api/prices/live', auth, wrap(async (req, res) => {
    const force = req.query.refresh === '1';
    const [verified, live] = await Promise.all([loadVerified(), getLive({ force })]);
    const view = buildView(verified, live.ok ? live.map : null);
    const status = !live.configured ? 'not_configured' : live.ok ? (view.liveRows >= view.totalRows ? 'live' : 'mixed') : 'unavailable';
    res.set('Cache-Control', 'no-store');
    res.json({ status, liveConfigured: live.configured, liveAvailable: !!live.ok, checkedAt: new Date().toISOString(), liveFetchedAt: live.fetchedAt || null, liveError: live.error || null,
      liveRows: view.liveRows, totalRows: view.totalRows, lastUpdated: view.lastUpdated, hasSample: view.hasSample, products: view.products, markets: view.markets, shops: view.shops });
  }));

  app.post('/api/prices/live/verified', auth, allow('admin'), wrap(async (req, res) => {
    const list = Array.isArray(req.body && req.body.updates) ? req.body.updates : [req.body];
    if (!list.length || list.length > 200) return fail(res, 400, 'Send between 1 and 200 price updates.');
    const rows = [];
    for (const b of list) { const v = readUpdate(b); if (v.error) return fail(res, 400, v.error); rows.push(v.values); }
    const at = new Date();
    for (const r of rows) await db.run(INSERT_ONE, [...r, 'admin', req.user.id, at]); // db.run uses prepared statements, so one insert per row
    res.status(201).json({ ok: true, saved: rows.length, updated_at: at.toISOString() });
  }));
};

module.exports.tables = tables;
module.exports.seed = seed;
module.exports.sampleRows = sampleRows;
module.exports.parseLive = parseLive;
module.exports.buildView = buildView;
module.exports.getLive = getLive;
module.exports.readUpdate = readUpdate;
module.exports.MARKETS = MARKETS;
module.exports.SHOPS = SHOPS;
module.exports.PRODUCTS = PRODUCTS;
module.exports._resetCache = () => { cache = { at: 0, ok: false, map: null, error: null, fetchedAt: null }; };
