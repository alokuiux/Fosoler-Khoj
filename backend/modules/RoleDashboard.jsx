// RoleDashboard.jsx — Module 1 · Role dashboards for farmer, buyer, expert, supplier, NGO and admin (Zim)
// Routes: GET /api/dashboard, GET /api/admin/stats, GET/PATCH /api/admin/users.
const { db, fail, publicUser, auth, allow, wrap } = require('./common.js');
const { deviceView } = require('./IoTMonitoring.js');
const { REQ } = require('./Advisory.js');

module.exports = function mountRoleDashboard(app) {
app.get('/api/admin/stats', auth, allow('admin'), async (req, res) => {
  // mysql2 returns an object for SELECT ... AS n
  const c = async (sql) => {
    const row = await db.get(sql);
    return Number(row?.n || 0);
  };
  res.json({
    users: await c("SELECT COUNT(*) AS n FROM users WHERE role!='admin'"),
    farmers: await c("SELECT COUNT(*) AS n FROM users WHERE role='farmer'"),
    buyers: await c("SELECT COUNT(*) AS n FROM users WHERE role='buyer'"),
    listings: await c('SELECT COUNT(*) AS n FROM listings'),
    active: await c("SELECT COUNT(*) AS n FROM listings WHERE status='available'")
  });
});

app.get('/api/admin/users', auth, allow('admin'), async (req, res) => {
  const q = `%${req.query.q || ''}%`;
  const users = await db.all('SELECT * FROM users WHERE name LIKE ? OR email LIKE ? ORDER BY id DESC', [q, q]);
  res.json(users.map(publicUser));
});

app.patch('/api/admin/users/:id', auth, allow('admin'), async (req, res) => {
  if (Number(req.params.id) === req.user.id) return fail(res, 400, 'You cannot change your own account status.');
  const s = req.body?.status;
  if (!['active', 'suspended'].includes(s)) return fail(res, 400, 'Invalid status.');
  await db.run('UPDATE users SET status=? WHERE id=?', [s, req.params.id]);
  res.json({ ok: true });
});


  const count = async (sql, args = []) => Number((await db.get(sql, args))?.n || 0);

  app.get('/api/dashboard', auth, wrap(async (req, res) => {
    const u = req.user, role = u.role;
    if (role === 'farmer') {
      const devs = await db.all('SELECT * FROM iot_devices WHERE farmer_id=?', [u.id]);
      const views = await Promise.all(devs.map(deviceView));
      return res.json({
        role, listings: {
          total: await count('SELECT COUNT(*) AS n FROM listings WHERE farmer_id=?', [u.id]),
          available: await count("SELECT COUNT(*) AS n FROM listings WHERE farmer_id=? AND status='available'", [u.id]),
          sold: await count("SELECT COUNT(*) AS n FROM listings WHERE farmer_id=? AND status='sold'", [u.id]) },
        devices: { total: views.length, online: views.filter((v) => v.online).length, alerts: views.flatMap((v) => v.alerts.map((a) => ({ ...a, device: v.name }))).slice(0, 4) },
        advisory: { open: await count("SELECT COUNT(*) AS n FROM advisory_requests WHERE farmer_id=? AND status='open'", [u.id]), answered: await count("SELECT COUNT(*) AS n FROM advisory_requests WHERE farmer_id=? AND status='answered'", [u.id]) },
        reports: await count('SELECT COUNT(*) AS n FROM disease_reports WHERE user_id=?', [u.id]),
        programs: await count("SELECT COUNT(*) AS n FROM program_enrollments WHERE farmer_id=? AND status='registered'", [u.id]),
        pumps: { total: await count('SELECT COUNT(*) AS n FROM water_pumps WHERE farmer_id=?', [u.id]), running: await count("SELECT COUNT(*) AS n FROM water_pumps WHERE farmer_id=? AND desired_state='on'", [u.id]) },
        latestAnswer: (await db.get(`${REQ} WHERE q.farmer_id=? AND q.status='answered' ORDER BY q.answered_at DESC LIMIT 1`, [u.id])) || null,
      });
    }
    if (role === 'buyer') {
      return res.json({ role,
        available: await count("SELECT COUNT(*) AS n FROM listings WHERE status='available'"),
        farmers: await count("SELECT COUNT(DISTINCT farmer_id) AS n FROM listings WHERE status='available'"),
        topCrops: await db.all("SELECT crop_name, COUNT(*) AS listings, SUM(quantity) AS qty, MIN(price) AS min_price, MAX(unit) AS unit FROM listings WHERE status='available' GROUP BY crop_name ORDER BY listings DESC, qty DESC LIMIT 5"),
        latest: await db.all("SELECT l.*, u.name AS farmer_name FROM listings l JOIN users u ON u.id=l.farmer_id WHERE l.status='available' ORDER BY l.id DESC LIMIT 4") });
    }
    if (role === 'expert') {
      return res.json({ role,
        open: await count("SELECT COUNT(*) AS n FROM advisory_requests WHERE status='open'"),
        answered: await count('SELECT COUNT(*) AS n FROM advisory_requests WHERE expert_id=?', [u.id]),
        tips: await count('SELECT COUNT(*) AS n FROM advisory_tips WHERE expert_id=?', [u.id]),
        reports: await count('SELECT COUNT(*) AS n FROM disease_reports'),
        recentOpen: await db.all(`${REQ} WHERE q.status='open' ORDER BY q.id DESC LIMIT 4`) });
    }
    if (role === 'supplier') {
      return res.json({ role,
        farmers: await count("SELECT COUNT(*) AS n FROM users WHERE role='farmer' AND status='active'"),
        crops: await count('SELECT COUNT(DISTINCT crop_name) AS n FROM listings'),
        topCrops: await db.all('SELECT crop_name, COUNT(*) AS listings, SUM(quantity) AS qty, MAX(unit) AS unit FROM listings GROUP BY crop_name ORDER BY listings DESC, qty DESC LIMIT 6'),
        regions: await db.all("SELECT COALESCE(NULLIF(district,''),'Unspecified') AS district, COUNT(*) AS farmers FROM users WHERE role='farmer' GROUP BY COALESCE(NULLIF(district,''),'Unspecified') ORDER BY farmers DESC LIMIT 6"),
        problems: await db.all('SELECT category, COUNT(*) AS n FROM advisory_requests GROUP BY category ORDER BY n DESC LIMIT 4'),
        products: await count("SELECT COUNT(*) AS n FROM input_products WHERE supplier_id=? AND status='active'", [u.id]),
        outOfStock: await count("SELECT COUNT(*) AS n FROM input_products WHERE supplier_id=? AND status='active' AND stock<=0", [u.id]),
        pendingOrders: await count("SELECT COUNT(*) AS n FROM input_orders WHERE supplier_id=? AND status='pending'", [u.id]),
        deliveredValue: Number((await db.get("SELECT COALESCE(SUM(total),0) AS n FROM input_orders WHERE supplier_id=? AND status='delivered'", [u.id])).n) });
    }
    if (role === 'ngo') {
      return res.json({ role,
        programs: await count('SELECT COUNT(*) AS n FROM loan_programs WHERE organization_id=?', [u.id]),
        pending: await count("SELECT COUNT(*) AS n FROM loan_applications a JOIN loan_programs p ON p.id=a.program_id WHERE p.organization_id=? AND a.status='pending'", [u.id]),
        activeLoans: await count("SELECT COUNT(*) AS n FROM loans WHERE organization_id=? AND status IN ('active','overdue')", [u.id]),
        outstanding: Number((await db.get("SELECT COALESCE(SUM(remaining_balance),0) n FROM loans WHERE organization_id=? AND remaining_balance>0", [u.id])).n),
        repayments: Number((await db.get("SELECT COALESCE(SUM(r.amount),0) n FROM loan_repayments r JOIN loans l ON l.id=r.loan_id WHERE l.organization_id=?", [u.id])).n),
        overdue: await count("SELECT COUNT(*) AS n FROM loans WHERE organization_id=? AND status='overdue'", [u.id]),
        verified: Number((await db.get('SELECT verified FROM ngo_profiles WHERE user_id=?', [u.id]))?.verified || 0)
      });
    }
    // admin
    return res.json({ role,
      users: await count("SELECT COUNT(*) AS n FROM users WHERE role!='admin'"),
      byRole: await db.all("SELECT role, COUNT(*) AS n FROM users WHERE role!='admin' GROUP BY role"),
      listings: await count('SELECT COUNT(*) AS n FROM listings'), active: await count("SELECT COUNT(*) AS n FROM listings WHERE status='available'"),
      devices: await count('SELECT COUNT(*) AS n FROM iot_devices'), readings: await count('SELECT COUNT(*) AS n FROM sensor_readings'),
      pumps: { registered: await count('SELECT COUNT(*) AS n FROM water_pumps'), claimed: await count('SELECT COUNT(*) AS n FROM water_pumps WHERE farmer_id IS NOT NULL') },
      reports: await count('SELECT COUNT(*) AS n FROM disease_reports'),
      inputOrders: await count('SELECT COUNT(*) AS n FROM input_orders'), programs: await count('SELECT COUNT(*) AS n FROM ngo_programs'), priceRecords: await count('SELECT COUNT(*) AS n FROM market_prices'),
      questions: await count('SELECT COUNT(*) AS n FROM advisory_requests'), openQuestions: await count("SELECT COUNT(*) AS n FROM advisory_requests WHERE status='open'"),
      recentUsers: (await db.all('SELECT id,name,email,role,status,created_at FROM users ORDER BY id DESC LIMIT 5')) });
  }));
};
