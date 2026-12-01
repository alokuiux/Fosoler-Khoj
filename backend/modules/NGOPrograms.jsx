// NGOPrograms.jsx — NGO role · Farmer-support programs: training, awareness, advisory, input support and more
// NGOs, banks and agricultural support organizations publish programs and manage who joined; farmers browse, enroll / leave and see their enrollments;
// admins verify organizations and remove inappropriate programs.
// Routes: /api/programs (list, create, update, delete, enroll, participants, remove participant), /api/ngo (profile, directory, verify)
const { fail, db, auth, allow } = require('./common.js');

const T = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
const tables = [
  `CREATE TABLE IF NOT EXISTS ngo_profiles (
    user_id INT UNSIGNED NOT NULL,
    organization VARCHAR(200) NOT NULL,
    focus VARCHAR(300) NULL,
    website VARCHAR(200) NULL,
    description VARCHAR(1000) NULL,
    reg_no VARCHAR(80) NULL,
    org_type VARCHAR(30) NOT NULL DEFAULT 'ngo',
    verified TINYINT(1) NOT NULL DEFAULT 0,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id),
    CONSTRAINT fk_ngo_profiles_user FOREIGN KEY (user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE
  ) ${T}`,

  `CREATE TABLE IF NOT EXISTS ngo_programs (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    ngo_id INT UNSIGNED NOT NULL,
    title VARCHAR(200) NOT NULL,
    type VARCHAR(30) NOT NULL DEFAULT 'training',
    description VARCHAR(2000) NULL,
    mode ENUM('in_person','online') NOT NULL DEFAULT 'in_person',
    division VARCHAR(80) NULL,
    district VARCHAR(80) NULL,
    venue VARCHAR(200) NULL,
    online_link VARCHAR(300) NULL,
    start_date DATE NOT NULL,
    end_date DATE NULL,
    seats INT UNSIGNED NULL,
    contact_phone VARCHAR(30) NULL,
    status ENUM('open','closed','completed','cancelled') NOT NULL DEFAULT 'open',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    INDEX idx_programs_ngo (ngo_id),
    INDEX idx_programs_start (start_date),
    CONSTRAINT fk_programs_ngo FOREIGN KEY (ngo_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE
  ) ${T}`,

  `CREATE TABLE IF NOT EXISTS program_enrollments (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    program_id INT UNSIGNED NOT NULL,
    farmer_id INT UNSIGNED NOT NULL,
    status ENUM('registered','cancelled') NOT NULL DEFAULT 'registered',
    message VARCHAR(300) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_enroll (program_id, farmer_id),
    INDEX idx_enroll_farmer (farmer_id),
    CONSTRAINT fk_enroll_program FOREIGN KEY (program_id) REFERENCES ngo_programs(id) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_enroll_farmer FOREIGN KEY (farmer_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE
  ) ${T}`,
];

const TYPES = ['training', 'awareness', 'advisory', 'input_support', 'financial_support', 'market_linkage', 'other'];
const ORG_TYPES = ['ngo', 'bank', 'agri_support', 'other'];
const linkOk = (s) => /^https?:\/\/\S+\.\S+/i.test(s || '');
const PROGRAM_STATUS = ['open', 'closed', 'completed', 'cancelled'];
const dateOk = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');

const ENROLLED = "(SELECT COUNT(*) FROM program_enrollments e WHERE e.program_id=p.id AND e.status='registered')";
const PROGRAM = (viewerId) => `SELECT p.*, DATE_FORMAT(p.start_date,'%Y-%m-%d') AS start_day, DATE_FORMAT(p.end_date,'%Y-%m-%d') AS end_day,
    u.name AS ngo_name, COALESCE(np.organization, u.name) AS organization, COALESCE(np.verified,0) AS verified, ${ENROLLED} AS enrolled,
    (SELECT e.status FROM program_enrollments e WHERE e.program_id=p.id AND e.farmer_id=${Number(viewerId) || 0}) AS my_status
  FROM ngo_programs p JOIN users u ON u.id=p.ngo_id LEFT JOIN ngo_profiles np ON np.user_id=p.ngo_id`;

