// Weather.jsx — Module 2 · Weather information, 7-day forecast and farm decision advice (Zim)
// Routes: GET /api/weather/districts, GET /api/weather (Open-Meteo, no API key needed).
const { auth, wrap } = require('./common.js');

// ───────────── Reference data ─────────────
// Static reference data for Module 2: district coordinates, weather codes,
// seasonal crop tips and the disease knowledge base used by the rule engine.

const DISTRICTS = {
  Dhaka: [23.8103, 90.4125], Gazipur: [23.9999, 90.4203], Narayanganj: [23.6238, 90.5], Tangail: [24.2513, 89.9167],
  Manikganj: [23.8617, 90.0003], Munshiganj: [23.5422, 90.5305], Narsingdi: [23.9322, 90.7151], Faridpur: [23.607, 89.8429],
  Gopalganj: [23.005, 89.8266], Madaripur: [23.1641, 90.1896], Shariatpur: [23.2423, 90.4348], Kishoreganj: [24.4449, 90.7766],
  Chattogram: [22.3569, 91.7832], "Cox's Bazar": [21.4272, 92.0058], Cumilla: [23.4607, 91.1809], Noakhali: [22.8696, 91.0995],
  Feni: [23.0159, 91.3976], Brahmanbaria: [23.9571, 91.1115], Chandpur: [23.2332, 90.6712], Lakshmipur: [22.9425, 90.8412],
  Bandarban: [22.1953, 92.2184], Rangamati: [22.7324, 92.2985], Khagrachhari: [23.1193, 91.9847],
  Rajshahi: [24.3745, 88.6042], Natore: [24.4206, 89.0], Naogaon: [24.7936, 88.9318], Chapainawabganj: [24.5965, 88.2775],
  Pabna: [24.0064, 89.2372], Bogura: [24.8465, 89.3773], Sirajganj: [24.4534, 89.7006], Joypurhat: [25.0968, 89.0227],
  Khulna: [22.8456, 89.5403], Jashore: [23.1664, 89.2081], Satkhira: [22.7185, 89.0705], Bagerhat: [22.6602, 89.7856],
  Kushtia: [23.9013, 89.1205], Jhenaidah: [23.5448, 89.1539], Magura: [23.4873, 89.4199], Narail: [23.1725, 89.5127],
  Chuadanga: [23.6401, 88.8418], Meherpur: [23.7622, 88.6318],
  Barishal: [22.701, 90.3535], Bhola: [22.6859, 90.6482], Patuakhali: [22.3596, 90.3299], Pirojpur: [22.5841, 89.972],
  Jhalokati: [22.6406, 90.1987], Barguna: [22.1591, 90.1126],
  Sylhet: [24.8949, 91.8687], Moulvibazar: [24.4829, 91.7774], Habiganj: [24.3745, 91.4156], Sunamganj: [25.0658, 91.4073],
  Rangpur: [25.7439, 89.2752], Dinajpur: [25.6217, 88.6354], Thakurgaon: [26.0337, 88.4616], Panchagarh: [26.3411, 88.5542],
  Nilphamari: [25.9317, 88.856], Lalmonirhat: [25.9923, 89.2847], Kurigram: [25.8054, 89.6361], Gaibandha: [25.3297, 89.543],
  Mymensingh: [24.7471, 90.4203], Jamalpur: [24.9375, 89.9372], Netrokona: [24.87, 90.7279], Sherpur: [25.0204, 90.0153],
};
const ALIAS = { comilla: 'Cumilla', chittagong: 'Chattogram', bogra: 'Bogura', jessore: 'Jashore', barisal: 'Barishal',
  coxsbazar: "Cox's Bazar", "cox's bazar": "Cox's Bazar", chapainawabganj: 'Chapainawabganj', nawabganj: 'Chapainawabganj',
  chittagongdivision: 'Chattogram', jhenaidah: 'Jhenaidah', jhenidah: 'Jhenaidah', moulvibazar: 'Moulvibazar', maulvibazar: 'Moulvibazar' };
const DIVISION_HQ = { Dhaka: 'Dhaka', Chattogram: 'Chattogram', Rajshahi: 'Rajshahi', Khulna: 'Khulna', Barishal: 'Barishal',
  Sylhet: 'Sylhet', Rangpur: 'Rangpur', Mymensingh: 'Mymensingh' };

