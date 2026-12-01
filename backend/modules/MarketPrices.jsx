// MarketPrices.jsx — Module 3 · Latest crop and market prices for transparent pricing, selling and buying (Zim)
// Admins and experts publish market price records; every logged-in user can read prices, trends and history.
// Also summarises the prices farmers are asking on Fosoler Khoj itself (from the existing `listings` table, read-only).
// Routes: GET /api/prices/latest, /history, /compare (location-wise), /manage, /listings, /crops
//         POST /api/prices, PUT /api/prices/:id, DELETE /api/prices/:id (admin: any record, expert: own records), POST/DELETE /api/prices/sample (admin)
const { fail, db, auth, allow } = require('./common.js');

const T = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
const tables = [
  `CREATE TABLE IF NOT EXISTS market_prices (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    crop_name VARCHAR(120) NOT NULL,
    market_name VARCHAR(160) NOT NULL,
    district VARCHAR(80) NULL,
    price DECIMAL(12,2) NOT NULL,
    available_quantity DECIMAL(14,2) NOT NULL DEFAULT 0,
    unit VARCHAR(20) NOT NULL DEFAULT 'kg',
    price_date DATE NOT NULL,
    source VARCHAR(120) NULL,
    created_by INT UNSIGNED NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    INDEX idx_prices_crop_date (crop_name, price_date),
    INDEX idx_prices_date (price_date),
    CONSTRAINT fk_prices_user FOREIGN KEY (created_by) REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL
  ) ${T}`,
];

const UNITS = ['kg', 'maund', 'piece', 'dozen', 'liter'];
const DEMO_QUANTITY = { Rice: 1240, Wheat: 760, Potato: 1880, Onion: 940, Tomato: 680, Brinjal: 520, 'Green chilli': 310, Mustard: 430 };

const SAMPLE = 'Sample data';
const r2 = (x) => Math.round(Number(x) * 100) / 100;
const isoDay = (d) => d.toISOString().slice(0, 10);

function sampleRows(adminId) {
  const crops = [['Rice', 54], ['Wheat', 46], ['Potato', 32], ['Onion', 62], ['Tomato', 48], ['Brinjal', 44], ['Green chilli', 110], ['Mustard', 92]];
  const markets = [['Karwan Bazar', 'Dhaka', 1], ['Reazuddin Bazar', 'Chattogram', 1.04], ['Shaheb Bazar', 'Rajshahi', 0.96]];
  const out = [];
  for (let d = 119; d >= 0; d--) {
    const date = isoDay(new Date(Date.now() - d * 864e5));
    crops.forEach(([crop, base], ci) => markets.forEach(([market, district, f], mi) => {
      const wave = Math.sin((13 - d) / 2 + ci + mi) * 0.05; // gentle, deterministic movement
      const quantity = r2((DEMO_QUANTITY[crop] || 500) * (0.72 + ((ci * 7 + mi * 11 + (119 - d)) % 19) / 100));
      out.push([crop, market, district, r2(base * f * (1 + wave)), quantity, 'kg', date, SAMPLE, adminId]);
    }));
  }
  return out;
}


/* Shared validation for add + edit. Returns { error } or { values }. */
async function readPrice(b) {
  b = b || {};
  const crop = (b.crop_name || '').trim(), market = (b.market_name || '').trim(), price = Number(b.price), quantity = Number(b.available_quantity || 0);
  if (crop.length < 2) return { error: 'Please enter the crop name.' };
  if (market.length < 2) return { error: 'Please enter the market name.' };
  if (!(price > 0)) return { error: 'Price must be more than 0.' };
  if (quantity < 0 || quantity > 100000000) return { error: 'Available quantity must be between 0 and 100,000,000.' };
  if (price > 10000000) return { error: 'That price looks too high. Please check it.' };
  const unit = UNITS.includes(b.unit) ? b.unit : 'kg';
  const todayDb = (await db.get("SELECT DATE_FORMAT(CURDATE(),'%Y-%m-%d') AS d")).d;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(b.price_date || '') ? b.price_date : todayDb;
  if (date > todayDb) return { error: 'The price date cannot be in the future.' };
  return { values: [crop.slice(0, 120), market.slice(0, 160), (b.district || '').trim().slice(0, 80) || null, price, quantity, unit, date, (b.source || '').trim().slice(0, 120) || null] };
}
const RECORD = "SELECT m.id, m.crop_name, m.market_name, m.district, m.price, m.available_quantity, m.unit, DATE_FORMAT(m.price_date,'%Y-%m-%d') AS price_date, m.source, m.created_by, u.name AS created_by_name, m.created_at FROM market_prices m LEFT JOIN users u ON u.id=m.created_by";
/* Admin may change any record; an expert only the ones they published. */
const canChange = (user, rec) => user.role === 'admin' || (user.role === 'expert' && rec.created_by === user.id);

