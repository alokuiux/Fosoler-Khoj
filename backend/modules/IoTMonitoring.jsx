// IoTMonitoring.jsx — Module 2 · IoT devices, sensor data, 24h/3d/7d reports, alerts and water pumps (Snigdha)
// Routes: /api/iot/* (devices, readings, report, simulate, ingest) and /api/pumps/*. Tables: iot_devices, sensor_readings, water_pumps, pump_events.
const crypto = require('crypto');
const { rateLimit, db, fail, auth, allow, num, wrap } = require('./common.js');
const { fetchWeather, resolveLocation } = require('./Weather.js');

// ───────────── Water_Pump dataset: 100 pump QR codes (decoded from the images) ─────────────
const PUMP_CODES = [
  'NWAAALRZFYMC3', 'NWAAALRZFYML2', 'NWAAALRZFYMU5', 'NWAAALRZFYM44', 'NWAAALRZFYLC7', 'NWAAALRZFYLL6',
  'NWAAALRZFYLU9', 'NWAAALRZFYL48', 'NWAAALRZFYKCT', 'NWAAALRZFYKLS', 'NWAAALRZFYKUV', 'NWAAALRZFYK4U',
  'NWAAALRZFYJCX', 'NWAAALRZFYJLW', 'NWAAALRZFYJUZ', 'NWAAALRZFYJ4Y', 'NWAAALRZFYRCK', 'NWAAALRZFYRLJ',
  'NWAAALRZFYRUM', 'NWAAALRZFYR4L', 'NWAAALRZFYQCP', 'NWAAALRZFYQLN', 'NWAAALRZFYQUR', 'NWAAALRZFYQ4Q',
  'NWAAALRZFYPCB', 'NWAAALRZFYPLA', 'NWAAALRZFYPUD', 'NWAAALRZFYP4C', 'NWAAALRZFYNCF', 'NWAAALRZFYNLE',
  'NWAAALRZFYNUH', 'NWAAALRZFYN4G', 'NWAAALRZFYDD3', 'NWAAALRZFYDM2', 'NWAAALRZFYDV5', 'NWAAALRZFYD54',
  'NWAAALRZFYCD7', 'NWAAALRZFYCM6', 'NWAAALRZFYCV9', 'NWAAALRZFYC58', 'NWAAALRZFYBDT', 'NWAAALRZFYBMS',
  'NWAAALRZFYBVV', 'NWAAALRZFYB5U', 'NWAAALRZFYADX', 'NWAAALRZFYAMW', 'NWAAALRZFYAVZ', 'NWAAALRZFYA5Y',
  'NWAAALRZFYHDK', 'NWAAALRZFYHMJ', 'NWAAALRX3YHXQ', 'NWAAALRX3YH7R', 'NWAAALRX3YGFJ', 'NWAAALRX3YGPK',
  'NWAAALRX3YGXL', 'NWAAALRX3YG7M', 'NWAAALRX3YFFE', 'NWAAALRX3YFPF', 'NWAAALRX3YFXG', 'NWAAALRX3YF7H',
  'NWAAALRX3YEFA', 'NWAAALRX3YEPB', 'NWAAALRX3YEXC', 'NWAAALRX3YE7D', 'NWAAALRX3Y5G6', 'NWAAALRX3Y5Q7',
  'NWAAALRX3Y5Y8', 'NWAAALRX3Y589', 'NWAAALRX3Y4G2', 'NWAAALRX3Y4Q3', 'NWAAALRX3Y4Y4', 'NWAAALRX3Y485',
  'NWAAALRX3Y3GW', 'NWAAALRX3Y3QX', 'NWAAALRX3Y3YY', 'NWAAALRX3Y38Z', 'NWAAALRX3Y2GS', 'NWAAALRX3Y2QT',
  'NWAAALRX3Y2YU', 'NWAAALRX3Y28V', 'NWAAALRX3Y9GN', 'NWAAALRX3Y9QP', 'NWAAALRX3Y9YQ', 'NWAAALRX3Y98R',
  'NWAAALRX3Y8GJ', 'NWAAALRX3Y8QK', 'NWAAALRX3Y8YL', 'NWAAALRX3Y88M', 'NWAAALRX3Y7GE', 'NWAAALRX3Y7QF',
  'NWAAALRX3Y7YG', 'NWAAALRX3Y78H', 'NWAAALRX3Y6GA', 'NWAAALRX3Y6QB', 'NWAAALRX3Y6YC', 'NWAAALRX3Y68D',
  'NWAAALRX3YVH6', 'NWAAALRX3YVR7', 'NWAAALRX3YVZ8', 'NWAAALRX3YV99',
];

