const { fail, db, auth, allow } = require('./common.js');

const INPUT_CATEGORIES = ['seed', 'fertilizer', 'pesticide', 'tool', 'irrigation', 'feed', 'other'];
const STATUSES = ['pending', 'accepted', 'shipped', 'delivered', 'rejected', 'cancelled'];
const BUYER_ROLES = ['farmer', 'buyer', 'ngo'];
const RULES = {
  supplier: { pending: ['accepted', 'rejected'], accepted: ['shipped', 'cancelled'], shipped: ['delivered'] },
  buyer: { pending: ['cancelled'], accepted: ['cancelled'], shipped: ['delivered'] },
};
const PROD = `SELECT p.*, u.name AS supplier_name, u.phone AS supplier_phone, u.district AS supplier_district
              FROM input_products p JOIN users u ON u.id=p.supplier_id`;
const ORD = `SELECT o.*, b.name AS buyer_name, b.phone AS buyer_phone, s.name AS supplier_name, s.phone AS supplier_phone
             FROM input_orders o JOIN users b ON b.id=o.buyer_id JOIN users s ON s.id=o.supplier_id`;
const event = (id, status, actor, note) =>
  db.run('INSERT INTO input_order_events(order_id,status,actor_id,note) VALUES(?,?,?,?)', [id, status, actor, (note || '').slice(0, 300) || null]);

function validProduct(b) {
  const name = (b.name || '').trim(), price = Number(b.price), stock = Number(b.stock);
  if (name.length < 2) return 'Please enter the product name.';
  if (!INPUT_CATEGORIES.includes(b.category)) return 'Please choose a category.';
  if (!(price > 0)) return 'Price must be more than 0.';
  if (!(stock >= 0)) return 'Stock cannot be negative.';
  if (!(b.unit || '').trim()) return 'Please enter the unit (kg, packet, piece…).';
  return null;
}
const productValues = (b) => [(b.name || '').trim().slice(0, 160), b.category, (b.brand || '').trim().slice(0, 120) || null, (b.description || '').trim().slice(0, 600) || null,
  Number(b.price), (b.unit || '').trim().slice(0, 30), Number(b.stock), (b.location || '').trim().slice(0, 200) || null];

