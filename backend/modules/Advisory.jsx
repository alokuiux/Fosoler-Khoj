// Advisory.jsx — Module 2 · Expert advisory (questions, answers, tips) and AI crop-disease detection (Zim / Alok)
// Routes: /api/advisory/* and /api/disease/*. Tables: advisory_requests, advisory_tips, disease_reports. Set ANTHROPIC_API_KEY in backend/.env for AI photo analysis.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { express, db, fail, auth, allow, wrap } = require('./common.js');
const { LATEST } = require('./IoTMonitoring.js');

// ───────────── Prompts ─────────────
const PROMPTS = {
  diseaseVision: ({ crop, symptoms, sensor }) => `You are a crop pathologist helping a Bangladeshi farmer. Crop: ${crop || 'unknown'}. Reported symptoms: ${(symptoms || []).join(', ') || 'none'}. Sensor data: ${JSON.stringify(sensor || {})}.
Analyse the photo and reply with ONLY JSON (no markdown) in this shape:
{"healthy":boolean,"diagnoses":[{"id":"snake_case","type":"fungal|bacterial|viral|pest|nutrient|other","severity":"low|medium|high","confidence":0-100,"name":{"en":"","bn":""},"reason":{"en":"","bn":""},"treatment":{"en":"","bn":""},"prevention":{"en":"","bn":""}}],"notes":{"en":"","bn":""}}
Give at most 3 diagnoses, most likely first. Use only chemicals commonly available in Bangladesh and tell the farmer to follow the label. If the image is not a plant, set healthy=null and explain in notes.`,
};