const T = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
const tables = [
  `CREATE TABLE IF NOT EXISTS iot_devices (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    farmer_id INT UNSIGNED NOT NULL,
    name VARCHAR(120) NOT NULL,
    field_name VARCHAR(160),
    device_key VARCHAR(64) NOT NULL UNIQUE,
    last_seen TIMESTAMP NULL DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    INDEX idx_iot_devices_farmer (farmer_id),
    CONSTRAINT fk_iot_devices_farmer FOREIGN KEY (farmer_id) REFERENCES users(id)
      ON UPDATE CASCADE ON DELETE CASCADE
  ) ${T}`,

  `CREATE TABLE IF NOT EXISTS sensor_readings (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    device_id INT UNSIGNED NOT NULL,
    soil_moisture DECIMAL(5,2) NULL,
    soil_temp DECIMAL(5,2) NULL,
    soil_ph DECIMAL(4,2) NULL,
    air_temp DECIMAL(5,2) NULL,
    humidity DECIMAL(5,2) NULL,
    light_lux INT NULL,
    recorded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    INDEX idx_readings_device_time (device_id, recorded_at),
    CONSTRAINT fk_readings_device FOREIGN KEY (device_id) REFERENCES iot_devices(id)
      ON UPDATE CASCADE ON DELETE CASCADE
  ) ${T}`,

  `CREATE TABLE IF NOT EXISTS water_pumps (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    pump_code VARCHAR(20) NOT NULL UNIQUE,
    farmer_id INT UNSIGNED NULL,
    name VARCHAR(120) NULL,
    field_name VARCHAR(160) NULL,
    device_id INT UNSIGNED NULL,
    pump_key VARCHAR(64) NULL,
    mode ENUM('manual','auto') NOT NULL DEFAULT 'manual',
    desired_state ENUM('on','off') NOT NULL DEFAULT 'off',
    status ENUM('unassigned','idle','running') NOT NULL DEFAULT 'unassigned',
    moisture_low DECIMAL(5,2) NOT NULL DEFAULT 30,
    moisture_high DECIMAL(5,2) NOT NULL DEFAULT 60,
    claimed_at TIMESTAMP NULL DEFAULT NULL,
    last_seen TIMESTAMP NULL DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    INDEX idx_pumps_farmer (farmer_id),
    CONSTRAINT fk_pumps_farmer FOREIGN KEY (farmer_id) REFERENCES users(id)
      ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT fk_pumps_device FOREIGN KEY (device_id) REFERENCES iot_devices(id)
      ON UPDATE CASCADE ON DELETE SET NULL
  ) ${T}`,

  `CREATE TABLE IF NOT EXISTS pump_events (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    pump_id INT UNSIGNED NOT NULL,
    event VARCHAR(40) NOT NULL,
    detail VARCHAR(200) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    INDEX idx_pump_events (pump_id, created_at),
    CONSTRAINT fk_pump_events_pump FOREIGN KEY (pump_id) REFERENCES water_pumps(id)
      ON UPDATE CASCADE ON DELETE CASCADE
  ) ${T}`,
];

// Seed the factory pump registry (QR codes from the Water_Pump dataset). INSERT IGNORE = safe to re-run.
async function seed(pool) {
  await pool.query('INSERT IGNORE INTO water_pumps(pump_code) VALUES ?', [PUMP_CODES.map((c) => [c])]);
}

// ───────────── IoT period analysis (24h / 3d / 7d) ─────────────
// Pure function: turns the aggregates of ONE period into a summary, findings and recommendations.
const PERIODS = { '24h': { hours: 24, bucket: 1800, en: 'the last 24 hours', bn: 'গত ২৪ ঘণ্টায়' }, '3d': { hours: 72, bucket: 7200, en: 'the last 3 days', bn: 'গত ৩ দিনে' }, '7d': { hours: 168, bucket: 21600, en: 'the last 7 days', bn: 'গত ৭ দিনে' } };
const IDEAL = { soil_moisture: [40, 70], soil_temp: [18, 32], soil_ph: [6, 7.5], air_temp: [18, 33], humidity: [50, 80], light_lux: [20000, 70000] };
const SENSOR_LABEL = { soil_moisture: ['Soil moisture', 'মাটির আর্দ্রতা', '%'], soil_temp: ['Soil temperature', 'মাটির তাপমাত্রা', '°C'], soil_ph: ['Soil pH', 'মাটির pH', ''],
  air_temp: ['Air temperature', 'বাতাসের তাপমাত্রা', '°C'], humidity: ['Humidity', 'আর্দ্রতা', '%'], light_lux: ['Sunlight', 'সূর্যালোক', ' lux'] };