module.exports = function mountInputStore(app) {
  app.get('/api/inputs', auth, async (req, res) => {
    try {
      const where = [], args = [];
      if (req.query.mine === '1' && req.user.role === 'supplier') { where.push('p.supplier_id=?'); args.push(req.user.id); }
      else where.push("p.status='active'");
      if (INPUT_CATEGORIES.includes(req.query.category)) { where.push('p.category=?'); args.push(req.query.category); }
      const q = (req.query.q || '').trim();
      if (q) { where.push('(p.name LIKE ? OR p.brand LIKE ? OR p.description LIKE ? OR u.name LIKE ?)'); args.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`); }
      res.json(await db.all(`${PROD} WHERE ${where.join(' AND ')} ORDER BY p.id DESC LIMIT 200`, args));
    } catch (e) { console.error(e); fail(res, 500, 'Could not load products.'); }
  });

  app.post('/api/inputs', auth, allow('supplier'), async (req, res) => {
    try {
      const b = req.body || {}, bad = validProduct(b);
      if (bad) return fail(res, 400, bad);
      const r = await db.run('INSERT INTO input_products(supplier_id,name,category,brand,description,price,unit,stock,location) VALUES(?,?,?,?,?,?,?,?,?)', [req.user.id, ...productValues(b)]);
      res.status(201).json(await db.get(`${PROD} WHERE p.id=?`, [r.insertId]));
    } catch (e) { console.error(e); fail(res, 500, 'Could not save the product.'); }
  });

  app.put('/api/inputs/:id', auth, allow('supplier'), async (req, res) => {
    try {
      const p = await db.get('SELECT * FROM input_products WHERE id=?', [Number(req.params.id) || 0]);
      if (!p) return fail(res, 404, 'Product not found.');
      if (p.supplier_id !== req.user.id) return fail(res, 403, 'This is not your product.');
      const b = req.body || {}, bad = validProduct(b);
      if (bad) return fail(res, 400, bad);
      const status = b.status === 'hidden' ? 'hidden' : 'active';
      await db.run('UPDATE input_products SET name=?,category=?,brand=?,description=?,price=?,unit=?,stock=?,location=?,status=? WHERE id=?', [...productValues(b), status, p.id]);
      res.json(await db.get(`${PROD} WHERE p.id=?`, [p.id]));
    } catch (e) { console.error(e); fail(res, 500, 'Could not update the product.'); }
  });

  app.delete('/api/inputs/:id', auth, allow('supplier', 'admin'), async (req, res) => {
    try {
      const p = await db.get('SELECT * FROM input_products WHERE id=?', [Number(req.params.id) || 0]);
      if (!p) return fail(res, 404, 'Product not found.');
      if (req.user.role !== 'admin' && p.supplier_id !== req.user.id) return fail(res, 403, 'This is not your product.');
      await db.run('DELETE FROM input_products WHERE id=?', [p.id]);
      res.json({ ok: true });
    } catch (e) { console.error(e); fail(res, 500, 'Could not delete the product.'); }
  });

  app.post('/api/input-orders', auth, allow(...BUYER_ROLES), async (req, res) => {
    try {
      const b = req.body || {};
      const p = await db.get('SELECT * FROM input_products WHERE id=?', [Number(b.product_id) || 0]);
      if (!p || p.status !== 'active') return fail(res, 404, 'This product is no longer available.');
      const qty = Number(b.quantity);
      if (!(qty > 0)) return fail(res, 400, 'Order quantity must be more than 0.');
      if (qty > Number(p.stock)) return fail(res, 400, Number(p.stock) > 0 ? `Only ${Number(p.stock)} ${p.unit} in stock.` : 'This product is out of stock.');
      const method = b.delivery_method === 'pickup' ? 'pickup' : 'delivery';
      const address = (b.delivery_address || '').trim().slice(0, 300);
      if (method === 'delivery' && address.length < 5) return fail(res, 400, 'Please enter a delivery address.');
      const pay = ['cash', 'bkash', 'nagad'].includes(b.payment_method) ? b.payment_method : 'cash';
      const open = await db.get("SELECT COUNT(*) AS n FROM input_orders WHERE buyer_id=? AND status IN ('pending','accepted','shipped')", [req.user.id]);
      if (Number(open.n) >= 30) return fail(res, 400, 'You have too many open orders. Please wait for some to finish.');
      const total = Math.round(qty * Number(p.price) * 100) / 100;
      const r = await db.run(
        'INSERT INTO input_orders(product_id,buyer_id,supplier_id,product_name,category,unit,price,quantity,total,delivery_method,delivery_address,payment_method,note) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',
        [p.id, req.user.id, p.supplier_id, p.name, p.category, p.unit, Number(p.price), qty, total, method, address, pay, (b.note || '').trim().slice(0, 500)]);
      await event(r.insertId, 'pending', req.user.id, 'Order placed');
      res.status(201).json(await db.get(`${ORD} WHERE o.id=?`, [r.insertId]));
    } catch (e) { console.error(e); fail(res, 500, 'Could not place the order. Please try again.'); }
  });

  app.get('/api/input-orders', auth, allow(...BUYER_ROLES, 'supplier', 'admin'), async (req, res) => {
    try {
      const where = [], args = [];
      if (req.user.role === 'supplier') { where.push('o.supplier_id=?'); args.push(req.user.id); }
      else if (req.user.role !== 'admin') { where.push('o.buyer_id=?'); args.push(req.user.id); }
      if (STATUSES.includes(req.query.status)) { where.push('o.status=?'); args.push(req.query.status); }
      const q = (req.query.q || '').trim();
      if (q) { where.push('(o.product_name LIKE ? OR b.name LIKE ? OR s.name LIKE ?)'); args.push(`%${q}%`, `%${q}%`, `%${q}%`); }
      res.json(await db.all(`${ORD} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY o.id DESC LIMIT 200`, args));
    } catch (e) { console.error(e); fail(res, 500, 'Could not load orders.'); }
  });

  app.get('/api/input-orders/summary', auth, allow(...BUYER_ROLES, 'supplier', 'admin'), async (req, res) => {
    try {
      const col = req.user.role === 'supplier' ? 'supplier_id' : req.user.role === 'admin' ? null : 'buyer_id';
      const rows = await db.all(`SELECT status, COUNT(*) AS n, COALESCE(SUM(total),0) AS amount FROM input_orders ${col ? 'WHERE ' + col + '=?' : ''} GROUP BY status`, col ? [req.user.id] : []);
      const counts = Object.fromEntries(STATUSES.map((s) => [s, 0]));
      let delivered = 0, total = 0;
      for (const r of rows) { counts[r.status] = Number(r.n); total += Number(r.n); if (r.status === 'delivered') delivered = Number(r.amount); }
      res.json({ counts, total, active: counts.pending + counts.accepted + counts.shipped, deliveredAmount: delivered });
    } catch (e) { console.error(e); fail(res, 500, 'Could not load the order summary.'); }
  });

  app.get('/api/input-orders/:id', auth, allow(...BUYER_ROLES, 'supplier', 'admin'), async (req, res) => {
    try {
      const o = await db.get(`${ORD} WHERE o.id=?`, [Number(req.params.id) || 0]);
      if (!o) return fail(res, 404, 'Order not found.');
      if (req.user.role !== 'admin' && o.buyer_id !== req.user.id && o.supplier_id !== req.user.id) return fail(res, 403, 'This is not your order.');
      const events = await db.all('SELECT e.*, u.name AS actor_name FROM input_order_events e LEFT JOIN users u ON u.id=e.actor_id WHERE e.order_id=? ORDER BY e.id', [o.id]);
      res.json({ ...o, events });
    } catch (e) { console.error(e); fail(res, 500, 'Could not load the order.'); }
  });

  app.patch('/api/input-orders/:id/status', auth, allow(...BUYER_ROLES, 'supplier'), async (req, res) => {
    try {
      const o = await db.get('SELECT * FROM input_orders WHERE id=?', [Number(req.params.id) || 0]);
      if (!o) return fail(res, 404, 'Order not found.');
      const side = req.user.role === 'supplier' && o.supplier_id === req.user.id ? 'supplier' : req.user.role !== 'supplier' && o.buyer_id === req.user.id ? 'buyer' : null;
      if (!side) return fail(res, 403, 'This is not your order.');
      const to = req.body?.status, reason = (req.body?.reason || '').trim().slice(0, 300);
      if (!(RULES[side][o.status] || []).includes(to)) return fail(res, 400, `This order cannot be changed from "${o.status}" to "${to}".`);
      if ((to === 'rejected' || to === 'cancelled') && reason.length < 3) return fail(res, 400, 'Please give a short reason.');

      if (to === 'accepted') { // reserve stock atomically
        if (!o.product_id) return fail(res, 409, 'The product no longer exists.');
        const r = await db.run("UPDATE input_products SET stock=stock-? WHERE id=? AND stock>=?", [o.quantity, o.product_id, o.quantity]);
        if (!r.affectedRows) return fail(res, 409, 'Not enough stock left to accept this order.');
      }
      const upd = await db.run('UPDATE input_orders SET status=?, reason=? WHERE id=? AND status=?', [to, reason || null, o.id, o.status]);
      if (!upd.affectedRows) {
        if (to === 'accepted') await db.run('UPDATE input_products SET stock=stock+? WHERE id=?', [o.quantity, o.product_id]);
        return fail(res, 409, 'This order was just updated. Please refresh.');
      }
      if (to === 'cancelled' && o.status === 'accepted' && o.product_id) await db.run('UPDATE input_products SET stock=stock+? WHERE id=?', [o.quantity, o.product_id]);
      await event(o.id, to, req.user.id, reason);
      res.json(await db.get(`${ORD} WHERE o.id=?`, [o.id]));
    } catch (e) { console.error(e); fail(res, 500, 'Could not update the order. Please try again.'); }
  });
};

module.exports.tables = tables;
module.exports.INPUT_CATEGORIES = INPUT_CATEGORIES;
