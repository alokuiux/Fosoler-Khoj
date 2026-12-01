import React, { useState } from 'react';
import { api } from '../api.js'; import { useApp } from '../context.jsx';
import { Icon, PageHead, useLoad, Skeleton, Empty, money } from '../components.jsx';
import Orders from './Orders.jsx';

const CATS = ['seed', 'fertilizer', 'pesticide', 'tool', 'irrigation', 'feed', 'other'];
const CAT_ICON = { seed: 'sprout', fertilizer: 'flask', pesticide: 'spray', tool: 'wrench', irrigation: 'drop', feed: 'package', other: 'tag' };

const CatChips = ({ value, onChange, withAll }) => { const { t } = useApp(); return <div className="tabs" role="tablist">
  {withAll && <button role="tab" aria-selected={value === ''} className={'tab' + (value === '' ? ' on' : '')} onClick={() => onChange('')}>{t('allOrders')}</button>}
  {CATS.map((c) => <button key={c} role="tab" aria-selected={value === c} className={'tab' + (value === c ? ' on' : '')} onClick={() => onChange(c)}><Icon n={CAT_ICON[c]} /> {t('ic_' + c)}</button>)}</div>; };

/* ───────── buyer side: order form ───────── */
function OrderForm({ product: p, onDone, onCancel }) {
  const { t, notify, user } = useApp();
  const [f, setF] = useState({ quantity: '', delivery_method: 'delivery', delivery_address: [user.village, user.district].filter(Boolean).join(', '), payment_method: 'cash', note: '' });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const qty = Number(f.quantity) || 0, total = Math.round(qty * Number(p.price) * 100) / 100;
  const submit = async (e) => { e.preventDefault(); setErr(''); setBusy(true);
    try { await api('/input-orders', { method: 'POST', body: { ...f, product_id: p.id } }); notify('✓ ' + t('orderPlaced')); onDone(); }
    catch (x) { setErr(x.message); } finally { setBusy(false); } };
  return <form className="card grid" onSubmit={submit}>
    <h2 className="full"><Icon n={CAT_ICON[p.category]} /> {t('placeOrder')}: {p.name}</h2>
    <p className="full muted" style={{ marginTop: 0 }}>{p.supplier_name} · {money(p.price)} / {p.unit} · {t('inStock')}: {Number(p.stock)} {p.unit}</p>
    <label className="field"><span>{t('orderQty')} ({p.unit})</span><input type="number" required min="0.01" max={Number(p.stock)} step="any" inputMode="decimal" value={f.quantity} onChange={set('quantity')} autoFocus /></label>
    <label className="field"><span>{t('paymentMethod')}</span><select value={f.payment_method} onChange={set('payment_method')}>{['cash', 'bkash', 'nagad'].map((m) => <option key={m} value={m}>{t('pay_' + m)}</option>)}</select><small>{t('payNoteSupplier')}</small></label>
    <div className="full"><span className="lbl">{t('deliveryMethod')}</span>
      <div className="seg" role="radiogroup">{['delivery', 'pickup'].map((m) => <button type="button" key={m} role="radio" aria-checked={f.delivery_method === m} className={f.delivery_method === m ? 'on' : ''} onClick={() => setF({ ...f, delivery_method: m })}><Icon n={m === 'delivery' ? 'truck' : 'pin'} /> {t('m_' + m)}</button>)}</div></div>
    {f.delivery_method === 'delivery' && <label className="field full"><span>{t('deliveryAddress')}</span><input required minLength="5" maxLength="300" value={f.delivery_address} onChange={set('delivery_address')} /></label>}
    <label className="field full"><span>{t('orderNote')}</span><textarea rows="2" maxLength="500" value={f.note} onChange={set('note')} /></label>
    <div className="full order-total"><span>{t('orderTotal')}</span><b>{money(total)}</b></div>
    {err && <p className="err full" role="alert">{err}</p>}
    <div className="row full"><button className="btn" disabled={busy || !(qty > 0)}><Icon n="check" /> {t('placeOrder')}</button><button type="button" className="btn alt2" onClick={onCancel}>{t('cancel')}</button></div></form>;
}