function analyzePeriod(period, S) {
  const P = PERIODS[period]; const m = S.m || {}; const sh = S.shares || {};
  const r1 = (x) => Math.round(x * 10) / 10, pct = (x) => Math.round((x || 0) * 100);
  const out = { period, hours: P.hours, n: S.n, metrics: {}, findings: [], recommendations: [], status: 'good', summary: { en: '', bn: '' } };
  for (const k of Object.keys(SENSOR_LABEL)) {
    const x = m[k]; if (!x || x.avg == null) continue;
    out.metrics[k] = { avg: r1(x.avg), min: r1(x.min), max: r1(x.max), n: x.n, delta: x.late != null && x.early != null ? r1(x.late - x.early) : null, inRange: x.inRange == null ? null : pct(x.inRange) };
  }
  if (!S.n || !Object.keys(out.metrics).length) {
    out.status = 'nodata';
    out.summary = { en: `No sensor readings were received in ${P.en}.`, bn: `${P.bn} কোনো সেন্সর রিডিং আসেনি।` };
    out.recommendations.push({ en: 'Check that the device is powered, has network access and uses the correct device key.', bn: 'ডিভাইসে বিদ্যুৎ, নেটওয়ার্ক ও সঠিক ডিভাইস কী আছে কিনা দেখুন।' });
    return out;
  }
  const F = (level, metric, en, bn) => out.findings.push({ level, metric, en, bn });
  const R = (en, bn) => { if (!out.recommendations.some((x) => x.en === en)) out.recommendations.push({ en, bn }); };
  const M = out.metrics;

  if (M.soil_moisture) {
    const a = M.soil_moisture.avg, d = M.soil_moisture.delta;
    if (a < 20 || sh.dry >= 0.8) { F('danger', 'soil_moisture', `Soil is very dry — irrigate now (average ${a}%, below 30% for ${pct(sh.dry)}% of readings)`, `মাটি খুব শুকনো — এখনই সেচ দিন (গড় ${a}%, ${pct(sh.dry)}% রিডিং ৩০%-এর নিচে)`);
      R('Irrigate now, early morning or evening, and check pump and pipes.', 'এখনই ভোরে বা সন্ধ্যায় সেচ দিন এবং পাম্প ও পাইপ পরীক্ষা করুন।'); }
    else if (a < 30 || sh.dry >= 0.4) { F('warn', 'soil_moisture', `Soil is getting dry — plan irrigation (below 30% for ${pct(sh.dry)}% of readings)`, `মাটি শুকিয়ে আসছে — সেচের পরিকল্পনা করুন (${pct(sh.dry)}% রিডিং ৩০%-এর নিচে)`);
      R('Plan irrigation within 1–2 days and mulch the soil to hold water.', '১–২ দিনের মধ্যে সেচের পরিকল্পনা করুন এবং পানি ধরে রাখতে মালচ দিন।'); }
    else if (a > 85 || sh.wet >= 0.4) { F('warn', 'soil_moisture', `Soil is waterlogged — improve drainage (above 85% for ${pct(sh.wet)}% of readings)`, `মাটি জলাবদ্ধ — নিষ্কাশন ঠিক করুন (${pct(sh.wet)}% রিডিং ৮৫%-এর উপরে)`);
      R('Pause irrigation and open drainage channels to protect the roots.', 'সেচ বন্ধ রাখুন এবং শিকড় বাঁচাতে নিষ্কাশন নালা খুলে দিন।'); }
    else F('good', 'soil_moisture', `Soil moisture is healthy (average ${a}%)`, `মাটির আর্দ্রতা ভালো (গড় ${a}%)`);
    if (d != null && d <= -8 && a >= 20) { F('warn', 'soil_moisture', `Soil moisture fell by ${Math.abs(d)} points during ${P.en}`, `${P.bn} মাটির আর্দ্রতা ${Math.abs(d)} পয়েন্ট কমেছে`);
      R('Check the soil by hand tomorrow; irrigation may be needed soon.', 'আগামীকাল হাতে মাটি পরীক্ষা করুন; শিগগির সেচ লাগতে পারে।'); }
    else if (d != null && d >= 8) F('info', 'soil_moisture', `Soil moisture rose by ${d} points — recent rain or irrigation`, `মাটির আর্দ্রতা ${d} পয়েন্ট বেড়েছে — সাম্প্রতিক বৃষ্টি বা সেচ`);
  }
  if (M.humidity) {
    const a = M.humidity.avg;
    if (a > 90 || sh.humid >= 0.3) { F('warn', 'humidity', `Very humid — disease risk is high (above 90% for ${pct(sh.humid)}% of readings)`, `আর্দ্রতা খুব বেশি — রোগের ঝুঁকি বেশি (${pct(sh.humid)}% রিডিং ৯০%-এর উপরে)`);
      R('Scout leaves for spots, run a Disease check, avoid evening irrigation and improve airflow.', 'পাতায় দাগ খুঁজুন, রোগ শনাক্তকরণ চালান, সন্ধ্যায় সেচ এড়ান এবং বাতাস চলাচল বাড়ান।'); }
    else if (a < 30) { F('warn', 'humidity', `Very dry air (average ${a}%)`, `বাতাস খুব শুষ্ক (গড় ${a}%)`); R('Irrigate in cool hours; dry air increases water loss.', 'ঠান্ডা সময়ে সেচ দিন; শুষ্ক বাতাসে পানির ক্ষয় বাড়ে।'); }
    else F('good', 'humidity', `Humidity is comfortable (average ${a}%)`, `আর্দ্রতা স্বাভাবিক (গড় ${a}%)`);
  }
  if (M.air_temp) {
    const x = M.air_temp;
    if (x.max > 38) { F('danger', 'air_temp', `Extreme heat — reached ${x.max}°C`, `তীব্র গরম — সর্বোচ্চ ${x.max}°C`); R('Irrigate in cool hours, mulch and shade seedlings with nets.', 'ঠান্ডা সময়ে সেচ দিন, মালচ দিন এবং চারা নেট দিয়ে ছায়া দিন।'); }
    else if (x.avg > 35 || sh.hot >= 0.3) { F('warn', 'air_temp', `High air temperature (average ${x.avg}°C)`, `বাতাসের তাপমাত্রা বেশি (গড় ${x.avg}°C)`); R('Avoid midday field work and irrigate in the evening.', 'দুপুরে মাঠের কাজ এড়ান এবং সন্ধ্যায় সেচ দিন।'); }
    else if (x.min < 10) { F('warn', 'air_temp', `Cold stress risk — dropped to ${x.min}°C`, `ঠান্ডার ঝুঁকি — সর্বনিম্ন ${x.min}°C`); R('Cover young plants at night.', 'রাতে কচি গাছ ঢেকে দিন।'); }
    else F('good', 'air_temp', `Air temperature is fine (${x.min}–${x.max}°C)`, `বাতাসের তাপমাত্রা ঠিক আছে (${x.min}–${x.max}°C)`);
  }
  if (M.soil_temp) {
    const a = M.soil_temp.avg;
    if (a > 35) { F('warn', 'soil_temp', `Soil is hot (average ${a}°C)`, `মাটি গরম (গড় ${a}°C)`); R('Mulch the root zone to cool the soil.', 'মাটি ঠান্ডা রাখতে গোড়ায় মালচ দিন।'); }
    else if (a < 12) { F('warn', 'soil_temp', `Soil is cold (average ${a}°C) — slow germination`, `মাটি ঠান্ডা (গড় ${a}°C) — অঙ্কুরোদগম ধীর`); R('Delay sowing until the soil warms up.', 'মাটি গরম না হওয়া পর্যন্ত বীজ বপন পিছিয়ে দিন।'); }
  }
  if (M.soil_ph) {
    const a = M.soil_ph.avg;
    if (a < 5.5) { F('warn', 'soil_ph', `Soil is acidic (pH ${a})`, `মাটি অম্লীয় (pH ${a})`); R('Apply lime based on a soil test.', 'মাটি পরীক্ষা করে চুন প্রয়োগ করুন।'); }
    else if (a > 7.8) { F('warn', 'soil_ph', `Soil is alkaline (pH ${a})`, `মাটি ক্ষারীয় (pH ${a})`); R('Add organic matter or gypsum.', 'জৈব সার বা জিপসাম দিন।'); }
    else F('good', 'soil_ph', `Soil pH is in a good range (${a})`, `মাটির pH ভালো (${a})`);
  }
  if (M.light_lux) {
    const x = M.light_lux;
    if (x.max < 15000) { F('warn', 'light_lux', `Low sunlight — peak only ${Math.round(x.max).toLocaleString()} lux`, `সূর্যালোক কম — সর্বোচ্চ মাত্র ${Math.round(x.max).toLocaleString()} লাক্স`); R('Cloudy spell: avoid extra nitrogen and watch for fungal disease.', 'মেঘলা সময়: বাড়তি নাইট্রোজেন এড়ান এবং ছত্রাক রোগের দিকে নজর রাখুন।'); }
    else if (x.max > 90000) { F('warn', 'light_lux', `Very strong sunlight — peak ${Math.round(x.max).toLocaleString()} lux`, `খুব তীব্র রোদ — সর্বোচ্চ ${Math.round(x.max).toLocaleString()} লাক্স`); R('Use shade nets for seedlings during peak sun.', 'তীব্র রোদে চারার জন্য শেড নেট ব্যবহার করুন।'); }
    else F('good', 'light_lux', `Sunlight is adequate (peak ${Math.round(x.max).toLocaleString()} lux)`, `সূর্যালোক পর্যাপ্ত (সর্বোচ্চ ${Math.round(x.max).toLocaleString()} লাক্স)`);
  }
  // multi-day periods: point out the driest day
  const days = (S.daily || []).filter((d) => d.soil_moisture != null);
  if (period !== '24h' && days.length >= 2 && M.soil_moisture) {
    const dry = days.reduce((a, b) => (b.soil_moisture < a.soil_moisture ? b : a));
    F('info', 'soil_moisture', `Driest day: ${dry.date} (soil moisture ${r1(dry.soil_moisture)}%)`, `সবচেয়ে শুকনো দিন: ${dry.date} (মাটির আর্দ্রতা ${r1(dry.soil_moisture)}%)`);
  }
  if (!out.recommendations.length) R('Conditions look stable. Keep your normal routine and check again later.', 'অবস্থা স্থিতিশীল। স্বাভাবিক রুটিন চালিয়ে যান এবং পরে আবার দেখুন।');
  out.status = out.findings.some((f) => f.level === 'danger') ? 'danger' : out.findings.some((f) => f.level === 'warn') ? 'warn' : 'good';
  const bits = (idx) => ['soil_moisture', 'humidity', 'air_temp'].filter((k) => M[k]).map((k) => `${idx === 0 ? SENSOR_LABEL[k][0].toLowerCase() : SENSOR_LABEL[k][1]} ${M[k].avg}${SENSOR_LABEL[k][2]}`).join(', ');
  out.summary = { en: `${P.en[0].toUpperCase() + P.en.slice(1)}: ${S.n} readings. Average ${bits(0)}.`, bn: `${P.bn}: ${S.n}টি রিডিং। গড় ${bits(1)}।` };
  return out;
}

