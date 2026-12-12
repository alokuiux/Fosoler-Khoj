import React, { useEffect, useState } from 'react'; import { Link } from 'react-router-dom';
import { api } from '../api.js'; import { useApp } from '../context.jsx';
import { Icon, PageHead, Stat, useLoad, Skeleton, Empty, fmtWhen, ago } from '../components.jsx';

const STEPS = ['pending', 'accepted', 'shipped', 'delivered'];
const FILTERS = ['all', ...STEPS, 'rejected', 'cancelled'];
const tone = (s) => (s === 'pending' ? 'warn' : s === 'rejected' || s === 'cancelled' ? 'danger' : s === 'delivered' ? '' : 'info');
const money = (n) => '৳' + Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 });
const code = (id, kind) => (kind === 'input' ? '#IN-' : '#FK-') + String(id).padStart(5, '0');
// Same order screen for crop orders (farmer sells) and input-store orders (supplier sells)
const KINDS = {
  crop: { api: '/orders', seller: 'farmer', title: (o) => o.crop_name, sellerName: (o) => o.farmer_name, sellerPhone: (o) => o.farmer_phone, sellerLabel: 'farmerLabel' },
  input: { api: '/input-orders', seller: 'supplier', title: (o) => o.product_name, sellerName: (o) => o.supplier_name, sellerPhone: (o) => o.supplier_phone, sellerLabel: 'supplierLabel' },
};

function Stepper({ status }) {
  const { t } = useApp(); const idx = STEPS.indexOf(status);
  return <ol className="stepper" aria-label={t('stepsHelp')}>{STEPS.map((s, i) => <li key={s} className={(i <= idx ? 'done ' : '') + (i === idx ? 'cur' : '')} aria-current={i === idx ? 'step' : undefined}>
    <span className="dot2">{i < idx ? <Icon n="check" /> : i + 1}</span><small>{t('os_' + s)}</small></li>)}</ol>;
}

function Timeline({ id, cfg }) {
  const { t, lang } = useApp(); const [o] = useLoad(() => api(cfg.api + '/' + id), [id]);
  if (!o) return <div className="skeleton" style={{ minHeight: 70 }} />;
  return <div className="tl"><b>{t('timeline')}</b><ul>{o.events.map((e) => <li key={e.id}>
    <span className={'chip ' + tone(e.status)}>{t('os_' + e.status)}</span> <small className="muted">{fmtWhen(e.created_at, lang)}{e.actor_name ? ' · ' + e.actor_name : ''}</small>
    {e.note && e.note !== 'Order placed' && <p>{e.note}</p>}</li>)}</ul></div>;
}

function OrderCard({ o, role, onChanged, cfg, kind }) {
  const { t, lang, notify } = useApp();
  const [open, setOpen] = useState(false); const [ask, setAsk] = useState(null); const [reason, setReason] = useState(''); const [busy, setBusy] = useState(false);
  const isSeller = role === cfg.seller; const isBuyer = !isSeller && role !== 'admin';
  const other = isBuyer ? { label: t(cfg.sellerLabel), name: cfg.sellerName(o), phone: cfg.sellerPhone(o) } : { label: t('buyerLabel'), name: o.buyer_name, phone: o.buyer_phone };
  const move = async (status, why) => {
    setBusy(true);
    try { await api(`${cfg.api}/${o.id}/status`, { method: 'PATCH', body: { status, reason: why } }); notify('✓ ' + t('orderUpdated')); setAsk(null); setReason(''); onChanged(); }
    catch (x) { notify(x.message); } finally { setBusy(false); }
  };
  const acts = [];
  if (isSeller) {
    if (o.status === 'pending') acts.push(['accepted', 'acceptOrder', 'check', 'btn'], ['rejected', 'rejectOrder', 'x', 'btn danger', true]);
    if (o.status === 'accepted') acts.push(['shipped', 'markShipped', 'truck', 'btn'], ['cancelled', 'cancelOrder', 'x', 'btn alt2', true]);
    if (o.status === 'shipped') acts.push(['delivered', 'markDelivered', 'check', 'btn']);
  }
  if (isBuyer) {
    if (o.status === 'pending' || o.status === 'accepted') acts.push(['cancelled', 'cancelOrder', 'x', 'btn alt2', true]);
    if (o.status === 'shipped') acts.push(['delivered', 'confirmReceived', 'check', 'btn']);
  }
  const final = o.status === 'rejected' || o.status === 'cancelled';
  return <article className={'card ord st-' + o.status}>
    <header className="ord-head">
      <div><h3>{cfg.title(o)} <small className="muted">{code(o.id, kind)}</small></h3><small className="muted">{fmtWhen(o.created_at, lang)} · {ago(o.created_at, lang)}</small></div>
      <span className={'chip ' + tone(o.status)}>{t('os_' + o.status)}</span></header>
    <div className="ord-grid">
      <div><span className="muted">{t('orderQty')}</span><b>{Number(o.quantity)} {o.unit} × {money(o.price)}</b></div>
      <div><span className="muted">{t('orderTotal')}</span><b className="price" style={{ fontSize: '1.3rem' }}>{money(o.total)}</b></div>
      <div><span className="muted">{role === 'admin' ? t('buyerLabel') + ' / ' + t(cfg.sellerLabel) : other.label}</span>
        <b>{role === 'admin' ? `${o.buyer_name} → ${cfg.sellerName(o)}` : other.name}</b>
        {role !== 'admin' && other.phone && <a className="tel" href={'tel:' + other.phone}><Icon n="phone" /> {other.phone}</a>}</div>
      <div><span className="muted">{t('deliveryMethod')}</span><b>{t('m_' + o.delivery_method)}</b>{o.delivery_method === 'delivery' && o.delivery_address && <small>{o.delivery_address}</small>}</div>
      <div><span className="muted">{t('paymentMethod')}</span><b>{t('pay_' + o.payment_method)}</b></div>
      {o.note && <div><span className="muted">{t('orderNote').replace(/ \(.*\)/, '')}</span><b style={{ fontWeight: 500 }}>{o.note}</b></div>}
    </div>
    {final ? <div className={'alert-line danger'} style={{ marginTop: '.7rem' }}><Icon n="x" /> {t('reasonIs')}: {o.reason || '—'}</div> : <Stepper status={o.status} />}

    {ask ? <div className="reason">
      <label className="field"><span>{t('reasonLabel')}</span><textarea autoFocus rows="2" maxLength="300" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('reasonHint')} /></label>
      <div className="row" style={{ marginTop: 0 }}><button className="btn danger sm" disabled={busy || reason.trim().length < 3} onClick={() => move(ask, reason)}>{t('confirmAction')}</button>
        <button className="btn alt2 sm" onClick={() => { setAsk(null); setReason(''); }}>{t('goBack')}</button></div></div>
      : <div className="row">{acts.map(([to, label, ic, cls, needReason]) => <button key={to} className={cls + ' sm'} disabled={busy} onClick={() => (needReason ? setAsk(to) : move(to))}><Icon n={ic} /> {t(label)}</button>)}
        <button className="ghost" onClick={() => setOpen(!open)} aria-expanded={open}><Icon n="package" /> {open ? t('hideTimeline') : t('showTimeline')}</button></div>}
    {open && <Timeline id={o.id} cfg={cfg} />}
  </article>;
}