function validProgram(b) {
  const title = (b.title || '').trim();
  if (title.length < 4) return 'Please give the program a clear title (at least 4 letters).';
  if (!TYPES.includes(b.type)) return 'Please choose a program type.';
  if (!dateOk(b.start_date)) return 'Please choose the start date.';
  if (b.end_date && (!dateOk(b.end_date) || b.end_date < b.start_date)) return 'The end date must be on or after the start date.';
  if (b.seats !== '' && b.seats != null && !(Number(b.seats) >= 1)) return 'Seats must be 1 or more (leave empty for unlimited).';
  if (b.mode === 'online') { if (!linkOk((b.online_link || '').trim())) return 'Please add the online meeting link (it must start with http:// or https://).'; }
  else if ((b.venue || '').trim().length < 3) return 'Please add the venue where the program will be held.';
  return null;
}
const programValues = (b, fallbackPhone) => [b.title.trim().slice(0, 200), b.type, (b.description || '').trim().slice(0, 2000) || null, b.mode === 'online' ? 'online' : 'in_person',
  (b.division || '').trim().slice(0, 80) || null, (b.district || '').trim().slice(0, 80) || null, b.mode === 'online' ? null : (b.venue || '').trim().slice(0, 200) || null,
  b.mode === 'online' ? (b.online_link || '').trim().slice(0, 300) : null, b.start_date, b.end_date || null, b.seats === '' || b.seats == null ? null : Math.floor(Number(b.seats)), ((b.contact_phone || '').trim() || fallbackPhone || '').slice(0, 30) || null];


/* The online meeting link is only shown to the organization that owns the program, admins, and farmers who joined it. */
function shape(row, user) {
  if (!row) return row;
  const allowed = user.role === 'admin' || row.ngo_id === user.id || row.my_status === 'registered';
  const out = { ...row, has_link: !!row.online_link };
  if (!allowed) out.online_link = null;
  return out;
}
const shapeAll = (rows, user) => rows.map((r) => shape(r, user));
const one = async (id, user) => shape(await db.get(`${PROGRAM(user.id)} WHERE p.id=?`, [id]), user);