const METRICS = { soil_moisture: [0, 100], soil_temp: [-10, 70], soil_ph: [0, 14], air_temp: [-20, 60], humidity: [0, 100], light_lux: [0, 200000] };

function evaluate(r) {
  if (!r) return [];
  const a = []; const add = (metric, level, en, bn) => a.push({ metric, level, en, bn });
  const v = (k) => (r[k] == null ? null : Number(r[k]));
  const sm = v('soil_moisture'), sp = v('soil_ph'), st = v('soil_temp'), at = v('air_temp'), hu = v('humidity');
  if (sm != null) { if (sm < 20) add('soil_moisture', 'danger', 'Soil is very dry — irrigate now', 'মাটি খুব শুকনো — এখনই সেচ দিন'); else if (sm < 30) add('soil_moisture', 'warn', 'Soil is getting dry — plan irrigation', 'মাটি শুকিয়ে আসছে — সেচের পরিকল্পনা করুন'); else if (sm > 85) add('soil_moisture', 'warn', 'Waterlogged — improve drainage', 'জলাবদ্ধ — নিষ্কাশন ঠিক করুন'); }
  if (sp != null) { if (sp < 5.5) add('soil_ph', 'warn', 'Soil is acidic — consider lime', 'মাটি অম্লীয় — চুন প্রয়োগ বিবেচনা করুন'); else if (sp > 7.8) add('soil_ph', 'warn', 'Soil is alkaline — add organic matter or gypsum', 'মাটি ক্ষারীয় — জৈব সার বা জিপসাম দিন'); }
  if (st != null) { if (st > 35) add('soil_temp', 'warn', 'Soil is hot — mulch the root zone', 'মাটি গরম — গোড়ায় মালচ দিন'); else if (st < 12) add('soil_temp', 'warn', 'Soil is cold — slow germination expected', 'মাটি ঠান্ডা — অঙ্কুরোদগম ধীর হবে'); }
  if (at != null) { if (at > 38) add('air_temp', 'danger', 'Extreme heat on the farm', 'খামারে তীব্র গরম'); else if (at > 35) add('air_temp', 'warn', 'High air temperature', 'বাতাসের তাপমাত্রা বেশি'); else if (at < 10) add('air_temp', 'warn', 'Cold stress risk', 'ঠান্ডার চাপের ঝুঁকি'); }
  if (hu != null) { if (hu > 90) add('humidity', 'warn', 'Very humid — disease risk is high', 'আর্দ্রতা খুব বেশি — রোগের ঝুঁকি বেশি'); else if (hu < 30) add('humidity', 'warn', 'Very dry air', 'বাতাস খুব শুষ্ক'); }
  return a;
}