const clean = (s) => String(s || '').toLowerCase().replace(/district|zila|জেলা/g, '').replace(/[^a-z' ]/g, '').trim();
function resolveLocation(district, division) {
  const lookup = (name) => {
    const c = clean(name);
    if (!c) return null;
    if (ALIAS[c] || ALIAS[c.replace(/[ ']/g, '')]) return ALIAS[c] || ALIAS[c.replace(/[ ']/g, '')];
    return Object.keys(DISTRICTS).find((d) => clean(d) === c) || null;
  };
  const d = lookup(district) || lookup(DIVISION_HQ[division] || division) || 'Dhaka';
  return { name: d, lat: DISTRICTS[d][0], lng: DISTRICTS[d][1] };
}

const WMO = [
  [[0], 'Clear sky', 'পরিষ্কার আকাশ', '☀️'], [[1], 'Mostly clear', 'প্রায় পরিষ্কার', '🌤️'], [[2], 'Partly cloudy', 'আংশিক মেঘলা', '⛅'],
  [[3], 'Overcast', 'মেঘাচ্ছন্ন', '☁️'], [[45, 48], 'Fog', 'কুয়াশা', '🌫️'], [[51, 53, 55, 56, 57], 'Drizzle', 'গুঁড়িগুঁড়ি বৃষ্টি', '🌦️'],
  [[61, 63, 80, 81], 'Rain', 'বৃষ্টি', '🌧️'], [[65, 66, 67, 82], 'Heavy rain', 'ভারী বৃষ্টি', '🌧️'], [[95, 96, 99], 'Thunderstorm', 'বজ্রসহ বৃষ্টি', '⛈️'],
];
const wmo = (c) => { const r = WMO.find(([codes]) => codes.includes(c)) || WMO[3]; return { en: r[1], bn: r[2], icon: r[3] }; };

// Bangladesh crop calendar tip per month (index 0 = January)
const MONTH_TIPS = [
  ['Boro rice seedlings are in the field: keep 2–3 cm water and protect from cold fog.', 'বোরো ধানের চারা মাঠে: ২–৩ সেমি পানি রাখুন এবং শীতের কুয়াশা থেকে রক্ষা করুন।'],
  ['Top-dress boro with urea and watch for blast on foggy mornings. Harvest mustard and potato.', 'বোরোতে ইউরিয়া উপরি প্রয়োগ করুন, কুয়াশায় ব্লাস্ট লক্ষ্য রাখুন। সরিষা ও আলু তুলুন।'],
  ['Prepare Aus land and sow jute. Harvest winter vegetables and store potatoes in cold storage.', 'আউশের জমি প্রস্তুত করুন ও পাট বুনুন। শীতের সবজি তুলুন, আলু হিমাগারে রাখুন।'],
  ['Boro heading stage: keep water, avoid spraying in strong sun. Sow Aus and early vegetables.', 'বোরোর থোড় অবস্থায় পানি রাখুন, কড়া রোদে স্প্রে এড়ান। আউশ ও আগাম সবজি বুনুন।'],
  ['Harvest boro quickly before pre-monsoon storms. Dry grain to 14% moisture before storing.', 'কালবৈশাখীর আগে দ্রুত বোরো কাটুন। সংরক্ষণের আগে ধান ১৪% আর্দ্রতায় শুকান।'],
  ['Monsoon begins: prepare Aman seedbeds and drain waterlogged fields. Sow jute if not done.', 'বর্ষা শুরু: আমনের বীজতলা তৈরি করুন, জলাবদ্ধ জমির পানি নিষ্কাশন করুন।'],
  ['Transplant Aman seedlings. Keep drainage clear and scout for stem borer and BPH.', 'আমন রোপণ করুন। নিষ্কাশন পরিষ্কার রাখুন, মাজরা ও বাদামি গাছফড়িং লক্ষ্য করুন।'],
  ['Aman tillering: apply urea in splits. Harvest jute and ret in clean water.', 'আমনের কুশি পর্যায়ে ভাগে ভাগে ইউরিয়া দিন। পাট কেটে পরিষ্কার পানিতে জাগ দিন।'],
  ['Watch for bacterial leaf blight after heavy rain. Prepare land for winter vegetables.', 'ভারী বৃষ্টির পর ব্যাকটেরিয়াজনিত পাতা পোড়া লক্ষ্য করুন। শীতের সবজির জমি প্রস্তুত করুন।'],
  ['Aman flowering to harvest. Sow early potato, mustard and winter vegetables after harvest.', 'আমন ফুল থেকে কাটার সময়। কাটার পর আগাম আলু, সরিষা ও শীতের সবজি বুনুন।'],
  ['Harvest Aman, dry grain well. Sow potato, wheat, mustard and vegetables. Prepare Boro seedbeds.', 'আমন কেটে ভালো করে শুকান। আলু, গম, সরিষা ও সবজি বুনুন। বোরোর বীজতলা করুন।'],
  ['Transplant Boro in cold-safe seedbeds, protect seedlings with polythene at night.', 'বোরো রোপণ করুন; রাতে চারা পলিথিন দিয়ে ঢেকে ঠান্ডা থেকে বাঁচান।'],
];

// ---- Disease knowledge base ----
// symptoms: codes the farmer can tick; env: favourable conditions (hum %, temp °C, wet = rainy/wet soil)

const wxCache = new Map();

function buildAdvice(cur, d) {
  const out = [];
  const add = (type, level, tEn, tBn, xEn, xBn) => out.push({ type, level, title: { en: tEn, bn: tBn }, text: { en: xEn, bn: xBn } });
  const rain = (i) => d[i]?.rain || 0;
  const rain48 = rain(0) + rain(1), rain3 = rain(0) + rain(1) + rain(2);
  const prob48 = Math.max(d[0]?.prob || 0, d[1]?.prob || 0);
  const windMax = Math.max(d[0]?.wind || 0, d[1]?.wind || 0);

  // Irrigation
  if (rain48 >= 10 || prob48 >= 70)
    add('irrigation', 'good', 'Hold irrigation', 'সেচ বন্ধ রাখুন', `Rain is likely (about ${rain48.toFixed(0)} mm in 48 hours). Skip irrigation to save water and avoid waterlogging.`, `আগামী ৪৮ ঘণ্টায় প্রায় ${rain48.toFixed(0)} মিমি বৃষ্টির সম্ভাবনা। পানি বাঁচাতে ও জলাবদ্ধতা এড়াতে সেচ দেবেন না।`);
  else if (rain3 < 2 && d[0]?.tmax >= 32)
    add('irrigation', 'warn', 'Irrigate soon', 'শিগগির সেচ দিন', `No rain expected for 3 days and it is hot (up to ${d[0].tmax.toFixed(0)}°C). Irrigate early morning or evening to cut evaporation.`, `৩ দিন বৃষ্টি নেই, তাপমাত্রা ${d[0].tmax.toFixed(0)}°C পর্যন্ত। বাষ্পীভবন কমাতে ভোরে বা সন্ধ্যায় সেচ দিন।`);
  else
    add('irrigation', 'good', 'Normal irrigation', 'স্বাভাবিক সেচ', 'No extreme weather ahead. Check soil moisture by hand and irrigate only if the top 5 cm is dry.', 'আবহাওয়া স্বাভাবিক। মাটির ওপরের ৫ সেমি শুকনো হলেই সেচ দিন।');

  // Harvest
  const dry = d.slice(0, 4).findIndex((x) => x.rain < 1 && x.prob <= 30);
  if (dry === 0) add('harvest', 'good', 'Good harvest day today', 'আজ ফসল কাটার ভালো দিন', 'Dry weather today. Harvest mature crops and dry them in the sun the same day.', 'আজ আবহাওয়া শুকনো। পাকা ফসল কাটুন এবং একই দিনে রোদে শুকান।');
  else if (dry > 0) add('harvest', 'warn', `Best harvest day: ${d[dry].date}`, `ফসল কাটার সেরা দিন: ${d[dry].date}`, 'Rain is possible before then. Harvest only fully mature crops now and keep cut produce covered.', 'এর আগে বৃষ্টির সম্ভাবনা আছে। শুধু পুরো পাকা ফসল কাটুন এবং কাটা ফসল ঢেকে রাখুন।');
  else add('harvest', 'danger', 'No dry window for 4 days', '৪ দিন শুকনো সময় নেই', 'Harvest only what is ready in rain gaps, thresh under cover and dry grain quickly to avoid sprouting and mould.', 'বৃষ্টির ফাঁকে শুধু পাকা ফসল কাটুন, ঢাকা জায়গায় মাড়াই করুন এবং ধান দ্রুত শুকান।');

  // Spraying
  if (windMax >= 25 || prob48 >= 60) add('spray', 'warn', 'Postpone spraying', 'স্প্রে পিছিয়ে দিন', 'Wind or rain would wash away or drift the spray. Wait for a calm, dry spell.', 'বাতাস বা বৃষ্টিতে স্প্রে ভেসে বা ধুয়ে যাবে। শান্ত ও শুকনো সময়ের অপেক্ষা করুন।');
  else add('spray', 'good', 'Good spraying conditions', 'স্প্রে করার ভালো সময়', 'Low wind and little rain. Spray early morning, and follow label doses and waiting periods.', 'বাতাস কম, বৃষ্টি কম। ভোরে স্প্রে করুন এবং লেবেলের মাত্রা ও অপেক্ষার সময় মানুন।');

  // Alerts
  if (d.slice(0, 3).some((x) => x.rain >= 50)) add('alert', 'danger', 'Heavy rain alert', 'ভারী বৃষ্টির সতর্কতা', 'Clear drainage channels, raise seedbeds, and move harvested crops and inputs to high, dry places.', 'নিষ্কাশন নালা পরিষ্কার করুন, বীজতলা উঁচু করুন এবং কাটা ফসল ও উপকরণ উঁচু শুকনো জায়গায় রাখুন।');
  if (d[0]?.tmax >= 36) add('alert', 'danger', 'Extreme heat', 'তীব্র গরম', 'Mulch the soil, irrigate in cool hours, and avoid field work at noon.', 'মালচিং করুন, ঠান্ডা সময়ে সেচ দিন এবং দুপুরে মাঠে কাজ এড়ান।');
  else if (d[0]?.tmax >= 33) add('alert', 'warn', 'Heat stress risk', 'গরমের চাপ', 'Watch for leaf wilting at midday. Light mulch and evening irrigation help.', 'দুপুরে পাতা নেতিয়ে পড়ছে কিনা দেখুন। হালকা মালচ ও সন্ধ্যায় সেচ উপকারী।');
  if (Math.min(...d.slice(0, 3).map((x) => x.tmin)) <= 12) add('alert', 'warn', 'Cold night risk', 'ঠান্ডা রাতের ঝুঁকি', 'Cover seedlings with polythene at night and irrigate lightly in the evening to hold warmth.', 'রাতে চারা পলিথিনে ঢাকুন এবং সন্ধ্যায় হালকা সেচ দিন।');
  if ((cur.humidity >= 85 && cur.temp >= 20 && cur.temp <= 32) || rain3 >= 15)
    add('disease', 'warn', 'Fungal and bacterial disease risk', 'ছত্রাক ও ব্যাকটেরিয়া রোগের ঝুঁকি', 'Warm and humid weather favours blast, blight and mildew. Scout your field and use Disease Check if you see spots.', 'উষ্ণ ও আর্দ্র আবহাওয়ায় ব্লাস্ট, ধ্বসা ও মিলডিউ বাড়ে। মাঠ দেখুন, দাগ দেখলে রোগ শনাক্তকরণ ব্যবহার করুন।');

  // Seasonal crop management
  const m = new Date().getMonth();
  add('crop', 'info', 'Crop management this month', 'এ মাসের ফসল ব্যবস্থাপনা', MONTH_TIPS[m][0], MONTH_TIPS[m][1]);
  return out;
}

const sampleWeather = (loc) => {
  const day = (i) => { const dt = new Date(Date.now() + i * 864e5); return dt.toISOString().slice(0, 10); };
  const codes = [2, 1, 61, 3, 0, 2, 1];
  return {
    current: { temp: 29, humidity: 74, wind: 9, precip: 0, ...wmo(2) },
    daily: codes.map((c, i) => ({ date: day(i), code: c, ...wmo(c), tmax: 32 - (i % 3), tmin: 23 + (i % 2), rain: c === 61 ? 8 : 0, prob: c === 61 ? 70 : 10, wind: 12, et0: 4.2 })),
    source: 'sample',
  };
};

async function fetchWeather(loc) {
  const key = loc.name; const hit = wxCache.get(key);
  if (hit && Date.now() - hit.at < 15 * 60 * 1000) return hit.data;
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lng}` +
    '&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,weather_code' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,et0_fao_evapotranspiration' +
    '&timezone=Asia%2FDhaka&forecast_days=7';
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (!r.ok) throw new Error('weather http ' + r.status);
    const j = await r.json();
    const data = {
      current: { temp: j.current.temperature_2m, humidity: j.current.relative_humidity_2m, wind: j.current.wind_speed_10m, precip: j.current.precipitation, ...wmo(j.current.weather_code) },
      daily: j.daily.time.map((t, i) => ({ date: t, code: j.daily.weather_code[i], ...wmo(j.daily.weather_code[i]), tmax: j.daily.temperature_2m_max[i], tmin: j.daily.temperature_2m_min[i],
        rain: j.daily.precipitation_sum[i] || 0, prob: j.daily.precipitation_probability_max[i] || 0, wind: j.daily.wind_speed_10m_max[i] || 0, et0: j.daily.et0_fao_evapotranspiration?.[i] ?? null })),
      source: 'open-meteo',
    };
    wxCache.set(key, { at: Date.now(), data });
    return data;
  } finally { clearTimeout(timer); }
}

module.exports = function mountWeather(app) {
  app.get('/api/weather/districts', auth, (req, res) => res.json(Object.keys(DISTRICTS).sort()));

  app.get('/api/weather', auth, wrap(async (req, res) => {
    const loc = resolveLocation(req.query.district || req.user.district, req.user.division);
    let w;
    try { w = await fetchWeather(loc); } catch (e) { console.warn('Weather fetch failed, using sample:', e.message); w = sampleWeather(loc); }
    res.json({ location: loc.name, ...w, advice: buildAdvice(w.current, w.daily) });
  }));
};

module.exports.fetchWeather = fetchWeather;
module.exports.resolveLocation = resolveLocation;
module.exports.buildAdvice = buildAdvice;
