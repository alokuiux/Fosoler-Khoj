// Orders.jsx — Marketplace · Crop orders: ordering and tracking between farmers and buyers (Alok)
// Routes: /api/orders (POST, GET, summary, :id, PATCH :id/status). Tables: orders, order_events (created in db.js).
const { db, fail, auth, allow } = require('./common.js');

module.exports = function mountOrders(app) {
// ───────────── Marketplace: crop orders (buyer ⇄ farmer) ─────────────
// Ordering and tracking. Uses the new `orders` / `order_events` tables; existing tables keep their structure.
// A listing's quantity is only reduced when the farmer ACCEPTS an order (and restored if an accepted order is cancelled).
const ORDER_STATUSES = ['pending', 'accepted', 'shipped', 'delivered', 'rejected', 'cancelled'];
const ORDER_RULES = { // who may move an order from one status to another
  farmer: { pending: ['accepted', 'rejected'], accepted: ['shipped', 'cancelled'], shipped: ['delivered'] },
  buyer: { pending: ['cancelled'], accepted: ['cancelled'], shipped: ['delivered'] }
};
const ORD = `SELECT o.*, b.name AS buyer_name, b.phone AS buyer_phone, f.name AS farmer_name, f.phone AS farmer_phone
             FROM orders o JOIN users b ON b.id=o.buyer_id JOIN users f ON f.id=o.farmer_id`;
const orderEvent = (id, status, actor, note) =>
  db.run('INSERT INTO order_events(order_id,status,actor_id,note) VALUES(?,?,?,?)', [id, status, actor, (note || '').slice(0, 300) || null]);

app.post('/api/orders', auth, allow('buyer'), async (req, res) => {
  try {
    const b = req.body || {};
    const l = await db.get('SELECT * FROM listings WHERE id=?', [Number(b.listing_id) || 0]);
    if (!l || l.status !== 'available') return fail(res, 404, 'This crop is no longer available.');
    const qty = Number(b.quantity);
    if (!(qty > 0)) return fail(res, 400, 'Order quantity must be more than 0.');
    if (qty > Number(l.quantity)) return fail(res, 400, `Only ${Number(l.quantity)} ${l.unit} available.`);
    const method = b.delivery_method === 'pickup' ? 'pickup' : 'delivery';
    const address = (b.delivery_address || '').trim().slice(0, 300);
    if (method === 'delivery' && address.length < 5) return fail(res, 400, 'Please enter a delivery address.');
    const pay = ['cash', 'bkash', 'nagad'].includes(b.payment_method) ? b.payment_method : 'cash';
    const open = await db.get("SELECT COUNT(*) AS n FROM orders WHERE buyer_id=? AND status IN ('pending','accepted','shipped')", [req.user.id]);
    if (Number(open.n) >= 30) return fail(res, 400, 'You have too many open orders. Please wait for some to finish.');

    const total = Math.round(qty * Number(l.price) * 100) / 100;
    const r = await db.run(
      'INSERT INTO orders(listing_id,buyer_id,farmer_id,crop_name,unit,price,quantity,total,delivery_method,delivery_address,payment_method,note) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
      [l.id, req.user.id, l.farmer_id, l.crop_name, l.unit, Number(l.price), qty, total, method, address, pay, (b.note || '').trim().slice(0, 500)]
    );
    await orderEvent(r.insertId, 'pending', req.user.id, 'Order placed');
    res.status(201).json(await db.get(`${ORD} WHERE o.id=?`, [r.insertId]));
  } catch (e) {
    console.error(e);
    fail(res, 500, 'Could not place the order. Please try again.');
  }
});

app.get('/api/orders', auth, allow('buyer', 'farmer', 'admin'), async (req, res) => {
  try {
    const where = [], args = [];
    if (req.user.role === 'buyer') { where.push('o.buyer_id=?'); args.push(req.user.id); }
    if (req.user.role === 'farmer') { where.push('o.farmer_id=?'); args.push(req.user.id); }
    if (ORDER_STATUSES.includes(req.query.status)) { where.push('o.status=?'); args.push(req.query.status); }
    const q = (req.query.q || '').trim();
    if (q) { where.push('(o.crop_name LIKE ? OR b.name LIKE ? OR f.name LIKE ?)'); args.push(`%${q}%`, `%${q}%`, `%${q}%`); }
    res.json(await db.all(`${ORD} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY o.id DESC LIMIT 200`, args));
  } catch (e) {
    console.error(e);
    fail(res, 500, 'Could not load orders.');
  }
});

app.get('/api/orders/summary', auth, allow('buyer', 'farmer', 'admin'), async (req, res) => {
  try {
    const col = req.user.role === 'buyer' ? 'buyer_id' : req.user.role === 'farmer' ? 'farmer_id' : null;
    const rows = await db.all(`SELECT status, COUNT(*) AS n, COALESCE(SUM(total),0) AS amount FROM orders ${col ? 'WHERE ' + col + '=?' : ''} GROUP BY status`, col ? [req.user.id] : []);
    const counts = Object.fromEntries(ORDER_STATUSES.map((s) => [s, 0]));
    let delivered = 0, total = 0;
    for (const r of rows) { counts[r.status] = Number(r.n); total += Number(r.n); if (r.status === 'delivered') delivered = Number(r.amount); }
    res.json({ counts, total, active: counts.pending + counts.accepted + counts.shipped, deliveredAmount: delivered });
  } catch (e) {
    console.error(e);
    fail(res, 500, 'Could not load the order summary.');
  }
});

app.get('/api/orders/:id', auth, allow('buyer', 'farmer', 'admin'), async (req, res) => {
  try {
    const o = await db.get(`${ORD} WHERE o.id=?`, [Number(req.params.id) || 0]);
    if (!o) return fail(res, 404, 'Order not found.');
    if (req.user.role !== 'admin' && o.buyer_id !== req.user.id && o.farmer_id !== req.user.id) return fail(res, 403, 'This is not your order.');
    const events = await db.all('SELECT e.*, u.name AS actor_name FROM order_events e LEFT JOIN users u ON u.id=e.actor_id WHERE e.order_id=? ORDER BY e.id', [o.id]);
    res.json({ ...o, events });
  } catch (e) {
    console.error(e);
    fail(res, 500, 'Could not load the order.');
  }
});

app.patch('/api/orders/:id/status', auth, allow('buyer', 'farmer'), async (req, res) => {
  try {
    const o = await db.get('SELECT * FROM orders WHERE id=?', [Number(req.params.id) || 0]);
    if (!o) return fail(res, 404, 'Order not found.');
    const side = req.user.role === 'farmer' && o.farmer_id === req.user.id ? 'farmer' : req.user.role === 'buyer' && o.buyer_id === req.user.id ? 'buyer' : null;
    if (!side) return fail(res, 403, 'This is not your order.');
    const to = req.body?.status;
    const reason = (req.body?.reason || '').trim().slice(0, 300);
    if (!(ORDER_RULES[side][o.status] || []).includes(to)) return fail(res, 400, `This order cannot be changed from "${o.status}" to "${to}".`);
    if ((to === 'rejected' || to === 'cancelled') && reason.length < 3) return fail(res, 400, 'Please give a short reason.');

    if (to === 'accepted') { // reserve stock; atomic so two orders can never take the same kilos
      if (!o.listing_id) return fail(res, 409, 'The crop listing no longer exists.');
      const r = await db.run("UPDATE listings SET quantity=quantity-? WHERE id=? AND status='available' AND quantity>=?", [o.quantity, o.listing_id, o.quantity]);
      if (!r.affectedRows) return fail(res, 409, 'Not enough stock left in the listing to accept this order.');
      await db.run("UPDATE listings SET status='sold' WHERE id=? AND quantity<=0", [o.listing_id]);
    }
    const upd = await db.run('UPDATE orders SET status=?, reason=? WHERE id=? AND status=?', [to, reason || null, o.id, o.status]);
    if (!upd.affectedRows) return fail(res, 409, 'This order was just updated. Please refresh.');
    if (to === 'cancelled' && o.status === 'accepted' && o.listing_id) { // give the stock back
      await db.run("UPDATE listings SET status='available' WHERE id=? AND status='sold' AND quantity<=0", [o.listing_id]);
      await db.run('UPDATE listings SET quantity=quantity+? WHERE id=?', [o.quantity, o.listing_id]);
    }
    await orderEvent(o.id, to, req.user.id, reason);
    res.json(await db.get(`${ORD} WHERE o.id=?`, [o.id]));
  } catch (e) {
    console.error(e);
    fail(res, 500, 'Could not update the order. Please try again.');
  }
});
};