module.exports = function mountMarketPrices(app) {
  /* Latest price per crop+market (with change versus the previous record) and a per-crop roll-up. */
  app.get('/api/prices/latest', auth, async (req, res) => {
    try {
      const where = ['price_date >= (CURDATE() - INTERVAL 90 DAY)'], args = [];
      const q = (req.query.q || '').trim();
      if (q) { where.push('(crop_name LIKE ? OR market_name LIKE ?)'); args.push(`%${q}%`, `%${q}%`); }
      if ((req.query.district || '').trim()) { where.push('district=?'); args.push(req.query.district.trim()); }
      const rows = await db.all(`SELECT id, crop_name, market_name, district, price, available_quantity, unit, DATE_FORMAT(price_date,'%Y-%m-%d') AS price_date, source
                                 FROM market_prices WHERE ${where.join(' AND ')} ORDER BY price_date DESC, id DESC LIMIT 5000`, args);
      const seen = new Map(); // key -> [latest, previous]
      for (const r of rows) {
        const k = r.crop_name.toLowerCase() + '|' + r.market_name.toLowerCase();
        const a = seen.get(k) || []; if (a.length < 2) { a.push(r); seen.set(k, a); }
      }
      const items = [...seen.values()].map(([l, p]) => ({ ...l, price: Number(l.price), previous: p ? Number(p.price) : null,
        change: p ? r2(l.price - p.price) : null, changePct: p && Number(p.price) ? r2(((l.price - p.price) / p.price) * 100) : null, available_quantity: Number(l.available_quantity || 0) }))
        .sort((a, b) => a.crop_name.localeCompare(b.crop_name) || a.market_name.localeCompare(b.market_name));
      const by = new Map();
      for (const i of items) { const a = by.get(i.crop_name.toLowerCase()) || { crop_name: i.crop_name, unit: i.unit, prices: [], quantities: [], changes: [], date: i.price_date }; a.prices.push(i.price); a.quantities.push(Number(i.available_quantity || 0)); if (i.changePct != null) a.changes.push(i.changePct); if (i.price_date > a.date) a.date = i.price_date; by.set(i.crop_name.toLowerCase(), a); }
      const crops = [...by.values()].map((a) => ({ crop_name: a.crop_name, unit: a.unit, avg: r2(a.prices.reduce((s, x) => s + x, 0) / a.prices.length), min: Math.min(...a.prices), max: Math.max(...a.prices),
        markets: a.prices.length, availableQuantity: r2(a.quantities.reduce((s, x) => s + x, 0)), changePct: a.changes.length ? r2(a.changes.reduce((s, x) => s + x, 0) / a.changes.length) : null, date: a.date }));
      const districts = (await db.all("SELECT DISTINCT district FROM market_prices WHERE district IS NOT NULL AND district<>'' ORDER BY district")).map((r) => r.district);
      const stamp = await db.get('SELECT MAX(created_at) AS t FROM market_prices');
      res.json({ crops, items, districts, updated: items.reduce((m, i) => (i.price_date > m ? i.price_date : m), ''), updatedAt: stamp && stamp.t ? new Date(stamp.t).toISOString() : null, hasSample: items.some((i) => i.source === SAMPLE) });
    } catch (e) { console.error(e); fail(res, 500, 'Could not load market prices.'); }
  });

  app.get('/api/prices/history', auth, async (req, res) => {
    try {
      const crop = (req.query.crop || '').trim();
      if (!crop) return fail(res, 400, 'Choose a crop.');
      const days = Math.min(Math.max(Number(req.query.days) || 30, 7), 180);
      const args = [crop, days]; let market = '';
      if ((req.query.market || '').trim()) { market = ' AND market_name=?'; args.push(req.query.market.trim()); }
      const rows = await db.all(`SELECT DATE_FORMAT(price_date,'%Y-%m-%d') AS d, AVG(price) AS avg, MIN(price) AS min, MAX(price) AS max, COUNT(*) AS n
        FROM market_prices WHERE crop_name=? AND price_date >= (CURDATE() - INTERVAL ? DAY)${market} GROUP BY DATE_FORMAT(price_date,'%Y-%m-%d') ORDER BY d`, args);
      const markets = (await db.all('SELECT DISTINCT market_name FROM market_prices WHERE crop_name=? ORDER BY market_name', [crop])).map((r) => r.market_name);
      res.json({ crop, days, markets, points: rows.map((r) => ({ date: r.d, avg: r2(r.avg), min: Number(r.min), max: Number(r.max), n: Number(r.n) })) });
    } catch (e) { console.error(e); fail(res, 500, 'Could not load the price history.'); }
  });

  /* What farmers are asking on Fosoler Khoj (read-only view of the existing listings). */
  app.get('/api/prices/listings', auth, async (req, res) => {
    try {
      res.json(await db.all("SELECT crop_name, COUNT(*) AS listings, AVG(price) AS avg, MIN(price) AS min, MAX(price) AS max, MAX(unit) AS unit FROM listings WHERE status='available' GROUP BY crop_name ORDER BY listings DESC, crop_name LIMIT 30")
        .then((rows) => rows.map((r) => ({ crop_name: r.crop_name, listings: Number(r.listings), avg: r2(r.avg), min: Number(r.min), max: Number(r.max), unit: r.unit }))));
    } catch (e) { console.error(e); fail(res, 500, 'Could not load listing prices.'); }
  });

  app.get('/api/prices/crops', auth, async (req, res) => {
    try { res.json((await db.all('SELECT DISTINCT crop_name FROM market_prices ORDER BY crop_name')).map((r) => r.crop_name)); }
    catch (e) { console.error(e); fail(res, 500, 'Could not load crops.'); }
  });

  /* Location-wise comparison of one crop: latest price per market, change vs previous record and vs a week ago, district roll-up. */
  app.get('/api/prices/compare', auth, async (req, res) => {
    try {
      const crop = (req.query.crop || '').trim();
      if (!crop) return fail(res, 400, 'Choose a crop.');
      const rows = await db.all(`SELECT market_name, district, price, available_quantity, unit, DATE_FORMAT(price_date,'%Y-%m-%d') AS price_date, price_date AS pd
        FROM market_prices WHERE crop_name=? AND price_date >= (CURDATE() - INTERVAL 120 DAY) ORDER BY price_date DESC, id DESC LIMIT 5000`, [crop]);
      if (!rows.length) return res.json({ crop, unit: 'kg', markets: [], districts: [], avg: null, cheapest: null, priciest: null, spreadPct: null, updated: null });
      const weekAgo = isoDay(new Date(Date.now() - 7 * 864e5));
      const by = new Map();
      for (const r of rows) {
        const k = r.market_name.toLowerCase();
        const m = by.get(k) || { market_name: r.market_name, district: r.district, unit: r.unit, latest: null, previous: null, week: null };
        if (!m.latest) m.latest = r; else if (!m.previous) m.previous = r;
        if (!m.week && r.price_date <= weekAgo) m.week = r;
        by.set(k, m);
      }
      const list = [...by.values()].map((m) => ({
        market_name: m.market_name, district: m.district, unit: m.unit, price: Number(m.latest.price), available_quantity: Number(m.latest.available_quantity || 0), price_date: m.latest.price_date,
        previous: m.previous ? Number(m.previous.price) : null,
        changePct: m.previous && Number(m.previous.price) ? r2(((m.latest.price - m.previous.price) / m.previous.price) * 100) : null,
        weekAgo: m.week ? Number(m.week.price) : null,
        weekChangePct: m.week && Number(m.week.price) ? r2(((m.latest.price - m.week.price) / m.week.price) * 100) : null,
      })).sort((a, b) => a.price - b.price);
      const avg = r2(list.reduce((s, x) => s + x.price, 0) / list.length);
      const markets = list.map((m) => ({ ...m, vsAvgPct: avg ? r2(((m.price - avg) / avg) * 100) : null }));
      const d = new Map();
      for (const m of markets) { const k = m.district || '—'; const a = d.get(k) || { district: k, prices: [] }; a.prices.push(m.price); d.set(k, a); }
      const districts = [...d.values()].map((a) => ({ district: a.district, markets: a.prices.length, avg: r2(a.prices.reduce((s, x) => s + x, 0) / a.prices.length), min: Math.min(...a.prices), max: Math.max(...a.prices) })).sort((a, b) => a.avg - b.avg);
      const lo = markets[0], hi = markets[markets.length - 1];
      res.json({ crop, unit: markets[0].unit, markets, districts, avg, cheapest: lo, priciest: hi, spreadPct: lo.price ? r2(((hi.price - lo.price) / lo.price) * 100) : null, updated: markets.reduce((m, x) => (x.price_date > m ? x.price_date : m), '') });
    } catch (e) { console.error(e); fail(res, 500, 'Could not compare the prices.'); }
  });

  /* Record list for price management: admins see everything, experts see everything but can only change their own. */
  app.get('/api/prices/manage', auth, allow('admin', 'expert'), async (req, res) => {
    try {
      const where = [], args = [];
      const q = (req.query.q || '').trim();
      if (q) { where.push('(m.crop_name LIKE ? OR m.market_name LIKE ? OR m.district LIKE ?)'); args.push(`%${q}%`, `%${q}%`, `%${q}%`); }
      if (req.query.mine === '1') { where.push('m.created_by=?'); args.push(req.user.id); }
      const limit = Math.min(Math.max(Number(req.query.limit) || 50, 10), 200), page = Math.max(Number(req.query.page) || 1, 1);
      const total = await db.get(`SELECT COUNT(*) AS n FROM market_prices m ${where.length ? 'WHERE ' + where.join(' AND ') : ''}`, args);
      const rows = await db.all(`${RECORD} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY m.price_date DESC, m.id DESC LIMIT ${limit} OFFSET ${(page - 1) * limit}`, args);
      res.json({ total: Number(total.n), page, limit, rows: rows.map((r) => ({ ...r, price: Number(r.price), can_change: canChange(req.user, r) })) });
    } catch (e) { console.error(e); fail(res, 500, 'Could not load the price records.'); }
  });

  app.post('/api/prices', auth, allow('admin', 'expert'), async (req, res) => {
    try {
      const v = await readPrice(req.body);
      if (v.error) return fail(res, 400, v.error);
      const r = await db.run('INSERT INTO market_prices(crop_name,market_name,district,price,available_quantity,unit,price_date,source,created_by) VALUES(?,?,?,?,?,?,?,?,?)', [...v.values, req.user.id]);
      res.status(201).json({ id: r.insertId });
    } catch (e) { console.error(e); fail(res, 500, 'Could not save the price.'); }
  });

  app.put('/api/prices/:id', auth, allow('admin', 'expert'), async (req, res) => {
    try {
      const rec = await db.get('SELECT * FROM market_prices WHERE id=?', [Number(req.params.id) || 0]);
      if (!rec) return fail(res, 404, 'Price record not found.');
      if (!canChange(req.user, rec)) return fail(res, 403, 'You can only change prices you published.');
      const v = await readPrice(req.body);
      if (v.error) return fail(res, 400, v.error);
      await db.run('UPDATE market_prices SET crop_name=?,market_name=?,district=?,price=?,available_quantity=?,unit=?,price_date=?,source=? WHERE id=?', [...v.values, rec.id]);
      res.json({ ok: true });
    } catch (e) { console.error(e); fail(res, 500, 'Could not update the price.'); }
  });

  app.delete('/api/prices/sample', auth, allow('admin'), async (req, res) => {
    try { const r = await db.run('DELETE FROM market_prices WHERE source=?', [SAMPLE]); res.json({ ok: true, removed: r.affectedRows || 0 }); }
    catch (e) { console.error(e); fail(res, 500, 'Could not remove the sample data.'); }
  });

  app.post('/api/prices/sample', auth, allow('admin'), async (req, res) => {
    try {
      const have = await db.get('SELECT COUNT(*) AS n FROM market_prices WHERE source=?', [SAMPLE]);
      if (Number(have.n) > 0) return fail(res, 409, 'Sample data is already loaded. Remove it first to reload.');
      for (const row of sampleRows(req.user.id)) await db.run('INSERT INTO market_prices(crop_name,market_name,district,price,available_quantity,unit,price_date,source,created_by) VALUES(?,?,?,?,?,?,?,?,?)', row);
      res.status(201).json({ ok: true });
    } catch (e) { console.error(e); fail(res, 500, 'Could not load the sample data.'); }
  });

  app.delete('/api/prices/:id', auth, allow('admin', 'expert'), async (req, res) => {
    try {
      const rec = await db.get('SELECT * FROM market_prices WHERE id=?', [Number(req.params.id) || 0]);
      if (!rec) return fail(res, 404, 'Price record not found.');
      if (!canChange(req.user, rec)) return fail(res, 403, 'You can only delete prices you published.');
      await db.run('DELETE FROM market_prices WHERE id=?', [rec.id]);
      res.json({ ok: true });
    } catch (e) { console.error(e); fail(res, 500, 'Could not delete the price.'); }
  });
};

module.exports.tables = tables;
module.exports.UNITS = UNITS;
module.exports.SAMPLE = SAMPLE;
module.exports.sampleRows = sampleRows;