export default function Orders({ kind = 'crop', embedded = false }) {
  const { t, user } = useApp(); const cfg = KINDS[kind]; const isSeller = user.role === cfg.seller; const [status, setStatus] = useState('all'); const [q, setQ] = useState(''); const [qd, setQd] = useState('');
  useEffect(() => { const id = setTimeout(() => setQd(q), 250); return () => clearTimeout(id); }, [q]);
  const [sum, reloadSum] = useLoad(() => api(cfg.api + '/summary'), [kind]);
  const [list, reload] = useLoad(() => api(`${cfg.api}?status=${status === 'all' ? '' : status}&q=${encodeURIComponent(qd)}`), [status, qd, kind]);
  const changed = () => { reload(); reloadSum(); };
  const sub = user.role === 'admin' ? t('ordersAdminSub') : isSeller ? t(kind === 'input' ? 'inputOrdersSellerSub' : 'ordersFarmerSub') : t(kind === 'input' ? 'inputOrdersBuyerSub' : 'ordersBuyerSub');
  return <>
    {!embedded && <PageHead title={t('orders')} sub={sub}>{user.role === 'buyer' && kind === 'crop' && <Link className="btn" to="/market"><Icon n="cart" /> {t('browseMarket')}</Link>}</PageHead>}
    {sum && <div className="stats">
      <Stat n={sum.active} label={t('activeOrders')} icon="truck" tone="sky" />
      {isSeller && <Stat n={sum.counts.pending} label={t('waitingOrders')} icon="package" tone="gold" />}
      <Stat n={sum.total} label={t('totalOrders')} icon="list" />
      <Stat n={money(sum.deliveredAmount)} label={t('deliveredValue')} icon="check" /></div>}
    <div className="tabs" role="tablist">{FILTERS.map((f) => <button key={f} role="tab" aria-selected={status === f} className={'tab' + (status === f ? ' on' : '')} onClick={() => setStatus(f)}>
      {f === 'all' ? t('allOrders') : t('os_' + f)}{sum && f !== 'all' && sum.counts[f] > 0 ? ` (${sum.counts[f]})` : ''}</button>)}</div>
    <input className="search" type="search" placeholder={'🔍 ' + t('searchOrders')} value={q} onChange={(e) => setQ(e.target.value)} />
    {!list ? <Skeleton n={2} /> : !list.length
      ? <Empty icon="package" text={status !== 'all' || qd ? t('noOrdersFilter') : isSeller ? t(kind === 'input' ? 'noInputOrdersSeller' : 'noOrdersFarmer') : t(kind === 'input' ? 'noInputOrdersBuyer' : 'noOrdersBuyer')}>
        {user.role === 'buyer' && kind === 'crop' && status === 'all' && !qd && <Link className="btn" to="/market">{t('browseMarket')}</Link>}</Empty>
      : list.map((o) => <OrderCard key={o.id} o={o} role={user.role} onChanged={changed} cfg={cfg} kind={kind} />)}
  </>;
}