const SYMPTOMS = ['yellowing', 'brown_spots', 'dark_lesions', 'white_powder', 'wilting', 'curling', 'holes', 'rot', 'stunted', 'edge_drying'];
const DISEASES = [
  { id: 'rice_blast', crops: ['rice', 'paddy', 'ধান'], type: 'fungal', symptoms: ['brown_spots', 'dark_lesions', 'edge_drying'], env: { hum: [80, 100], temp: [20, 30] },
    name: ['Rice blast', 'ধানের ব্লাস্ট'], sev: 'high',
    treat: ['Spray tricyclazole or isoprothiolane as per label at first spots. Avoid excess urea; drain extra water.', 'প্রথম দাগ দেখা দিলে লেবেল অনুযায়ী ট্রাইসাইক্লাজোল বা আইসোপ্রোথায়োলেন স্প্রে করুন। অতিরিক্ত ইউরিয়া এড়ান, বাড়তি পানি বের করুন।'],
    prevent: ['Use resistant varieties, balanced fertiliser, and treat seed before sowing.', 'রোগ প্রতিরোধী জাত, সুষম সার ও বীজ শোধন করুন।'] },
  { id: 'bacterial_blight', crops: ['rice', 'paddy', 'ধান'], type: 'bacterial', symptoms: ['edge_drying', 'yellowing', 'wilting'], env: { wet: true, temp: [25, 34] },
    name: ['Bacterial leaf blight', 'ব্যাকটেরিয়াজনিত পাতা পোড়া'], sev: 'high',
    treat: ['Stop urea top-dressing, drain field, spray copper-based product. Apply potash to harden plants.', 'ইউরিয়া বন্ধ রাখুন, জমির পানি সরান, কপারজাতীয় ছত্রাকনাশক দিন, পটাশ প্রয়োগ করুন।'],
    prevent: ['Clean seed, avoid injuring seedlings, keep fields free of weeds.', 'পরিষ্কার বীজ ব্যবহার করুন, চারা ক্ষত এড়ান, আগাছা পরিষ্কার রাখুন।'] },
  { id: 'brown_spot', crops: ['rice', 'paddy', 'ধান'], type: 'fungal', symptoms: ['brown_spots', 'yellowing', 'stunted'], env: { temp: [25, 30] },
    name: ['Brown spot (rice)', 'ধানের বাদামি দাগ রোগ'], sev: 'medium',
    treat: ['Correct nutrient shortage (potash, zinc), spray mancozeb or propiconazole as per label.', 'পটাশ ও জিংকের ঘাটতি পূরণ করুন, লেবেল অনুযায়ী ম্যানকোজেব বা প্রোপিকোনাজল স্প্রে করুন।'],
    prevent: ['Seed treatment and balanced fertiliser reduce spread.', 'বীজ শোধন ও সুষম সার প্রয়োগে রোগ কমে।'] },
  { id: 'sheath_blight', crops: ['rice', 'paddy', 'ধান'], type: 'fungal', symptoms: ['dark_lesions', 'rot', 'wilting'], env: { hum: [85, 100], temp: [28, 34] },
    name: ['Sheath blight', 'শীথ ব্লাইট'], sev: 'high',
    treat: ['Reduce plant density, drain water, spray hexaconazole or validamycin as per label.', 'চারার ঘনত্ব কমান, পানি সরান, লেবেল অনুযায়ী হেক্সাকোনাজল বা ভ্যালিডামাইসিন দিন।'],
    prevent: ['Wider spacing and avoiding heavy nitrogen keep canopy dry.', 'বেশি ফাঁক রেখে রোপণ ও কম নাইট্রোজেন ব্যবহার করুন।'] },
  { id: 'late_blight', crops: ['potato', 'tomato', 'আলু', 'টমেটো'], type: 'fungal', symptoms: ['dark_lesions', 'rot', 'brown_spots', 'wilting'], env: { hum: [85, 100], temp: [10, 24], wet: true },
    name: ['Late blight', 'নাবিধ্বসা (লেট ব্লাইট)'], sev: 'high',
    treat: ['Spray metalaxyl+mancozeb or cymoxanil as per label every 7 days in humid weather; remove infected plants.', 'আর্দ্র আবহাওয়ায় লেবেল অনুযায়ী মেটালাক্সিল+ম্যানকোজেব বা সাইমোক্সানিল ৭ দিন পরপর স্প্রে করুন; আক্রান্ত গাছ সরান।'],
    prevent: ['Use certified seed, avoid overhead irrigation, earth-up potato mounds.', 'প্রত্যয়িত বীজ ব্যবহার করুন, উপর থেকে সেচ এড়ান, আলুর গোড়ায় মাটি দিন।'] },
  { id: 'early_blight', crops: ['potato', 'tomato', 'আলু', 'টমেটো'], type: 'fungal', symptoms: ['brown_spots', 'yellowing', 'edge_drying'], env: { temp: [24, 29] },
    name: ['Early blight', 'আগাম ধ্বসা (আর্লি ব্লাইট)'], sev: 'medium',
    treat: ['Remove lower infected leaves; spray mancozeb or chlorothalonil as per label.', 'নিচের আক্রান্ত পাতা সরান; লেবেল অনুযায়ী ম্যানকোজেব বা ক্লোরোথ্যালোনিল স্প্রে করুন।'],
    prevent: ['Rotate crops and mulch to stop soil splash.', 'ফসল পর্যায়ক্রম করুন ও মালচিং করুন।'] },
  { id: 'leaf_curl_virus', crops: ['tomato', 'chilli', 'chili', 'টমেটো', 'মরিচ'], type: 'viral', symptoms: ['curling', 'stunted', 'yellowing'], env: { temp: [25, 36] },
    name: ['Leaf curl virus (whitefly-borne)', 'পাতা কোঁকড়ানো ভাইরাস'], sev: 'high',
    treat: ['No cure: uproot badly infected plants, control whitefly with yellow sticky traps and neem or imidacloprid as per label.', 'প্রতিকার নেই: মারাত্মক আক্রান্ত গাছ তুলে ফেলুন, হলুদ আঠালো ফাঁদ, নিম বা লেবেল অনুযায়ী ইমিডাক্লোপ্রিড দিয়ে সাদা মাছি দমন করুন।'],
    prevent: ['Use net-covered seedbeds and resistant varieties.', 'নেট দিয়ে ঢাকা বীজতলা ও প্রতিরোধী জাত ব্যবহার করুন।'] },
  { id: 'powdery_mildew', crops: ['*'], type: 'fungal', symptoms: ['white_powder', 'yellowing'], env: { hum: [50, 80], temp: [20, 30] },
    name: ['Powdery mildew', 'পাউডারি মিলডিউ'], sev: 'medium',
    treat: ['Spray wettable sulphur or hexaconazole as per label; improve air flow.', 'লেবেল অনুযায়ী ভেজা সালফার বা হেক্সাকোনাজল স্প্রে করুন; বাতাস চলাচল বাড়ান।'],
    prevent: ['Avoid crowding and late-evening irrigation.', 'ঘন করে রোপণ ও সন্ধ্যায় সেচ এড়ান।'] },
  { id: 'bacterial_wilt', crops: ['tomato', 'brinjal', 'eggplant', 'potato', 'chilli', 'টমেটো', 'বেগুন', 'আলু', 'মরিচ'], type: 'bacterial', symptoms: ['wilting', 'rot', 'stunted'], env: { temp: [28, 36], wet: true },
    name: ['Bacterial wilt', 'ব্যাকটেরিয়াজনিত ঢলে পড়া'], sev: 'high',
    treat: ['Remove and burn wilted plants, avoid moving water from infected plots, apply lime to soil.', 'ঢলে পড়া গাছ তুলে পুড়িয়ে ফেলুন, আক্রান্ত জমির পানি অন্য জমিতে নেবেন না, মাটিতে চুন দিন।'],
    prevent: ['Rotate with rice or maize for 2–3 seasons; use grafted seedlings.', '২–৩ মৌসুম ধান বা ভুট্টার সাথে ফসল পর্যায়ক্রম করুন।'] },
  { id: 'aphids', crops: ['*'], type: 'pest', symptoms: ['curling', 'yellowing', 'stunted'], env: { hum: [40, 75], temp: [18, 30] },
    name: ['Aphid infestation', 'জাব পোকার আক্রমণ'], sev: 'medium',
    treat: ['Spray soapy water or neem oil; use imidacloprid only if heavy, per label.', 'সাবান পানি বা নিম তেল স্প্রে করুন; বেশি হলে লেবেল অনুযায়ী ইমিডাক্লোপ্রিড।'],
    prevent: ['Encourage ladybirds, use yellow traps, remove weeds.', 'লেডি বার্ড পোকা রক্ষা করুন, হলুদ ফাঁদ ও আগাছা পরিষ্কার করুন।'] },
  { id: 'fruit_borer', crops: ['brinjal', 'eggplant', 'tomato', 'chilli', 'বেগুন', 'টমেটো', 'মরিচ'], type: 'pest', symptoms: ['holes', 'wilting', 'rot'], env: { temp: [25, 35] },
    name: ['Shoot and fruit borer', 'ডগা ও ফল ছিদ্রকারী পোকা'], sev: 'high',
    treat: ['Cut and destroy wilted shoots and bored fruits; use pheromone traps; spray spinosad or emamectin as per label.', 'ঢলে পড়া ডগা ও ছিদ্র ফল কেটে নষ্ট করুন; ফেরোমন ফাঁদ ব্যবহার করুন; লেবেল অনুযায়ী স্পিনোসাড বা ইমামেকটিন দিন।'],
    prevent: ['Collect infested fruit weekly; avoid continuous cropping.', 'প্রতি সপ্তাহে আক্রান্ত ফল সংগ্রহ করুন; একই জমিতে ধারাবাহিক চাষ এড়ান।'] },
  { id: 'nitrogen_deficiency', crops: ['*'], type: 'nutrient', symptoms: ['yellowing', 'stunted'], env: { dry: true },
    name: ['Nitrogen / nutrient deficiency', 'নাইট্রোজেন বা পুষ্টির ঘাটতি'], sev: 'low',
    treat: ['Top-dress urea in small split doses and test soil; also check for zinc or sulphur shortage.', 'অল্প অল্প করে ভাগে ইউরিয়া উপরি দিন ও মাটি পরীক্ষা করুন; জিংক বা সালফারের ঘাটতিও দেখুন।'],
    prevent: ['Add compost and follow a soil-test based fertiliser plan.', 'কম্পোস্ট দিন ও মাটি পরীক্ষা অনুযায়ী সার দিন।'] },
];