module.exports = function mountNGOPrograms(app) {
  /* ─────────── NGO organisation profile ─────────── */
  app.get('/api/ngo/profile', auth, allow('ngo'), async (req, res) => {
    try { res.json((await db.get('SELECT * FROM ngo_profiles WHERE user_id=?', [req.user.id])) || { user_id: req.user.id, organization: req.user.name, focus: '', website: '', description: '', reg_no: '', org_type: 'ngo', verified: 0 }); }
    catch (e) { console.error(e); fail(res, 500, 'Could not load the organization profile.'); }
  });

  app.put('/api/ngo/profile', auth, allow('ngo'), async (req, res) => {
    try {
      const b = req.body || {}, org = (b.organization || '').trim();
      if (org.length < 2) return fail(res, 400, 'Please enter the organization name.');
      const web = (b.website || '').trim();
      if (web && !linkOk(web)) return fail(res, 400, 'The website must start with http:// or https://');
      const v = [org.slice(0, 200), (b.focus || '').trim().slice(0, 300) || null, web.slice(0, 200) || null, (b.description || '').trim().slice(0, 1000) || null, (b.reg_no || '').trim().slice(0, 80) || null, ORG_TYPES.includes(b.org_type) ? b.org_type : 'ngo'];
      await db.run('INSERT INTO ngo_profiles(user_id,organization,focus,website,description,reg_no,org_type) VALUES(?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE organization=VALUES(organization),focus=VALUES(focus),website=VALUES(website),description=VALUES(description),reg_no=VALUES(reg_no),org_type=VALUES(org_type)', [req.user.id, ...v]);
      res.json(await db.get('SELECT * FROM ngo_profiles WHERE user_id=?', [req.user.id]));
    } catch (e) { console.error(e); fail(res, 500, 'Could not save the organization profile.'); }
  });

  app.get('/api/ngo', auth, async (req, res) => {
    try {
      res.json(await db.all(`SELECT u.id, u.name, u.district, COALESCE(np.organization,u.name) AS organization, np.focus, np.website, np.description, COALESCE(np.org_type,'ngo') AS org_type, np.reg_no, COALESCE(np.verified,0) AS verified,
        (SELECT COUNT(*) FROM ngo_programs p WHERE p.ngo_id=u.id AND p.status='open') AS open_programs,
        (SELECT COUNT(*) FROM ngo_programs p WHERE p.ngo_id=u.id) AS total_programs
        FROM users u LEFT JOIN ngo_profiles np ON np.user_id=u.id WHERE u.role='ngo' AND u.status='active' ORDER BY verified DESC, organization LIMIT 100`));
    } catch (e) { console.error(e); fail(res, 500, 'Could not load NGOs.'); }
  });

  app.patch('/api/ngo/:id/verify', auth, allow('admin'), async (req, res) => {
    try {
      const u = await db.get("SELECT id, name FROM users WHERE id=? AND role='ngo'", [Number(req.params.id) || 0]);
      if (!u) return fail(res, 404, 'NGO not found.');
      const verified = req.body?.verified ? 1 : 0;
      await db.run('INSERT INTO ngo_profiles(user_id,organization,verified) VALUES(?,?,?) ON DUPLICATE KEY UPDATE verified=VALUES(verified)', [u.id, u.name, verified]);
      res.json({ ok: true, verified });
    } catch (e) { console.error(e); fail(res, 500, 'Could not update the NGO.'); }
  });

  /* ─────────── programs ─────────── */
  app.get('/api/programs', auth, allow('farmer', 'ngo', 'admin'), async (req, res) => {
    try {
      const where = [], args = [];
      if (req.query.mine === '1' && req.user.role === 'ngo') { where.push('p.ngo_id=?'); args.push(req.user.id); }
      else if (req.query.joined === '1') where.push(`EXISTS (SELECT 1 FROM program_enrollments e WHERE e.program_id=p.id AND e.farmer_id=${Number(req.user.id)} AND e.status='registered')`);
      else if (req.user.role !== 'admin') where.push("p.status IN ('open','closed','completed')");
      if (TYPES.includes(req.query.type)) { where.push('p.type=?'); args.push(req.query.type); }
      if (['online', 'in_person'].includes(req.query.mode)) { where.push('p.mode=?'); args.push(req.query.mode); }
      const place = (req.query.place || '').trim();
      if (place) { where.push('(p.district LIKE ? OR p.division LIKE ?)'); args.push(`%${place}%`, `%${place}%`); }
      if (req.query.upcoming === '1') where.push("p.status='open' AND COALESCE(p.end_date,p.start_date) >= CURDATE()");
      const q = (req.query.q || '').trim();
      if (q) { where.push('(p.title LIKE ? OR p.description LIKE ? OR p.district LIKE ? OR u.name LIKE ? OR np.organization LIKE ?)'); args.push(...Array(5).fill(`%${q}%`)); }
      res.json(shapeAll(await db.all(`${PROGRAM(req.user.id)} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY (p.status='open') DESC, p.start_date ASC, p.id DESC LIMIT 200`, args), req.user));
    } catch (e) { console.error(e); fail(res, 500, 'Could not load programs.'); }
  });

  app.post('/api/programs', auth, allow('ngo', 'admin'), async (req, res) => {
    try {
      const b = req.body || {}, bad = validProgram(b);
      if (bad) return fail(res, 400, bad);
      const r = await db.run('INSERT INTO ngo_programs(ngo_id,title,type,description,mode,division,district,venue,online_link,start_date,end_date,seats,contact_phone) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', [req.user.id, ...programValues(b, req.user.phone)]);
      res.status(201).json(await one(r.insertId, req.user));
    } catch (e) { console.error(e); fail(res, 500, 'Could not create the program.'); }
  });

  app.put('/api/programs/:id', auth, allow('ngo', 'admin'), async (req, res) => {
    try {
      const p = await db.get('SELECT * FROM ngo_programs WHERE id=?', [Number(req.params.id) || 0]);
      if (!p) return fail(res, 404, 'Program not found.');
      if (p.ngo_id !== req.user.id) return fail(res, 403, 'This is not your program.');
      const b = req.body || {}, bad = validProgram(b);
      if (bad) return fail(res, 400, bad);
      const status = PROGRAM_STATUS.includes(b.status) ? b.status : p.status;
      const enrolled = await db.get("SELECT COUNT(*) AS n FROM program_enrollments WHERE program_id=? AND status='registered'", [p.id]);
      const seats = b.seats === '' || b.seats == null ? null : Math.floor(Number(b.seats));
      if (seats != null && seats < Number(enrolled.n)) return fail(res, 400, `${enrolled.n} farmers have already joined, so seats cannot be less than that.`);
      await db.run('UPDATE ngo_programs SET title=?,type=?,description=?,mode=?,division=?,district=?,venue=?,online_link=?,start_date=?,end_date=?,seats=?,contact_phone=?,status=? WHERE id=?', [...programValues(b, req.user.phone), status, p.id]);
      res.json(await one(p.id, req.user));
    } catch (e) { console.error(e); fail(res, 500, 'Could not update the program.'); }
  });

  /* Quick status change (close enrollment, reopen, mark completed) without re-sending the whole form. */
  app.patch('/api/programs/:id/status', auth, allow('ngo', 'admin'), async (req, res) => {
    try {
      const p = await db.get('SELECT * FROM ngo_programs WHERE id=?', [Number(req.params.id) || 0]);
      if (!p) return fail(res, 404, 'Program not found.');
      if (p.ngo_id !== req.user.id) return fail(res, 403, 'This is not your program.');
      if (!PROGRAM_STATUS.includes(req.body?.status)) return fail(res, 400, 'Choose a valid status.');
      await db.run('UPDATE ngo_programs SET status=? WHERE id=?', [req.body.status, p.id]);
      res.json(await one(p.id, req.user));
    } catch (e) { console.error(e); fail(res, 500, 'Could not update the program.'); }
  });

  app.delete('/api/programs/:id', auth, allow('ngo', 'admin'), async (req, res) => {
    try {
      const p = await db.get('SELECT * FROM ngo_programs WHERE id=?', [Number(req.params.id) || 0]);
      if (!p) return fail(res, 404, 'Program not found.');
      if (req.user.role !== 'admin' && p.ngo_id !== req.user.id) return fail(res, 403, 'This is not your program.');
      await db.run('DELETE FROM ngo_programs WHERE id=?', [p.id]);
      res.json({ ok: true });
    } catch (e) { console.error(e); fail(res, 500, 'Could not delete the program.'); }
  });

  app.get('/api/programs/:id/participants', auth, allow('ngo', 'admin'), async (req, res) => {
    try {
      const p = await db.get('SELECT * FROM ngo_programs WHERE id=?', [Number(req.params.id) || 0]);
      if (!p) return fail(res, 404, 'Program not found.');
      if (req.user.role !== 'admin' && p.ngo_id !== req.user.id) return fail(res, 403, 'This is not your program.');
      res.json(await db.all("SELECT u.id, u.name, u.phone, u.division, u.district, u.village, e.message, e.created_at FROM program_enrollments e JOIN users u ON u.id=e.farmer_id WHERE e.program_id=? AND e.status='registered' ORDER BY e.id", [p.id]));
    } catch (e) { console.error(e); fail(res, 500, 'Could not load participants.'); }
  });

  /* The organization (or an admin) can remove a participant, e.g. a duplicate or no-show. */
  app.delete('/api/programs/:id/participants/:farmerId', auth, allow('ngo', 'admin'), async (req, res) => {
    try {
      const p = await db.get('SELECT * FROM ngo_programs WHERE id=?', [Number(req.params.id) || 0]);
      if (!p) return fail(res, 404, 'Program not found.');
      if (req.user.role !== 'admin' && p.ngo_id !== req.user.id) return fail(res, 403, 'This is not your program.');
      const r = await db.run("UPDATE program_enrollments SET status='cancelled' WHERE program_id=? AND farmer_id=? AND status='registered'", [p.id, Number(req.params.farmerId) || 0]);
      if (!r.affectedRows) return fail(res, 404, 'This farmer is not enrolled.');
      res.json({ ok: true });
    } catch (e) { console.error(e); fail(res, 500, 'Could not remove the participant.'); }
  });

  /* ─────────── farmer enrollment ─────────── */
  app.post('/api/programs/:id/enroll', auth, allow('farmer'), async (req, res) => {
    try {
      const p = await db.get('SELECT *, (COALESCE(end_date, start_date) < CURDATE()) AS ended FROM ngo_programs WHERE id=?', [Number(req.params.id) || 0]);
      if (!p) return fail(res, 404, 'Program not found.');
      if (p.status !== 'open') return fail(res, 400, 'This program is not open for enrollment.');
      if (Number(p.ended)) return fail(res, 400, 'This program has already ended.');
      const have = await db.get('SELECT * FROM program_enrollments WHERE program_id=? AND farmer_id=?', [p.id, req.user.id]);
      if (have && have.status === 'registered') return fail(res, 409, 'You have already joined this program.');
      if (p.seats != null) {
        const c = await db.get("SELECT COUNT(*) AS n FROM program_enrollments WHERE program_id=? AND status='registered'", [p.id]);
        if (Number(c.n) >= Number(p.seats)) return fail(res, 409, 'Sorry, all seats are taken.');
      }
      const msg = (req.body?.message || '').trim().slice(0, 300) || null;
      if (have) await db.run("UPDATE program_enrollments SET status='registered', message=? WHERE id=?", [msg, have.id]);
      else await db.run('INSERT INTO program_enrollments(program_id,farmer_id,message) VALUES(?,?,?)', [p.id, req.user.id, msg]);
      res.status(201).json(await one(p.id, req.user));
    } catch (e) { console.error(e); fail(res, 500, 'Could not join the program.'); }
  });

  app.delete('/api/programs/:id/enroll', auth, allow('farmer'), async (req, res) => {
    try {
      const r = await db.run("UPDATE program_enrollments SET status='cancelled' WHERE program_id=? AND farmer_id=? AND status='registered'", [Number(req.params.id) || 0, req.user.id]);
      if (!r.affectedRows) return fail(res, 404, 'You are not enrolled in this program.');
      res.json(await one(Number(req.params.id), req.user));
    } catch (e) { console.error(e); fail(res, 500, 'Could not leave the program.'); }
  });
};

module.exports.tables = tables;
module.exports.TYPES = TYPES;
module.exports.ORG_TYPES = ORG_TYPES;