const LATEST = `SELECT r.* FROM sensor_readings r WHERE r.device_id=? ORDER BY r.recorded_at DESC, r.id DESC LIMIT 1`;

async function deviceView(d) {
  const latest = await db.get(LATEST, [d.id]);
  const online = d.last_seen && Date.now() - new Date(d.last_seen).getTime() < 15 * 60 * 1000;
  return { ...d, online: !!online, latest: latest || null, alerts: evaluate(latest) };
}
async function ownDevice(req, res, next) {
  const d = await db.get('SELECT * FROM iot_devices WHERE id=?', [req.params.id]);
  if (!d) return fail(res, 404, 'Device not found.');
  if (d.farmer_id !== req.user.id && req.user.role !== 'admin') return fail(res, 403, 'This is not your device.');
  req.device = d; next();
}
async function saveReading(deviceId, b) {
  const vals = {}; for (const [k, [mn, mx]] of Object.entries(METRICS)) vals[k] = num(b[k], mn, mx);
  if (Object.values(vals).every((x) => x === null)) return null;
  const r = await db.run('INSERT INTO sensor_readings(device_id,soil_moisture,soil_temp,soil_ph,air_temp,humidity,light_lux) VALUES(?,?,?,?,?,?,?)',
    [deviceId, vals.soil_moisture, vals.soil_temp, vals.soil_ph, vals.air_temp, vals.humidity, vals.light_lux == null ? null : Math.round(vals.light_lux)]);
  await db.run('UPDATE iot_devices SET last_seen=CURRENT_TIMESTAMP WHERE id=?', [deviceId]);
  autoPumps(deviceId).catch((e) => console.warn('auto pump:', e.message)); // fire and forget
  return r.insertId;
}