function Shop({ onOrdered }) {
  const { t } = useApp(); const [cat, setCat] = useState(''); const [q, setQ] = useState(''); const [order, setOrder] = useState(null);
  const [list] = useLoad(() => api(`/inputs?category=${cat}&q=${encodeURIComponent(q)}`), [cat, q]);
  if (order) return <OrderForm product={order} onCancel={() => setOrder(null)} onDone={() => { setOrder(null); onOrdered(); }} />;
  return <>
    <CatChips value={cat} onChange={(c) => setCat(c === cat ? '' : c)} withAll />
    <input className="search" type="search" placeholder={'🔍 ' + t('searchInputs')} value={q} onChange={(e) => setQ(e.target.value)} />
    {!list ? <Skeleton n={3} /> : !list.length ? <Empty icon="store" text={t('noProducts')} /> :
      <div className="cards">{list.map((p) => { const out = Number(p.stock) <= 0; return <article key={p.id} className={'card product' + (out ? ' out' : '')}>
        <div className="prod-ico"><Icon n={CAT_ICON[p.category] || 'tag'} /></div>
        <header><div><h3>{p.name}</h3>{p.brand && <small className="muted">{p.brand}</small>}</div><span className="chip">{t('ic_' + p.category)}</span></header>
        {p.description && <p className="muted prod-desc">{p.description}</p>}
        <div className="price">{money(p.price)} <small>/ {p.unit}</small></div>
        <p className="muted" style={{ margin: '.2rem 0' }}><Icon n="store" /> {p.supplier_name}{p.supplier_district ? ' · ' + p.supplier_district : ''}</p>
        <p style={{ margin: '.2rem 0' }}><span className={'chip ' + (out ? 'danger' : Number(p.stock) < 10 ? 'warn' : '')}>{out ? t('outOfStock') : `${t('inStock')}: ${Number(p.stock)} ${p.unit}`}</span></p>
        <div className="row"><button className="btn" disabled={out} onClick={() => setOrder(p)}><Icon n="cart" /> {t('orderNow')}</button>
          {p.supplier_phone && <a className="btn alt2" href={'tel:' + p.supplier_phone}><Icon n="phone" /> {t('call')}</a>}</div></article>; })}</div>}
  </>;
}

/* ───────── supplier side: manage products ───────── */
const blank = { name: '', category: 'fertilizer', brand: '', description: '', price: '', unit: 'kg', stock: '', location: '', status: 'active' };
function ProductForm({ product, onDone, onCancel }) {
  const { t, notify } = useApp(); const [f, setF] = useState(product ? { ...blank, ...product, brand: product.brand || '', description: product.description || '', location: product.location || '' } : blank);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => { e.preventDefault(); setErr(''); setBusy(true);
    try { await api(product ? '/inputs/' + product.id : '/inputs', { method: product ? 'PUT' : 'POST', body: f }); notify('✓ ' + t('saved')); onDone(); } catch (x) { setErr(x.message); } finally { setBusy(false); } };
  return <form className="card grid" onSubmit={submit}>
    <h2 className="full">{product ? t('editProduct') : t('addProduct')}</h2>
    <label className="field"><span>{t('productName')}</span><input required maxLength="160" value={f.name} onChange={set('name')} /></label>
    <label className="field"><span>{t('category')}</span><select value={f.category} onChange={set('category')}>{CATS.map((c) => <option key={c} value={c}>{t('ic_' + c)}</option>)}</select></label>
    <label className="field"><span>{t('brand')}</span><input maxLength="120" value={f.brand} onChange={set('brand')} /></label>
    <label className="field"><span>{t('unit')}</span><input required maxLength="30" value={f.unit} onChange={set('unit')} placeholder="kg / packet / piece" /></label>
    <label className="field"><span>{t('price')}</span><input required type="number" min="0.01" step="any" inputMode="decimal" value={f.price} onChange={set('price')} /></label>
    <label className="field"><span>{t('stock')}</span><input required type="number" min="0" step="any" inputMode="decimal" value={f.stock} onChange={set('stock')} /></label>
    <label className="field full"><span>{t('productDesc')}</span><textarea rows="2" maxLength="600" value={f.description} onChange={set('description')} /></label>
    <label className="field"><span>{t('location')}</span><input maxLength="200" value={f.location} onChange={set('location')} /></label>
    {product && <label className="field"><span>{t('status')}</span><select value={f.status} onChange={set('status')}><option value="active">{t('active')}</option><option value="hidden">{t('hidden')}</option></select></label>}
    {err && <p className="err full" role="alert">{err}</p>}
    <div className="row full"><button className="btn" disabled={busy}>{t('save')}</button><button type="button" className="btn alt2" onClick={onCancel}>{t('cancel')}</button></div></form>;
}

