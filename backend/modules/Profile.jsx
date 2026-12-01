// Profile.jsx — Module 1 · User profile: personal, contact and location info (Alok)
// Routes: GET/PUT /api/profile, PUT /api/profile/password
const { bcrypt, db, fail, publicUser, phoneOk, passOk, auth } = require('./common.js');

module.exports = function mountProfile(app) {
app.get('/api/profile', auth, (req, res) => res.json(publicUser(req.user)));

app.put('/api/profile', auth, async (req, res) => {
  const { name, phone, division, district, village, bio, language } = req.body || {};
  if (!name?.trim()) return fail(res, 400, 'Name cannot be empty.');
  if (!phoneOk(phone)) return fail(res, 400, 'Enter a valid mobile number.');

  await db.run(
    'UPDATE users SET name=?,phone=?,division=?,district=?,village=?,bio=?,language=? WHERE id=?',
    [name.trim(), phone, division || '', district || '', village || '', (bio || '').slice(0, 500), language === 'bn' ? 'bn' : 'en', req.user.id]
  );
  res.json(publicUser(await db.get('SELECT * FROM users WHERE id=?', [req.user.id])));
});

app.put('/api/profile/password', auth, async (req, res) => {
  const { current, next } = req.body || {};
  if (!bcrypt.compareSync(current || '', req.user.password_hash))
    return fail(res, 400, 'Current password is incorrect.');
  if (!passOk(next))
    return fail(res, 400, 'New password needs 8+ characters with letters and numbers.');
  await db.run('UPDATE users SET password_hash=? WHERE id=?', [bcrypt.hashSync(next, 10), req.user.id]);
  res.json({ ok: true });
});
};
