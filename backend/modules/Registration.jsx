// Registration.jsx — Module 1 · Registration & secure login (Snigdha)
// Routes: POST /api/auth/register, POST /api/auth/login
const { bcrypt, rateLimit, db, ROLES, fail, publicUser, sign, phoneOk, passOk } = require('./common.js');

module.exports = function mountRegistration(app) {
app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, email, phone, password, role, organization, org_type } = req.body || {};
    if (!name?.trim() || name.trim().length < 2) return fail(res, 400, 'Please enter your full name.');
    if (!/^\S+@\S+\.\S+$/.test(email || '')) return fail(res, 400, 'Please enter a valid email address.');
    if (!phoneOk(phone)) return fail(res, 400, 'Enter a valid Bangladeshi mobile number (e.g. 01712345678).');
    if (!passOk(password)) return fail(res, 400, 'Password needs 8+ characters with letters and numbers.');
    if (!ROLES.includes(role)) return fail(res, 400, 'Please choose your role.');

    const normalizedEmail = email.toLowerCase().trim();
    if (await db.get('SELECT 1 FROM users WHERE email=?', [normalizedEmail]))
      return fail(res, 409, 'This email is already registered. Try logging in.');

    const result = await db.run(
      'INSERT INTO users(name,email,phone,password_hash,role) VALUES(?,?,?,?,?)',
      [name.trim(), normalizedEmail, phone, bcrypt.hashSync(password, 10), role]
    );
    // Organizations (NGO / bank / agricultural support) also get an organization profile, which an admin can later verify.
    if (role === 'ngo') {
      const org = (organization || '').trim() || name.trim();
      const kind = ['ngo', 'bank', 'agri_support', 'other'].includes(org_type) ? org_type : 'ngo';
      await db.run('INSERT INTO ngo_profiles(user_id,organization,org_type) VALUES(?,?,?)', [result.insertId, org.slice(0, 200), kind]);
    }
    const u = await db.get('SELECT * FROM users WHERE id=?', [result.insertId]);
    res.status(201).json({ token: sign(u), user: publicUser(u) });
  } catch (e) {
    console.error(e);
    fail(res, 500, 'Could not create account. Please try again.');
  }
});

app.post('/api/auth/login',
  rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, message: { error: 'Too many attempts. Try again in 15 minutes.' } }),
  async (req, res) => {
    try {
      const { email, password, role } = req.body || {};
      const u = await db.get('SELECT * FROM users WHERE email=?', [(email || '').toLowerCase().trim()]);
      if (!u || !bcrypt.compareSync(password || '', u.password_hash))
        return fail(res, 401, 'Email or password is incorrect.');
      if (role && u.role !== role)
        return fail(res, 403, `This account is registered as ${u.role}. Please use the correct login panel.`);
      if (u.status !== 'active') return fail(res, 403, 'Your account is suspended. Please contact admin.');
      res.json({ token: sign(u), user: publicUser(u) });
    } catch (e) {
      console.error(e);
      fail(res, 500, 'Login failed. Please try again.');
    }
  }
);
};