function MyProducts() {
  const { t, notify } = useApp(); const [cat, setCat] = useState(''); const [form, setForm] = useState(null);
  const [list, reload] = useLoad(() => api(`/inputs?mine=1&category=${cat}`), [cat]);
  if (form !== null) return <ProductForm product={form.id ? form : null} onCancel={() => setForm(null)} onDone={() => { setForm(null); reload(); }} />;
  const del = async (p) => { if (confirm(t('confirmDel'))) { try { await api('/inputs/' + p.id, { method: 'DELETE' }); reload(); } catch (x) { notify(x.message); } } };
  const toggle = async (p) => { try { await api('/inputs/' + p.id, { method: 'PUT', body: { ...p, status: p.status === 'active' ? 'hidden' : 'active' } }); reload(); } catch (x) { notify(x.message); } };
  return <>
    <div className="bar"><CatChips value={cat} onChange={(c) => setCat(c === cat ? '' : c)} withAll /><button className="btn" onClick={() => setForm({})}><Icon n="plus" /> {t('addProduct')}</button></div>
    {!list ? <Skeleton n={3} /> : !list.length ? <Empty icon="store" text={t('noMyProducts')}><button className="btn" onClick={() => setForm({})}><Icon n="plus" /> {t('addProduct')}</button></Empty> :
      <div className="cards">{list.map((p) => <article key={p.id} className={'card product' + (p.status === 'hidden' ? ' out' : '')}>
        <div className="prod-ico"><Icon n={CAT_ICON[p.category] || 'tag'} /></div>
        <header><div><h3>{p.name}</h3>{p.brand && <small className="muted">{p.brand}</small>}</div><span className={'chip ' + (p.status === 'hidden' ? 's-hidden' : '')}>{p.status === 'hidden' ? t('hidden') : t('ic_' + p.category)}</span></header>
        <div className="price">{money(p.price)} <small>/ {p.unit}</small></div>
        <p style={{ margin: '.3rem 0' }}><span className={'chip ' + (Number(p.stock) <= 0 ? 'danger' : Number(p.stock) < 10 ? 'warn' : '')}>{Number(p.stock) <= 0 ? t('outOfStock') : `${t('inStock')}: ${Number(p.stock)} ${p.unit}`}</span></p>
        <div className="row"><button className="btn sm alt2" onClick={() => setForm(p)}><Icon n="edit" /> {t('edit')}</button>
          <button className="btn sm alt2" onClick={() => toggle(p)}>{p.status === 'active' ? t('hide') : t('show')}</button>
          <button className="btn sm danger" onClick={() => del(p)} aria-label={t('delete')}><Icon n="trash" /></button></div></article>)}</div>}
  </>;
}

export default function Inputs() {
  const { t, user } = useApp(); const isSupplier = user.role === 'supplier';
  const [tab, setTab] = useState(isSupplier ? 'mine' : 'shop');
  const tabs = isSupplier ? [['mine', 'store', t('myProducts')], ['orders', 'package', t('incomingOrders')]] : [['shop', 'store', t('shopInputs')], ['orders', 'package', t('myInputOrders')]];
  return <>
    <PageHead title={t('inputs')} sub={isSupplier ? t('inputsSupplierSub') : t('inputsSub')} />
    <div className="tabs" role="tablist">{tabs.map(([k, ic, label]) => <button key={k} role="tab" aria-selected={tab === k} className={'tab' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}><Icon n={ic} /> {label}</button>)}</div>
    {tab === 'shop' && <Shop onOrdered={() => setTab('orders')} />}
    {tab === 'mine' && <MyProducts />}
    {tab === 'orders' && <Orders kind="input" embedded />}
  </>;
}