const normCode = (c) => String(c || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
const logPump = (id, event, detail) => db.run('INSERT INTO pump_events(pump_id,event,detail) VALUES(?,?,?)', [id, event, String(detail || '').slice(0, 200)]);

async function rainExpected(farmerId) {
  try {
    const u = await db.get('SELECT district, division FROM users WHERE id=?', [farmerId]);
    const w = await fetchWeather(resolveLocation(u?.district, u?.division));
    const d = w.daily; return (d[0].rain || 0) + (d[1]?.rain || 0) >= 8 || Math.max(d[0].prob, d[1]?.prob || 0) >= 80;
  } catch { return false; }
}
// Auto mode: dry soil + no rain coming -> ON; wet enough (or rain coming) -> OFF.
async function evalPump(p) {
  if (p.mode !== 'auto' || !p.device_id) return p;
  const r = await db.get(LATEST, [p.device_id]);
  if (!r || r.soil_moisture == null) return p;
  const m = Number(r.soil_moisture), rain = await rainExpected(p.farmer_id);
  let want = p.desired_state;
  if (m < Number(p.moisture_low) && !rain) want = 'on'; else if (m >= Number(p.moisture_high) || rain) want = 'off';
  if (want !== p.desired_state) {
    await db.run('UPDATE water_pumps SET desired_state=? WHERE id=?', [want, p.id]);
    await logPump(p.id, want === 'on' ? 'auto_on' : 'auto_off', `soil moisture ${m}%` + (rain ? ' (rain expected)' : ''));
    p.desired_state = want;
  }
  return p;
}
async function autoPumps(deviceId) {
  const ps = await db.all("SELECT * FROM water_pumps WHERE device_id=? AND mode='auto' AND farmer_id IS NOT NULL", [deviceId]);
  for (const p of ps) await evalPump(p);
}
async function ownPump(req, res, next) {
  const p = await db.get('SELECT * FROM water_pumps WHERE id=?', [req.params.id]);
  if (!p) return fail(res, 404, 'Pump not found.');
  if (p.farmer_id !== req.user.id && req.user.role !== 'admin') return fail(res, 403, 'This is not your pump.');
  req.pump = p; next();
}
const pumpView = async (p) => {
  const r = p.device_id ? await db.get(LATEST, [p.device_id]) : null;
  return { ...p, online: !!(p.last_seen && Date.now() - new Date(p.last_seen).getTime() < 5 * 60 * 1000), soil_moisture: r?.soil_moisture ?? null };
};

module.exports = function mountIoTMonitoring(app) {
  app.get('/api/iot/devices', auth, allow('farmer', 'admin'), wrap(async (req, res) => {
    const rows = req.user.role === 'admin'
      ? await db.all('SELECT d.*, u.name AS farmer_name FROM iot_devices d JOIN users u ON u.id=d.farmer_id ORDER BY d.id DESC')
      : await db.all('SELECT * FROM iot_devices WHERE farmer_id=? ORDER BY id DESC', [req.user.id]);
    res.json(await Promise.all(rows.map(deviceView)));
  }));

  app.post('/api/iot/devices', auth, allow('farmer'), wrap(async (req, res) => {
    const { name, field_name } = req.body || {};
    if (!name?.trim()) return fail(res, 400, 'Please give the device a name.');
    const n = await db.get('SELECT COUNT(*) AS n FROM iot_devices WHERE farmer_id=?', [req.user.id]);
    if (Number(n.n) >= 20) return fail(res, 400, 'You can register up to 20 devices.');
    const key = crypto.randomBytes(16).toString('hex');
    const r = await db.run('INSERT INTO iot_devices(farmer_id,name,field_name,device_key) VALUES(?,?,?,?)', [req.user.id, name.trim().slice(0, 120), (field_name || '').trim().slice(0, 160), key]);
    res.status(201).json(await deviceView(await db.get('SELECT * FROM iot_devices WHERE id=?', [r.insertId])));
  }));

  app.delete('/api/iot/devices/:id', auth, allow('farmer', 'admin'), wrap(ownDevice), wrap(async (req, res) => {
    await db.run('DELETE FROM iot_devices WHERE id=?', [req.device.id]); res.json({ ok: true });
  }));

  app.get('/api/iot/devices/:id/readings', auth, allow('farmer', 'admin'), wrap(ownDevice), wrap(async (req, res) => {
    const hours = Math.min(Math.max(Number(req.query.hours) || 24, 1), 168);
    const rows = await db.all('SELECT * FROM sensor_readings WHERE device_id=? AND recorded_at >= (NOW() - INTERVAL ? HOUR) ORDER BY recorded_at ASC, id ASC LIMIT 500', [req.device.id, hours]);
    res.json({ device: await deviceView(req.device), readings: rows });
  }));

  // Period report: its own aggregates, chart series, analysis and recommendations for 24h / 3d / 7d.
  app.get('/api/iot/devices/:id/report', auth, allow('farmer', 'admin'), wrap(ownDevice), wrap(async (req, res) => {
    const period = PERIODS[req.query.period] ? req.query.period : '24h', P = PERIODS[period], id = req.device.id;
    const keys = Object.keys(METRICS);
    const agg = keys.map((k) => {
      const [lo, hi] = IDEAL[k] || [0, 0];
      return `AVG(${k}) AS ${k}_avg, MIN(${k}) AS ${k}_min, MAX(${k}) AS ${k}_max, COUNT(${k}) AS ${k}_n,
        AVG(CASE WHEN recorded_at >= NOW() - INTERVAL ? HOUR THEN ${k} END) AS ${k}_late,
        AVG(CASE WHEN recorded_at < NOW() - INTERVAL ? HOUR THEN ${k} END) AS ${k}_early,
        AVG(CASE WHEN ${k} IS NULL THEN NULL WHEN ${k} BETWEEN ${lo} AND ${hi} THEN 1 ELSE 0 END) AS ${k}_in`;
    }).join(',\n');
    const half = P.hours / 2;
    const row = await db.get(`SELECT COUNT(*) AS n,
        AVG(CASE WHEN soil_moisture IS NULL THEN NULL WHEN soil_moisture < 30 THEN 1 ELSE 0 END) AS dry,
        AVG(CASE WHEN soil_moisture IS NULL THEN NULL WHEN soil_moisture > 85 THEN 1 ELSE 0 END) AS wet,
        AVG(CASE WHEN humidity IS NULL THEN NULL WHEN humidity > 90 THEN 1 ELSE 0 END) AS humid,
        AVG(CASE WHEN air_temp IS NULL THEN NULL WHEN air_temp > 35 THEN 1 ELSE 0 END) AS hot,
        ${agg}
      FROM sensor_readings WHERE device_id=? AND recorded_at >= NOW() - INTERVAL ? HOUR`,
      [...keys.flatMap(() => [half, half]), id, P.hours]);
    const num2 = (v) => (v == null ? null : Number(v));
    const m = {};
    for (const k of keys) m[k] = { avg: num2(row[k + '_avg']), min: num2(row[k + '_min']), max: num2(row[k + '_max']), n: Number(row[k + '_n'] || 0), late: num2(row[k + '_late']), early: num2(row[k + '_early']), inRange: num2(row[k + '_in']) };
    const daily = period === '24h' ? [] : (await db.all(`SELECT DATE_FORMAT(recorded_at,'%Y-%m-%d') AS date, AVG(soil_moisture) AS soil_moisture FROM sensor_readings
      WHERE device_id=? AND recorded_at >= NOW() - INTERVAL ? HOUR GROUP BY DATE_FORMAT(recorded_at,'%Y-%m-%d') ORDER BY date`, [id, P.hours])).map((d) => ({ date: d.date, soil_moisture: num2(d.soil_moisture) }));
    const series = (await db.all(`SELECT FLOOR(UNIX_TIMESTAMP(recorded_at)/?) AS b, MAX(recorded_at) AS t, ${keys.map((k) => `AVG(${k}) AS ${k}`).join(', ')}
      FROM sensor_readings WHERE device_id=? AND recorded_at >= NOW() - INTERVAL ? HOUR GROUP BY b ORDER BY b`, [P.bucket, id, P.hours]))
      .map((r) => ({ t: r.t, ...Object.fromEntries(keys.map((k) => [k, num2(r[k])])) }));
    res.json({ ...analyzePeriod(period, { n: Number(row.n || 0), m, shares: { dry: num2(row.dry), wet: num2(row.wet), humid: num2(row.humid), hot: num2(row.hot) }, daily }), series, generated_at: new Date().toISOString() });
  }));

  // Demo helper: creates a realistic reading so the dashboard can be shown without hardware.
  app.post('/api/iot/devices/:id/simulate', auth, allow('farmer'), wrap(ownDevice), wrap(async (req, res) => {
    const prev = await db.get(LATEST, [req.device.id]);
    const drift = (p, base, spread, mn, mx) => Math.min(mx, Math.max(mn, (p != null ? Number(p) : base) + (Math.random() - 0.5) * spread));
    const reading = {
      soil_moisture: drift(prev?.soil_moisture, 48, 14, 8, 95), soil_temp: drift(prev?.soil_temp, 27, 2, 15, 40), soil_ph: drift(prev?.soil_ph, 6.6, 0.3, 4.8, 8.4),
      air_temp: drift(prev?.air_temp, 30, 3, 14, 40), humidity: drift(prev?.humidity, 72, 8, 25, 98), light_lux: Math.round(drift(prev?.light_lux, 45000, 12000, 0, 90000)),
    };
    for (const k of Object.keys(reading)) reading[k] = Math.round(reading[k] * 100) / 100;
    await saveReading(req.device.id, reading);
    res.json(await deviceView(await db.get('SELECT * FROM iot_devices WHERE id=?', [req.device.id])));
  }));

  // Public ingest endpoint for ESP32 / Arduino / Raspberry Pi. Auth = device key.
  app.post('/api/iot/ingest', rateLimit({ windowMs: 60 * 1000, limit: 300, message: { error: 'Too many requests.' } }), wrap(async (req, res) => {
    const key = String(req.headers['x-device-key'] || req.body?.device_key || '');
    if (!/^[a-f0-9]{32}$/.test(key)) return fail(res, 401, 'Missing or invalid device key.');
    const d = await db.get('SELECT * FROM iot_devices WHERE device_key=?', [key]);
    if (!d) return fail(res, 401, 'Unknown device key.');
    const id = await saveReading(d.id, req.body || {});
    if (!id) return fail(res, 400, 'No valid sensor values. Send soil_moisture, soil_temp, soil_ph, air_temp, humidity or light_lux.');
    res.status(201).json({ ok: true, id });
  }));

  /* ───── Water pumps (QR registry from the Water_Pump dataset) ───── */
  app.get('/api/pumps/verify/:code', auth, allow('farmer'), wrap(async (req, res) => {
    const p = await db.get('SELECT farmer_id FROM water_pumps WHERE pump_code=?', [normCode(req.params.code)]);
    res.json(p ? { valid: true, available: p.farmer_id == null, mine: p.farmer_id === req.user.id } : { valid: false });
  }));

  app.post('/api/pumps/claim', auth, allow('farmer'), wrap(async (req, res) => {
    const code = normCode(req.body?.code);
    if (!code) return fail(res, 400, 'Enter or scan the pump QR code.');
    const n = await db.get('SELECT COUNT(*) AS n FROM water_pumps WHERE farmer_id=?', [req.user.id]);
    if (Number(n.n) >= 10) return fail(res, 400, 'You can register up to 10 pumps.');
    const key = crypto.randomBytes(16).toString('hex');
    const r = await db.run("UPDATE water_pumps SET farmer_id=?, name=?, field_name=?, pump_key=?, status='idle', desired_state='off', mode='manual', claimed_at=CURRENT_TIMESTAMP WHERE pump_code=? AND farmer_id IS NULL",
      [req.user.id, (req.body?.name || 'My pump').trim().slice(0, 120), (req.body?.field_name || '').trim().slice(0, 160), key, code]);
    if (!r.affectedRows) return fail(res, 404, 'This QR code is not valid or the pump is already registered.');
    const p = await db.get('SELECT * FROM water_pumps WHERE pump_code=?', [code]);
    await logPump(p.id, 'claimed', 'Registered by farmer');
    res.status(201).json(await pumpView(p));
  }));

  app.get('/api/pumps', auth, allow('farmer', 'admin'), wrap(async (req, res) => {
    const rows = req.user.role === 'admin' ? await db.all('SELECT * FROM water_pumps ORDER BY id') : await db.all('SELECT * FROM water_pumps WHERE farmer_id=? ORDER BY id', [req.user.id]);
    res.json(await Promise.all(rows.map(async (p) => pumpView(await evalPump(p)))));
  }));

  app.put('/api/pumps/:id', auth, allow('farmer'), wrap(ownPump), wrap(async (req, res) => {
    const b = req.body || {}, p = req.pump;
    let device = p.device_id;
    if (b.device_id !== undefined) {
      if (b.device_id === null || b.device_id === '') device = null;
      else { const d = await db.get('SELECT farmer_id FROM iot_devices WHERE id=?', [b.device_id]); if (!d || d.farmer_id !== req.user.id) return fail(res, 403, 'This is not your sensor device.'); device = Number(b.device_id); }
    }
    const lo = num(b.moisture_low ?? p.moisture_low, 0, 100), hi = num(b.moisture_high ?? p.moisture_high, 0, 100);
    if (lo == null || hi == null || lo >= hi) return fail(res, 400, 'Moisture thresholds must be 0–100 and "start" must be lower than "stop".');
    const mode = b.mode === 'auto' ? 'auto' : b.mode === 'manual' ? 'manual' : p.mode;
    if (mode === 'auto' && !device) return fail(res, 400, 'Link a sensor device before using automatic mode.');
    await db.run('UPDATE water_pumps SET name=?, field_name=?, device_id=?, mode=?, moisture_low=?, moisture_high=? WHERE id=?',
      [(b.name ?? p.name ?? '').toString().slice(0, 120), (b.field_name ?? p.field_name ?? '').toString().slice(0, 160), device, mode, lo, hi, p.id]);
    if (mode !== p.mode) await logPump(p.id, 'mode', mode);
    res.json(await pumpView(await evalPump(await db.get('SELECT * FROM water_pumps WHERE id=?', [p.id]))));
  }));

  app.post('/api/pumps/:id/command', auth, allow('farmer'), wrap(ownPump), wrap(async (req, res) => {
    const state = req.body?.state === 'on' ? 'on' : req.body?.state === 'off' ? 'off' : null;
    if (!state) return fail(res, 400, 'state must be "on" or "off".');
    await db.run("UPDATE water_pumps SET desired_state=?, mode='manual' WHERE id=?", [state, req.pump.id]);
    await logPump(req.pump.id, 'manual_' + state, 'Farmer command');
    res.json(await pumpView(await db.get('SELECT * FROM water_pumps WHERE id=?', [req.pump.id])));
  }));

  app.post('/api/pumps/:id/release', auth, allow('farmer'), wrap(ownPump), wrap(async (req, res) => {
    await logPump(req.pump.id, 'released', 'Unregistered by farmer');
    await db.run("UPDATE water_pumps SET farmer_id=NULL, name=NULL, field_name=NULL, device_id=NULL, pump_key=NULL, mode='manual', desired_state='off', status='unassigned' WHERE id=?", [req.pump.id]);
    res.json({ ok: true });
  }));

  app.get('/api/pumps/:id/events', auth, allow('farmer', 'admin'), wrap(ownPump), wrap(async (req, res) =>
    res.json(await db.all('SELECT * FROM pump_events WHERE pump_id=? ORDER BY id DESC LIMIT 50', [req.pump.id]))));

  // Pump controller (ESP32 relay etc.) polls this with its QR code + key; reports whether the motor is running.
  app.get('/api/pumps-poll', rateLimit({ windowMs: 60 * 1000, limit: 120, message: { error: 'Too many requests.' } }), wrap(async (req, res) => {
    const code = normCode(req.headers['x-pump-code']), key = String(req.headers['x-pump-key'] || '');
    const p = await db.get('SELECT * FROM water_pumps WHERE pump_code=? AND pump_key=? AND farmer_id IS NOT NULL', [code, key]);
    if (!p) return fail(res, 401, 'Unknown pump code or key.');
    await evalPump(p);
    const running = req.query.running === '1' ? 'running' : req.query.running === '0' ? 'idle' : p.status;
    await db.run('UPDATE water_pumps SET last_seen=CURRENT_TIMESTAMP, status=? WHERE id=?', [running, p.id]);
    res.json({ state: p.desired_state, mode: p.mode });
  }));
};

module.exports.tables = tables;
module.exports.seed = seed;
module.exports.PUMP_CODES = PUMP_CODES;
module.exports.LATEST = LATEST;
module.exports.deviceView = deviceView;
module.exports.analyzePeriod = analyzePeriod;