const T = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
const tables = [
  `CREATE TABLE IF NOT EXISTS disease_reports (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id INT UNSIGNED NOT NULL,
    crop VARCHAR(120) NOT NULL,
    image_path VARCHAR(255) NULL,
    symptoms TEXT NULL,
    sensor_data TEXT NULL,
    engine VARCHAR(30) NOT NULL DEFAULT 'rules',
    top_disease VARCHAR(160) NULL,
    confidence INT NULL,
    result MEDIUMTEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    INDEX idx_reports_user (user_id),
    CONSTRAINT fk_reports_user FOREIGN KEY (user_id) REFERENCES users(id)
      ON UPDATE CASCADE ON DELETE CASCADE
  ) ${T}`,

  `CREATE TABLE IF NOT EXISTS advisory_requests (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    farmer_id INT UNSIGNED NOT NULL,
    crop VARCHAR(120) NOT NULL,
    category VARCHAR(40) NOT NULL DEFAULT 'crop',
    question TEXT NOT NULL,
    status ENUM('open','answered') NOT NULL DEFAULT 'open',
    answer TEXT NULL,
    expert_id INT UNSIGNED NULL,
    answered_at TIMESTAMP NULL DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    INDEX idx_adv_req_farmer (farmer_id),
    INDEX idx_adv_req_status (status),
    CONSTRAINT fk_adv_req_farmer FOREIGN KEY (farmer_id) REFERENCES users(id)
      ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_adv_req_expert FOREIGN KEY (expert_id) REFERENCES users(id)
      ON UPDATE CASCADE ON DELETE SET NULL
  ) ${T}`,

  `CREATE TABLE IF NOT EXISTS advisory_tips (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    expert_id INT UNSIGNED NOT NULL,
    title VARCHAR(200) NOT NULL,
    crop VARCHAR(120) NULL,
    category VARCHAR(40) NOT NULL DEFAULT 'crop',
    body TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    INDEX idx_adv_tips_expert (expert_id),
    CONSTRAINT fk_adv_tips_expert FOREIGN KEY (expert_id) REFERENCES users(id)
      ON UPDATE CASCADE ON DELETE CASCADE
  ) ${T}`,
];

const REQ = `SELECT q.*, f.name AS farmer_name, f.district AS farmer_district, e.name AS expert_name
             FROM advisory_requests q JOIN users f ON f.id=q.farmer_id LEFT JOIN users e ON e.id=q.expert_id`;

module.exports = function mountAdvisory(app) {
  /* ───────────────────────── 3. AI DISEASE DETECTION ───────────────────────── */
  const UPLOAD_DIR = path.join(__dirname, '..', 'uploads', 'disease');
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  app.use('/api/uploads', express.static(path.join(__dirname, '..', 'uploads'), { index: false, dotfiles: 'deny', maxAge: '7d' }));

  const inRange = (x, r) => x != null && x >= r[0] && x <= r[1];
  function ruleEngine({ crop, symptoms, sensor, colors, hasImage }) {
    const S = {}; (symptoms || []).filter((s) => SYMPTOMS.includes(s)).forEach((s) => (S[s] = 1));
    const explicit = Object.keys(S).length;
    // Weak signals inferred from the photo's colour profile (basic screening only)
    if (colors) {
      if (colors.yellow > 0.12 && !S.yellowing) S.yellowing = 0.6;
      if (colors.brown > 0.08 && !S.brown_spots) S.brown_spots = 0.6;
      if (colors.dark > 0.05 && !S.dark_lesions) S.dark_lesions = 0.6;
      if (colors.white > 0.06 && !S.white_powder) S.white_powder = 0.6;
    }
    const evidence = Object.keys(S).length;
    const c = String(crop || '').toLowerCase();
    const env = sensor || {};
    const scored = DISEASES.map((d) => {
      const matched = d.symptoms.reduce((s, k) => s + (S[k] || 0), 0);
      const extra = Object.keys(S).filter((k) => !d.symptoms.includes(k)).length;
      const symScore = matched / d.symptoms.length;
      const cropMatch = d.crops.includes('*') ? 0.05 : d.crops.some((x) => c.includes(x)) ? 0.15 : -0.2;
      const checks = [];
      if (d.env.hum && env.humidity != null) checks.push(inRange(Number(env.humidity), d.env.hum));
      if (d.env.temp && env.air_temp != null) checks.push(inRange(Number(env.air_temp), d.env.temp));
      if (d.env.wet && env.soil_moisture != null) checks.push(Number(env.soil_moisture) >= 65);
      if (d.env.dry && env.soil_moisture != null) checks.push(Number(env.soil_moisture) < 30);
      const envScore = checks.length ? (checks.filter(Boolean).length / checks.length) * 0.15 : 0;
      const score = (evidence ? symScore * 0.62 : 0) + cropMatch + envScore - extra * 0.04 + (explicit ? 0.05 : 0);
      return { d, score, matched: d.symptoms.filter((k) => S[k]) };
    }).sort((a, b) => b.score - a.score);

    const top = scored.filter((x) => x.score > 0.3 && x.matched.length).slice(0, 3);
    const mk = (x) => ({ id: x.d.id, type: x.d.type, severity: x.d.sev, confidence: Math.max(10, Math.min(85, Math.round(x.score * 100))), name: { en: x.d.name[0], bn: x.d.name[1] },
      matched: x.matched, treatment: { en: x.d.treat[0], bn: x.d.treat[1] }, prevention: { en: x.d.prevent[0], bn: x.d.prevent[1] } });
    if (!top.length) {
      return { healthy: evidence === 0 && !hasImage ? null : true, diagnoses: [], mode: 'rules',
        notes: { en: evidence ? 'No strong match found. Add more symptoms or a clearer photo, or ask an expert.' : 'Not enough information to detect a disease. Tick the symptoms you see or upload a clear leaf photo.',
          bn: evidence ? 'জোরালো কোনো মিল পাওয়া যায়নি। আরও লক্ষণ যোগ করুন, পরিষ্কার ছবি দিন বা বিশেষজ্ঞকে জিজ্ঞাসা করুন।' : 'রোগ শনাক্ত করার মতো তথ্য নেই। যে লক্ষণ দেখছেন তা বেছে নিন বা পাতার পরিষ্কার ছবি দিন।' } };
    }
    return { healthy: false, diagnoses: top.map(mk), mode: 'rules',
      notes: { en: 'This is a screening result from symptoms, sensor and basic photo colour analysis. Confirm with an expert before spraying.', bn: 'এটি লক্ষণ, সেন্সর ও ছবির সাধারণ রঙ বিশ্লেষণভিত্তিক প্রাথমিক ফল। স্প্রে করার আগে বিশেষজ্ঞের সাথে নিশ্চিত হন।' } };
  }

  async function visionEngine({ crop, imageB64, mime, symptoms, sensor }) {
    const key = process.env.ANTHROPIC_API_KEY; if (!key || !imageB64) return null;
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 30000);
    try {
      const prompt = PROMPTS.diseaseVision({ crop, symptoms, sensor });
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST', signal: ctl.signal,
        headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model: process.env.AI_MODEL || 'claude-sonnet-4-6', max_tokens: 1500,
          messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: mime, data: imageB64 } }, { type: 'text', text: prompt }] }] }),
      });
      if (!r.ok) throw new Error('vision http ' + r.status);
      const j = await r.json();
      const text = (j.content || []).map((x) => x.text || '').join('');
      const out = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
      if (!Array.isArray(out.diagnoses)) throw new Error('bad shape');
      out.diagnoses = out.diagnoses.slice(0, 3).map((x) => ({ ...x, confidence: Math.max(1, Math.min(95, Math.round(Number(x.confidence) || 50))), matched: [] }));
      return { ...out, mode: 'ai-vision' };
    } catch (e) { console.warn('Vision engine unavailable, using rules:', e.message); return null; }
    finally { clearTimeout(timer); }
  }

  const bigJson = express.json({ limit: '8mb' });
  app.post('/api/disease/analyze', auth, allow('farmer', 'expert'), bigJson, wrap(async (req, res) => {
    const b = req.body || {};
    if (!b.crop?.trim()) return fail(res, 400, 'Please enter the crop name.');
    let sensor = b.sensor && typeof b.sensor === 'object' ? b.sensor : null;
    if (b.device_id) {
      const d = await db.get('SELECT * FROM iot_devices WHERE id=?', [b.device_id]);
      if (!d || (d.farmer_id !== req.user.id && req.user.role !== 'admin')) return fail(res, 403, 'This is not your device.');
      sensor = (await db.get(LATEST, [d.id])) || sensor;
    }
    const symptoms = Array.isArray(b.symptoms) ? b.symptoms.filter((s) => SYMPTOMS.includes(s)) : [];

    let imageFile = null, imageB64 = null, mime = null;
    if (b.image) {
      const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(b.image);
      if (!m) return fail(res, 400, 'Please upload a JPG, PNG or WebP photo.');
      const buf = Buffer.from(m[2], 'base64');
      if (buf.length > 5 * 1024 * 1024) return fail(res, 400, 'Photo is too large (max 5 MB).');
      mime = m[1]; imageB64 = m[2];
      const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
      imageFile = `${req.user.id}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
      fs.writeFileSync(path.join(UPLOAD_DIR, imageFile), buf);
    }
    if (!imageFile && !symptoms.length && !sensor) return fail(res, 400, 'Add a photo, tick symptoms, or choose a sensor device.');

    const colors = b.colors && typeof b.colors === 'object' ? b.colors : null;
    const result = (await visionEngine({ crop: b.crop, imageB64, mime, symptoms, sensor })) || ruleEngine({ crop: b.crop, symptoms, sensor, colors, hasImage: !!imageFile });
    const top = result.diagnoses?.[0];
    const ins = await db.run('INSERT INTO disease_reports(user_id,crop,image_path,symptoms,sensor_data,engine,top_disease,confidence,result) VALUES(?,?,?,?,?,?,?,?,?)',
      [req.user.id, b.crop.trim().slice(0, 120), imageFile, JSON.stringify(symptoms), sensor ? JSON.stringify(sensor) : null, result.mode, top ? (top.name?.en || '').slice(0, 160) : null, top ? top.confidence : null, JSON.stringify(result)]);
    res.status(201).json(await reportView(await db.get('SELECT r.*, u.name AS user_name FROM disease_reports r JOIN users u ON u.id=r.user_id WHERE r.id=?', [ins.insertId])));
  }));

  const safe = (s) => { try { return JSON.parse(s); } catch { return null; } };
  const reportView = (r) => ({ id: r.id, user_id: r.user_id, user_name: r.user_name, crop: r.crop, image: r.image_path ? `/api/uploads/disease/${r.image_path}` : null,
    symptoms: safe(r.symptoms) || [], engine: r.engine, top_disease: r.top_disease, confidence: r.confidence, result: safe(r.result), created_at: r.created_at });

  app.get('/api/disease/reports', auth, allow('farmer', 'expert', 'admin'), wrap(async (req, res) => {
    const own = req.user.role === 'farmer' || req.query.mine === '1';
    const rows = await db.all(`SELECT r.*, u.name AS user_name FROM disease_reports r JOIN users u ON u.id=r.user_id ${own ? 'WHERE r.user_id=?' : ''} ORDER BY r.id DESC LIMIT 50`, own ? [req.user.id] : []);
    res.json(rows.map(reportView));
  }));

  app.delete('/api/disease/reports/:id', auth, allow('farmer', 'expert', 'admin'), wrap(async (req, res) => {
    const r = await db.get('SELECT * FROM disease_reports WHERE id=?', [req.params.id]);
    if (!r) return fail(res, 404, 'Report not found.');
    if (r.user_id !== req.user.id && req.user.role !== 'admin') return fail(res, 403, 'This is not your report.');
    if (r.image_path) fs.unlink(path.join(UPLOAD_DIR, path.basename(r.image_path)), () => {});
    await db.run('DELETE FROM disease_reports WHERE id=?', [r.id]); res.json({ ok: true });
  }));

  app.get('/api/disease/meta', auth, (req, res) => res.json({ symptoms: SYMPTOMS, aiVision: !!process.env.ANTHROPIC_API_KEY }));

  /* ───────────────────────── 4. EXPERT ADVISORY ───────────────────────── */
  const CATS = ['crop', 'irrigation', 'fertilizer', 'pest', 'disease', 'harvest', 'market', 'farm'];

  app.get('/api/advisory/requests', auth, allow('farmer', 'expert', 'admin'), wrap(async (req, res) => {
    const where = [], args = [];
    if (req.user.role === 'farmer') { where.push('q.farmer_id=?'); args.push(req.user.id); }
    else if (req.user.role === 'expert') {
      if (req.query.scope === 'mine') { where.push('q.expert_id=?'); args.push(req.user.id); } else where.push("q.status='open'");
    }
    res.json(await db.all(`${REQ} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY q.id DESC LIMIT 100`, args));
  }));

  app.post('/api/advisory/requests', auth, allow('farmer'), wrap(async (req, res) => {
    const b = req.body || {};
    if (!b.crop?.trim()) return fail(res, 400, 'Please enter the crop name.');
    if (!b.question?.trim() || b.question.trim().length < 10) return fail(res, 400, 'Please describe your problem in at least 10 characters.');
    const r = await db.run('INSERT INTO advisory_requests(farmer_id,crop,category,question) VALUES(?,?,?,?)',
      [req.user.id, b.crop.trim().slice(0, 120), CATS.includes(b.category) ? b.category : 'crop', b.question.trim().slice(0, 2000)]);
    res.status(201).json(await db.get(`${REQ} WHERE q.id=?`, [r.insertId]));
  }));

  app.put('/api/advisory/requests/:id/answer', auth, allow('expert'), wrap(async (req, res) => {
    const a = (req.body?.answer || '').trim();
    if (a.length < 10) return fail(res, 400, 'Please write a helpful answer (at least 10 characters).');
    const q = await db.get('SELECT * FROM advisory_requests WHERE id=?', [req.params.id]);
    if (!q) return fail(res, 404, 'Question not found.');
    if (q.status === 'answered' && q.expert_id !== req.user.id) return fail(res, 403, 'Another expert has already answered this.');
    await db.run("UPDATE advisory_requests SET answer=?, status='answered', expert_id=?, answered_at=CURRENT_TIMESTAMP WHERE id=?", [a.slice(0, 4000), req.user.id, q.id]);
    res.json(await db.get(`${REQ} WHERE q.id=?`, [q.id]));
  }));

  app.delete('/api/advisory/requests/:id', auth, allow('farmer', 'admin'), wrap(async (req, res) => {
    const q = await db.get('SELECT * FROM advisory_requests WHERE id=?', [req.params.id]);
    if (!q) return fail(res, 404, 'Question not found.');
    if (q.farmer_id !== req.user.id && req.user.role !== 'admin') return fail(res, 403, 'This is not your question.');
    await db.run('DELETE FROM advisory_requests WHERE id=?', [q.id]); res.json({ ok: true });
  }));

  const TIP = `SELECT t.*, u.name AS expert_name FROM advisory_tips t JOIN users u ON u.id=t.expert_id`;
  app.get('/api/advisory/tips', auth, wrap(async (req, res) => {
    const q = `%${req.query.q || ''}%`;
    res.json(await db.all(`${TIP} WHERE (t.title LIKE ? OR t.crop LIKE ? OR t.body LIKE ?) ORDER BY t.id DESC LIMIT 100`, [q, q, q]));
  }));
  app.post('/api/advisory/tips', auth, allow('expert'), wrap(async (req, res) => {
    const b = req.body || {};
    if (!b.title?.trim()) return fail(res, 400, 'Please add a title.');
    if (!b.body?.trim() || b.body.trim().length < 20) return fail(res, 400, 'Please write at least 20 characters of advice.');
    const r = await db.run('INSERT INTO advisory_tips(expert_id,title,crop,category,body) VALUES(?,?,?,?,?)',
      [req.user.id, b.title.trim().slice(0, 200), (b.crop || '').trim().slice(0, 120), CATS.includes(b.category) ? b.category : 'crop', b.body.trim().slice(0, 3000)]);
    res.status(201).json(await db.get(`${TIP} WHERE t.id=?`, [r.insertId]));
  }));
  app.delete('/api/advisory/tips/:id', auth, allow('expert', 'admin'), wrap(async (req, res) => {
    const t = await db.get('SELECT * FROM advisory_tips WHERE id=?', [req.params.id]);
    if (!t) return fail(res, 404, 'Tip not found.');
    if (t.expert_id !== req.user.id && req.user.role !== 'admin') return fail(res, 403, 'This is not your tip.');
    await db.run('DELETE FROM advisory_tips WHERE id=?', [t.id]); res.json({ ok: true });
  }));
};

module.exports.tables = tables;
module.exports.REQ = REQ;
