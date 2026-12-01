import React, { useState } from 'react';
import { api } from '../api.js'; import { useApp } from '../context.jsx';
import { Icon, useLoad, Skeleton, Empty, LineChart, BarChart, money, fmtDay, ago } from '../components.jsx';

const UNITS = ['kg', 'maund', 'piece', 'dozen', 'liter'];
const today = () => new Date().toISOString().slice(0, 10);

const Trend = ({ pct }) => {
  if (pct == null) return <span className="muted">—</span>;
  const up = pct > 0.05, down = pct < -0.05;
  return <span className={'trend ' + (up ? 'up' : down ? 'down' : 'flat')}><Icon n={up ? 'trendup' : down ? 'trenddown' : 'chart'} /> {up ? '+' : ''}{pct}%</span>;
};

/* ───────── add / edit one price record (admin + expert) ───────── */
function PriceForm({ record, crops, onDone, onCancel }) {
  const { t, notify } = useApp();
  const [f, setF] = useState(record ? { crop_name: record.crop_name, market_name: record.market_name, district: record.district || '', price: record.price, available_quantity: record.available_quantity ?? 0, unit: record.unit, price_date: record.price_date, source: record.source || '' }
    : { crop_name: '', market_name: '', district: '', price: '', available_quantity: '', unit: 'kg', price_date: today(), source: '' });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try { await api(record ? '/prices/' + record.id : '/prices', { method: record ? 'PUT' : 'POST', body: f }); notify('✓ ' + t(record ? 'priceUpdatedOk' : 'priceAddedOk')); onDone(); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return <form className="card grid price-form" onSubmit={submit}>
    <h2 className="full"><Icon n={record ? 'edit' : 'plus'} /> {record ? t('editPrice') : t('addPrice')}</h2>
    <label className="field"><span>{t('cropName')}</span><input required list="pcrops" value={f.crop_name} onChange={set('crop_name')} /><datalist id="pcrops">{(crops || []).map((c) => <option key={c} value={c} />)}</datalist></label>
    <label className="field"><span>{t('marketName')}</span><input required value={f.market_name} onChange={set('market_name')} placeholder="Karwan Bazar" /></label>
    <label className="field"><span>{t('district')}</span><input value={f.district} onChange={set('district')} placeholder="Dhaka" /></label>
    <label className="field"><span>{t('priceDate')}</span><input type="date" required max={today()} value={f.price_date} onChange={set('price_date')} /></label>
    <label className="field"><span>{t('price')}</span><input type="number" required min="0.01" step="any" inputMode="decimal" value={f.price} onChange={set('price')} /></label>
    <label className="field"><span>{t('availableQuantity')}</span><input type="number" min="0" step="any" inputMode="decimal" value={f.available_quantity} onChange={set('available_quantity')} placeholder="e.g. 500" /></label>
    <label className="field"><span>{t('unit')}</span><select value={f.unit} onChange={set('unit')}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select></label>
    <label className="field full"><span>{t('priceSource')}</span><input maxLength="120" value={f.source} onChange={set('source')} placeholder="DAM / trader survey / ..." /></label>
    {err && <p className="err full" role="alert">{err}</p>}
    <div className="row full"><button className="btn" disabled={busy}>{t('save')}</button><button type="button" className="btn alt2" onClick={onCancel}>{t('cancel')}</button></div>
  </form>;
}

/* ───────── tab 1: overview ───────── */
function Overview({ data, q, setQ, district, setDistrict, crop, pick, goTab }) {
  const { t, lang } = useApp();
  const items = data.items.filter((i) => !crop || i.crop_name === crop);
  const allPrices = data.items.map((i) => Number(i.price)).filter(Number.isFinite);
  const lowest = allPrices.length ? Math.min(...allPrices) : null;
  const highest = allPrices.length ? Math.max(...allPrices) : null;
  const marketAvg = allPrices.length ? allPrices.reduce((a, b) => a + b, 0) / allPrices.length : null;
  const quantity = data.crops.reduce((sum, c) => sum + Number(c.availableQuantity || 0), 0);
  return <>
    <div className="market-kpis">
      <div className="market-kpi"><span><Icon n="tag" /> {t('cropsTracked')}</span><b>{data.crops.length}</b><small>{t('overviewTrackedSub')}</small></div>
      <div className="market-kpi"><span><Icon n="mappin" /> {t('marketsTracked')}</span><b>{new Set(data.items.map((i) => i.market_name.toLowerCase())).size}</b><small>{t('overviewMarketsSub')}</small></div>
      <div className="market-kpi good"><span><Icon n="trendup" /> {t('risingWord')}</span><b>{data.crops.filter((c) => c.changePct > 0.05).length}</b><small>{t('overviewRisingSub')}</small></div>
      <div className="market-kpi down"><span><Icon n="trenddown" /> {t('fallingWord')}</span><b>{data.crops.filter((c) => c.changePct < -0.05).length}</b><small>{t('overviewFallingSub')}</small></div>
      <div className="market-kpi"><span><Icon n="trenddown" /> {t('lowestPrice')}</span><b>{lowest == null ? '—' : money(lowest)}</b><small>{t('overviewCurrentSub')}</small></div>
      <div className="market-kpi"><span><Icon n="trendup" /> {t('highestPrice')}</span><b>{highest == null ? '—' : money(highest)}</b><small>{t('overviewCurrentSub')}</small></div>
      <div className="market-kpi"><span><Icon n="chart" /> {t('marketAvg')}</span><b>{marketAvg == null ? '—' : money(marketAvg)}</b><small>{t('overviewAllMarkets')}</small></div>
      <div className="market-kpi"><span><Icon n="layers" /> {t('availableQuantity')}</span><b>{quantity.toLocaleString(undefined, { maximumFractionDigits: 0 })}</b><small>{t('overviewQuantitySub')}</small></div>
    </div>
    <div className="section-head"><div><h2><Icon n="leaf" /> {t('priceByCrop')}</h2><p className="muted">{t('priceByCropSub')}</p></div></div>
    <div className="crop-grid">{data.crops.map((c) => <button key={c.crop_name} type="button" className={'crop-tile' + (crop === c.crop_name ? ' sel' : '')} onClick={() => pick(crop === c.crop_name ? '' : c.crop_name)} aria-pressed={crop === c.crop_name}>
      <div className="ct-top"><b>{c.crop_name}</b><Trend pct={c.changePct} /></div>
      <div className="ct-price">{money(c.avg)}<small> /{c.unit}</small></div>
      <div className="ct-range"><span>{money(c.min)}</span><i><u style={{ left: c.max > c.min ? ((c.avg - c.min) / (c.max - c.min)) * 100 + '%' : '50%' }} /></i><span>{money(c.max)}</span></div>
      <div className="crop-meta"><small className="muted">{c.markets} {t('marketsWord')}</small><small className="muted">{Number(c.availableQuantity || 0).toLocaleString()} {c.unit}</small></div>
    </button>)}</div>
    <div className="card">
      <div className="bar"><div><h2 style={{ margin: 0 }}>{t('pricesByMarket')}{crop ? ' · ' + crop : ''}</h2><p className="muted" style={{ margin: '.2rem 0 0' }}>{t('overviewTableSub')}</p></div>
        <div className="row" style={{ margin: 0 }}><div className="searchbox"><Icon n="search" /><input type="search" placeholder={t('searchPrices')} value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <select className="inp-sm" value={district} onChange={(e) => setDistrict(e.target.value)} aria-label={t('district')}><option value="">{t('allDistricts')}</option>{data.districts.map((d) => <option key={d}>{d}</option>)}</select></div></div>
      {!items.length ? <p className="muted">{t('noPriceMatch')}</p> : <div className="tbl-wrap"><table className="tbl">
        <thead><tr><th>{t('cropName')}</th><th>{t('marketName')}</th><th className="num">{t('price')}</th><th className="num">{t('availableQuantity')}</th><th>{t('trend')}</th><th>{t('priceDate')}</th><th /></tr></thead>
        <tbody>{items.map((i) => <tr key={i.id} className={i.crop_name === crop ? 'hl' : ''}>
          <td><b>{i.crop_name}</b></td><td>{i.market_name}{i.district ? <small className="muted"> · {i.district}</small> : null}</td>
          <td className="num"><b>{money(i.price)}</b> <small className="muted">/{i.unit}</small></td><td className="num">{Number(i.available_quantity || 0).toLocaleString()} <small className="muted">{i.unit}</small></td><td><Trend pct={i.changePct} /></td>
          <td><small className="muted">{fmtDay(i.price_date, lang, { day: 'numeric', month: 'short' })}</small></td>
          <td className="num"><button className="ghost sm" onClick={() => goTab('trend', i.crop_name)}><Icon n="chart" /> {t('viewTrend')}</button> <button className="ghost sm" onClick={() => goTab('compare', i.crop_name)}><Icon n="compare" /> {t('viewCompare')}</button></td></tr>)}</tbody></table></div>}
    </div></>;
}

/* ───────── tab 2: historical trend ───────── */
function TrendTab({ data, crop, setCrop, ver }) {
  const { t, lang } = useApp();
  const [days, setDays] = useState(30); const [market, setMarket] = useState(''); const [chart, setChart] = useState('line');
  const name = crop || data.crops[0]?.crop_name || '';
  const [hist] = useLoad(() => api(`/prices/history?crop=${encodeURIComponent(name)}&days=${days}&market=${encodeURIComponent(market)}`), [name, days, market, ver]);
  const pts = hist?.points || [];
  const first = pts[0]?.avg, last = pts.at(-1)?.avg, move = first && last ? Math.round(((last - first) / first) * 1000) / 10 : null;
  const unit = data.crops.find((c) => c.crop_name === name)?.unit || 'kg';
  const direction = move > 0.05 ? 'up' : move < -0.05 ? 'down' : 'flat';
  const directionText = direction === 'up' ? t('trendRising') : direction === 'down' ? t('trendFalling') : t('trendStable');
  const bars = pts.map((p) => ({ date: p.date, value: p.avg }));
  return <div className="card">
    <div className="bar"><div><h2 style={{ margin: 0 }}><Icon n="chart" /> {t('mkTrend')}</h2><p className="muted" style={{ margin: '.2rem 0 0' }}>{t('trendSub')}</p></div>
      <div className="row" style={{ margin: 0 }}><select className="inp-sm" value={name} onChange={(e) => { setCrop(e.target.value); setMarket(''); }} aria-label={t('chooseCrop')}>{data.crops.map((c) => <option key={c.crop_name}>{c.crop_name}</option>)}</select>
        <select className="inp-sm" value={market} onChange={(e) => setMarket(e.target.value)} aria-label={t('marketFilter')}><option value="">{t('allMarkets')}</option>{(hist?.markets || []).map((m) => <option key={m}>{m}</option>)}</select>
        <div className="tabs" style={{ margin: 0 }}>{[[7,'7D'],[30,'30D'],[90,'3M']].map(([d,label]) => <button key={d} className={'tab' + (days === d ? ' on' : '')} onClick={() => setDays(d)}>{label}</button>)}</div>
        <div className="chart-switch" role="group" aria-label={t('chartType')}><button className={chart === 'line' ? 'on' : ''} onClick={() => setChart('line')}><Icon n="chart" /> {t('lineChart')}</button><button className={chart === 'bar' ? 'on' : ''} onClick={() => setChart('bar')}><Icon n="chart" /> {t('barChart')}</button></div>
      </div></div>
    {!hist ? <Skeleton n={1} /> : pts.length > 1 ? <>
      <div className="trend-summary"><div className={'trend-direction ' + direction}><span>{direction === 'up' ? '↗' : direction === 'down' ? '↘' : '→'}</span><div><b>{directionText}</b><small>{t('periodChange')} {move == null ? '—' : (move > 0 ? '+' : '') + move + '%'}</small></div></div><div className="trend-period"><span>{t('selectedPeriod')}</span><b>{days === 90 ? t('threeMonths') : days + ' ' + t('daysShort')}</b></div></div>
      <div className="mini-stats"><div><span>{t('latestAvg')}</span><b>{money(last)}<small> /{unit}</small></b></div><div><span>{t('changeInPeriod')}</span><b className={move > 0 ? 'c-up' : move < 0 ? 'c-down' : ''}>{move == null ? '–' : (move > 0 ? '+' : '') + move + '%'}</b></div><div><span>{t('lowest')}</span><b>{money(Math.min(...pts.map((p) => p.min)))}</b></div><div><span>{t('highest')}</span><b>{money(Math.max(...pts.map((p) => p.max)))}</b></div></div>
      {chart === 'line' ? <LineChart points={pts} fmt={(v) => '৳' + Math.round(v * 10) / 10} label={(d) => fmtDay(d, lang, { day: 'numeric', month: 'short' })} unitLabel={'/' + unit} /> : <div className="bar-chart-wrap"><BarChart data={bars} color="#1f5a3d" height={240} /></div>}
      <div className="trend-legend"><span><i className="legend-dot avg" /> {t('averagePrice')}</span><span><i className="legend-dot low" /> {t('lowestPrice')}</span><span><i className="legend-dot high" /> {t('highestPrice')}</span><span className={'legend-direction ' + direction}>{directionText}</span></div>
      <p className="muted" style={{ marginBottom: 0 }}><Icon n="bulb" /> {t('hoverHint')} · {pts.length} {t('priceDays')}</p></>
      : <p className="muted">{t('notEnoughHistory')}</p>}
  </div>;
}

/* ───────── tab 3: location-wise comparison ───────── */
function CompareTab({ data, crop, setCrop, ver }) {
  const { t } = useApp();
  const name = crop || data.crops[0]?.crop_name || '';
  const [cmp] = useLoad(() => api('/prices/compare?crop=' + encodeURIComponent(name)), [name, ver]);
  const max = cmp?.markets?.length ? Math.max(...cmp.markets.map((m) => m.price)) : 1;
  return <>
    <div className="card">
      <div className="bar"><div><h2 style={{ margin: 0 }}><Icon n="compare" /> {t('mkCompare')}</h2><p className="muted" style={{ margin: '.2rem 0 0' }}>{t('compareSub')}</p></div>
        <select className="inp-sm" value={name} onChange={(e) => setCrop(e.target.value)} aria-label={t('chooseCrop')}>{data.crops.map((c) => <option key={c.crop_name}>{c.crop_name}</option>)}</select></div>
      {!cmp ? <Skeleton n={1} /> : !cmp.markets.length ? <p className="muted">{t('noCompare')}</p> : <>
        <div className="cmp-hl"><div className="hl-card good"><span><Icon n="trenddown" /> {t('buyBest')}</span><b>{cmp.cheapest.market_name}</b><small>{money(cmp.cheapest.price)} /{cmp.unit}{cmp.cheapest.district ? ' · ' + cmp.cheapest.district : ''}</small></div>
          <div className="hl-card gold"><span><Icon n="trendup" /> {t('sellBest')}</span><b>{cmp.priciest.market_name}</b><small>{money(cmp.priciest.price)} /{cmp.unit}{cmp.priciest.district ? ' · ' + cmp.priciest.district : ''}</small></div>
          <div className="hl-card"><span><Icon n="tag" /> {t('avgPrice')}</span><b>{money(cmp.avg)}</b><small>/{cmp.unit} · {cmp.markets.length} {t('marketsWord')}</small></div>
          <div className="hl-card"><span><Icon n="layers" /> {t('spreadLabel')}</span><b>{cmp.spreadPct == null ? '–' : cmp.spreadPct + '%'}</b><small>{money(cmp.cheapest.price)} → {money(cmp.priciest.price)}</small></div></div>
        <div className="compare-chart"><h3>{t('locationPriceChart')}</h3><div className="location-bars">{cmp.markets.map((m) => <div className="location-bar" key={m.market_name}><div className="lb-label"><span><b>{m.market_name}</b><small>{m.district || '—'}</small></span><strong>{money(m.price)} /{m.unit}</strong></div><div className="lb-track"><i style={{ width: Math.max(5, (m.price / max) * 100) + '%' }} className={m.market_name === cmp.cheapest.market_name ? 'lo' : m.market_name === cmp.priciest.market_name ? 'hi' : ''} /></div></div>)}</div></div>
        <div className="tbl-wrap compare-table"><table className="tbl"><thead><tr><th>{t('marketName')}</th><th>{t('district')}</th><th className="num">{t('price')}</th><th className="num">{t('availableQuantity')}</th><th>{t('rankLabel')}</th><th>{t('trend')}</th></tr></thead>
          <tbody>{cmp.markets.map((m, idx) => <tr key={m.market_name}><td><b>{m.market_name}</b></td><td>{m.district || '—'}</td><td className="num"><b>{money(m.price)}</b> <small className="muted">/{m.unit}</small></td><td className="num">{Number(m.available_quantity || 0).toLocaleString()} <small className="muted">{m.unit}</small></td><td>{idx === 0 ? <span className="compare-badge low">{t('lowestLabel')}</span> : idx === cmp.markets.length - 1 ? <span className="compare-badge high">{t('highestLabel')}</span> : <span className="muted">#{idx + 1}</span>}</td><td><Trend pct={m.weekChangePct} /></td></tr>)}</tbody></table></div>
      </>}
    </div>
    {cmp?.districts?.length > 0 && <div className="card"><h2><Icon n="mappin" /> {t('byDistrict')}</h2><div className="tbl-wrap"><table className="tbl"><thead><tr><th>{t('district')}</th><th className="num">{t('average')}</th><th className="num">{t('lowest')}</th><th className="num">{t('highest')}</th><th className="num">{t('marketsTracked')}</th></tr></thead><tbody>{cmp.districts.map((d) => <tr key={d.district}><td><b>{d.district}</b></td><td className="num"><b>{money(d.avg)}</b></td><td className="num">{money(d.min)}</td><td className="num">{money(d.max)}</td><td className="num">{d.markets}</td></tr>)}</tbody></table></div></div>}
  </>;
}

/* ───────── tab 4: what farmers ask on Fosoler Khoj, versus the market ───────── */
function FarmersTab({ data }) {
  const { t } = useApp(); const [listing] = useLoad(() => api('/prices/listings'), []);
  const mk = (name) => data.crops.find((c) => c.crop_name.toLowerCase() === (name || '').toLowerCase());
  return <div className="card"><h2><Icon n="cart" /> {t('askedOnPlatform')}</h2><p className="muted" style={{ marginTop: 0 }}>{t('askedOnPlatformSub')}</p>
    {!listing ? <Skeleton n={1} /> : !listing.length ? <p className="muted">{t('emptyAll')}</p> : <div className="tbl-wrap"><table className="tbl">
      <thead><tr><th>{t('cropName')}</th><th className="num">{t('farmersAsk')}</th><th className="num">{t('lowest')}</th><th className="num">{t('highest')}</th><th className="num">{t('marketAvg')}</th><th>{t('trend')}</th><th className="num">{t('activeListings')}</th></tr></thead>
      <tbody>{listing.map((l) => { const m = mk(l.crop_name); const same = m && m.unit === l.unit; const diff = same && m.avg ? Math.round(((l.avg - m.avg) / m.avg) * 1000) / 10 : null;
        return <tr key={l.crop_name}><td><b>{l.crop_name}</b></td><td className="num"><b>{money(l.avg)}</b> <small className="muted">/{l.unit}</small></td><td className="num">{money(l.min)}</td><td className="num">{money(l.max)}</td>
          <td className="num">{m ? <>{money(m.avg)} <small className="muted">/{m.unit}</small></> : '—'}</td>
          <td>{m && !same ? <span className="chip s-hidden">{t('unitMismatch')}</span> : diff == null ? <span className="muted">—</span> : <span className={'chip ' + (diff > 5 ? 'warn' : diff < -5 ? '' : 'info')}>{diff > 5 ? t('aboveMarket') : diff < -5 ? t('belowMarket') : t('inLine')} ({diff > 0 ? '+' : ''}{diff}%)</span>}</td>
          <td className="num">{l.listings}</td></tr>; })}</tbody></table></div>}
  </div>;
}

/* ───────── tab 5: price management (admin + expert) ───────── */
function ManageTab({ crops, data, refresh, ver }) {
  const { t, user, notify } = useApp(); const isAdmin = user.role === 'admin';
  const [q, setQ] = useState(''); const [mine, setMine] = useState(false); const [page, setPage] = useState(1); const [form, setForm] = useState(null);
  const [res] = useLoad(() => api(`/prices/manage?q=${encodeURIComponent(q)}&mine=${mine ? 1 : 0}&page=${page}&limit=25`), [q, mine, page, ver]);
  const done = () => { setForm(null); refresh(); };
  const del = async (r) => { if (!confirm(t('confirmDelPrice'))) return; try { await api('/prices/' + r.id, { method: 'DELETE' }); done(); } catch (x) { notify(x.message); } };
  const sample = async (load) => { try { await api('/prices/sample', { method: load ? 'POST' : 'DELETE' }); notify('✓ ' + t('saved')); done(); } catch (x) { notify(x.message); } };
  const pages = res ? Math.max(1, Math.ceil(res.total / res.limit)) : 1;
  return <>
    {form ? <PriceForm record={form.id ? form : null} crops={crops} onCancel={() => setForm(null)} onDone={done} /> : null}
    <div className="card">
      <div className="bar"><div><h2 style={{ margin: 0 }}><Icon n="tag" /> {t('mkManage')}</h2><p className="muted" style={{ margin: '.2rem 0 0' }}>{t('manageSub')}</p></div>
        <div className="row" style={{ margin: 0 }}><button className="btn" onClick={() => setForm({})}><Icon n="plus" /> {t('addPrice')}</button></div></div>
      <div className="row" style={{ margin: '.8rem 0' }}>
        <div className="searchbox"><Icon n="search" /><input type="search" placeholder={t('searchRecords')} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></div>
        <div className="tabs" style={{ margin: 0 }}><button className={'tab' + (!mine ? ' on' : '')} onClick={() => { setMine(false); setPage(1); }}>{t('allRecords')}</button><button className={'tab' + (mine ? ' on' : '')} onClick={() => { setMine(true); setPage(1); }}>{t('myRecords')}</button></div>
        {isAdmin && (data?.hasSample ? <button className="btn sm alt2" onClick={() => sample(false)}>{t('removeSample')}</button> : <button className="btn sm gold" onClick={() => sample(true)}>{t('loadSample')}</button>)}</div>
      {!res ? <Skeleton n={1} /> : !res.rows.length ? <p className="muted">{t('noRecords')}</p> : <>
        <div className="tbl-wrap"><table className="tbl"><thead><tr><th>{t('priceDate')}</th><th>{t('cropName')}</th><th>{t('marketName')}</th><th className="num">{t('price')}</th><th className="num">{t('availableQuantity')}</th><th>{t('publishedBy')}</th><th /></tr></thead>
          <tbody>{res.rows.map((r) => <tr key={r.id}><td><small className="muted">{r.price_date}</small></td><td><b>{r.crop_name}</b></td><td>{r.market_name}{r.district ? <small className="muted"> · {r.district}</small> : null}</td>
            <td className="num"><b>{money(r.price)}</b> <small className="muted">/{r.unit}</small></td><td className="num">{Number(r.available_quantity || 0).toLocaleString()} <small className="muted">{r.unit}</small></td><td><small className="muted">{r.source === 'Sample data' ? 'Sample data' : r.created_by_name || '—'}</small></td>
            <td className="num">{r.can_change && <><button className="ghost sm" onClick={() => setForm(r)} aria-label={t('edit')}><Icon n="edit" /></button> <button className="ghost sm danger-h" onClick={() => del(r)} aria-label={t('delete')}><Icon n="trash" /></button></>}</td></tr>)}</tbody></table></div>
        <div className="pager"><small className="muted">{res.total} {t('recordsWord')}</small><div className="row" style={{ margin: 0 }}><button className="btn sm alt2" disabled={page <= 1} onClick={() => setPage(page - 1)}>{t('prevPage')}</button><span className="muted">{t('pageWord')} {page}/{pages}</span><button className="btn sm alt2" disabled={page >= pages} onClick={() => setPage(page + 1)}>{t('nextPage')}</button></div></div></>}
    </div></>;
}

/* ───────── tab: real-time market + super-shop prices ───────── */
const fmtExact = (iso, lang, seconds) => iso ? new Date(iso).toLocaleString(lang === 'bn' ? 'bn-BD' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', ...(seconds ? { second: '2-digit' } : {}), timeZone: 'Asia/Dhaka' }) : '—';

const Delta = ({ c, t }) => {
  if (!c) return <small className="muted">—</small>;
  const up = c.abs > 0.004, down = c.abs < -0.004;
  return <small className={'trend ' + (up ? 'up' : down ? 'down' : 'flat')} aria-label={(up ? 'up ' : down ? 'down ' : 'no change ') + c.abs}>{up ? '▲ +' : down ? '▼ ' : '■ '}{c.abs}{c.pct != null ? ` (${up ? '+' : ''}${c.pct}%)` : ''}</small>;
};
const Cell = ({ v, c, t }) => v == null ? <td className="num"><span className="muted" title={t('lv_shopOnly')}>—</span></td> : <td className="num"><b>{money(v)}</b><div><Delta c={c} t={t} /></div></td>;

function LiveGroup({ title, icon, rows, product, shop }) {
  const { t, lang } = useApp();
  const srcChip = (i) => i.source === 'live' ? <span className="chip info">{i.partial ? t('lv_srcPartial') : t('lv_srcLive')}</span> : i.source === 'sample' ? <span className="chip s-hidden">{t('lv_srcSample')}</span> : <span className="chip">{t('lv_srcVerified')}</span>;
  return <div className="card live-card">
    <div className="bar"><h2 style={{ margin: 0 }}><Icon n={icon} /> {title} <small className="muted">({rows.length})</small></h2><small className="muted">{t('lv_bdTime')}</small></div>
    <div className="tbl-wrap"><table className="tbl live-tbl">
      <thead><tr><th>{shop ? t('lv_colShop') : t('lv_colMarket')}</th><th className="num">{t('lv_farmer')}</th><th className="num">{t('lv_wholesale')}</th><th className="num">{t('lv_retail')}</th><th>{t('lv_updated')}</th><th>{t('lv_source')}</th></tr></thead>
      <tbody>{rows.map((o) => { const i = o.items.find((x) => x.product === product); if (!i) return null;
        return <tr key={o.key}>
          <td><b>{o.name[lang]}</b><div><small className="muted"><Icon n="mappin" /> {o.area[lang]}, {o.district[lang]}</small> <a className="map-link" target="_blank" rel="noopener noreferrer" href={'https://www.openstreetmap.org/search?query=' + encodeURIComponent(o.name.en + ', ' + o.district.en + ', Bangladesh')}>{t('lv_map')}</a></div></td>
          <Cell v={i.prices.farmer} c={i.change.farmer} t={t} /><Cell v={i.prices.wholesale} c={i.change.wholesale} t={t} /><Cell v={i.prices.retail} c={i.change.retail} t={t} />
          <td><small>{fmtExact(i.updated_at, lang)}</small>{i.time_from === 'fetched' && <div><small className="muted">({t('lv_fetched')})</small></div>}</td><td>{srcChip(i)}</td></tr>; })}</tbody></table></div>
  </div>;
}

function VerifiedForm({ data, onSaved }) {
  const { t, lang, notify } = useApp();
  const [f, setF] = useState({ outlet: '', product: data.products[0]?.key || '', farmer: '', wholesale: '', retail: '' }); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const isShop = data.shops.some((s) => s.key === f.outlet); const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try { await api('/prices/live/verified', { method: 'POST', body: f }); notify('✓ ' + t('lv_saved')); setF({ ...f, farmer: '', wholesale: '', retail: '' }); onSaved(); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return <form className="card grid price-form" onSubmit={submit}>
    <div className="full"><h2 style={{ margin: 0 }}><Icon n="edit" /> {t('lv_admin')}</h2><p className="muted" style={{ margin: '.2rem 0 0' }}>{t('lv_adminSub')}</p></div>
    <label className="field"><span>{t('lv_outlet')}</span><select required value={f.outlet} onChange={set('outlet')}><option value="">{t('lv_choose')}</option>
      <optgroup label={t('lv_markets')}>{data.markets.map((o) => <option key={o.key} value={o.key}>{o.name[lang]} — {o.district[lang]}</option>)}</optgroup>
      <optgroup label={t('lv_shops')}>{data.shops.map((o) => <option key={o.key} value={o.key}>{o.name[lang]}</option>)}</optgroup></select></label>
    <label className="field"><span>{t('lv_product')}</span><select value={f.product} onChange={set('product')}>{data.products.map((p) => <option key={p.key} value={p.key}>{p.name[lang]}</option>)}</select></label>
    <label className="field"><span>{t('lv_farmer')} (৳/kg)</span><input type="number" min="0.01" step="0.01" required={!isShop} disabled={isShop} value={isShop ? '' : f.farmer} onChange={set('farmer')} /></label>
    <label className="field"><span>{t('lv_wholesale')} (৳/kg)</span><input type="number" min="0.01" step="0.01" required={!isShop} disabled={isShop} value={isShop ? '' : f.wholesale} onChange={set('wholesale')} /></label>
    <label className="field"><span>{t('lv_retail')} (৳/kg)</span><input type="number" min="0.01" step="0.01" required value={f.retail} onChange={set('retail')} /></label>
    {err && <p className="err full">{err}</p>}
    <div className="row full"><button className="btn" disabled={busy}>{t('lv_save')}</button></div></form>;
}

function LiveTab({ ver }) {
  const { t, lang, user, notify } = useApp();
  const [data, setData] = useState(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [product, setProduct] = useState('rice');
  const seq = React.useRef(0);
  const load = React.useCallback(async (force) => {
    const id = ++seq.current; setBusy(true); setErr('');
    try { const r = await api('/prices/live' + (force ? '?refresh=1' : '')); if (id === seq.current) { setData(r); if (force) notify('✓ ' + t('lv_refreshed')); } }
    catch (x) { if (id === seq.current) setErr(x.message || t('lv_loadFail')); }
    finally { if (id === seq.current) setBusy(false); }
  }, []); // eslint-disable-line
  React.useEffect(() => { load(false); }, [load, ver]);
  const st = !data ? null : data.status === 'live' ? 'live' : data.status === 'mixed' ? 'mixed' : 'verified';
  const why = !data ? '' : data.status === 'not_configured' ? t('lv_notConn') : data.status === 'unavailable' ? t('lv_down') : data.status === 'mixed' ? `${data.liveRows}/${data.totalRows} ${t('lv_mixed')}` : t('lv_allLive');
  return <>
    <div className="card live-status">
      <div className="bar"><div><h2 style={{ margin: 0 }}><Icon n="tag" /> {t('lv_title')}</h2><p className="muted" style={{ margin: '.2rem 0 0' }}>{t('lv_sub')}</p></div>
        <button className="btn gold" onClick={() => load(true)} disabled={busy} aria-busy={busy}><Icon n="refresh" className={busy ? 'spin' : ''} /> {busy ? t('lv_refreshing') : t('lv_refresh')}</button></div>
      <p className="live-note" role="note"><i className={'pulse' + (st === 'live' || st === 'mixed' ? '' : ' off')} />{t('lv_note')}</p>
      {data && <div className="live-meta" role="status" aria-live="polite">
        <span className={'chip ' + (st === 'live' ? 'info' : st === 'mixed' ? 'warn' : '')}>{t(st === 'live' ? 'lv_stLive' : st === 'mixed' ? 'lv_stMixed' : 'lv_stVerified')}</span>
        <span className="muted">{why}</span>
        <span><small className="muted">{t('lv_checked')}:</small> <b>{fmtExact(data.checkedAt, lang, true)}</b></span>
        <span><small className="muted">{t('lv_latest')}:</small> <b>{fmtExact(data.lastUpdated, lang)}</b></span></div>}
      {data?.hasSample && <div className="notice" style={{ margin: '.8rem 0 0' }}><Icon n="alert" /><span>{t('lv_sample')}</span></div>}
      {err && <p className="err">{err}</p>}
    </div>
    {!data ? (err ? null : <Skeleton n={2} />) : <>
      <div className="tabs live-products" role="group" aria-label={t('lv_pickProduct')}>{data.products.map((p) => <button key={p.key} type="button" className={'tab' + (product === p.key ? ' on' : '')} aria-pressed={product === p.key} onClick={() => setProduct(p.key)}>{p.name[lang]}</button>)}</div>
      <p className="muted" style={{ margin: '0 0 .7rem' }}>{t('lv_perKg')}</p>
      <div className={busy ? 'dim' : ''}><LiveGroup title={t('lv_markets')} icon="home" rows={data.markets} product={product} />
        <LiveGroup title={t('lv_shops')} icon="cart" rows={data.shops} product={product} shop />
        <p className="muted">{t('lv_shopOnly')}</p></div>
      {user.role === 'admin' && <VerifiedForm data={data} onSaved={() => load(false)} />}
    </>}
  </>;
}

/* ───────── page ───────── */
export default function Prices() {
  const { t, lang, user } = useApp();
  const canAdd = user.role === 'admin' || user.role === 'expert';
  const [tab, setTab] = useState('overview'); const [crop, setCrop] = useState(''); const [q, setQ] = useState(''); const [district, setDistrict] = useState(''); const [ver, setVer] = useState(0);
  const [data, , err] = useLoad(() => api(`/prices/latest?q=${encodeURIComponent(q)}&district=${encodeURIComponent(district)}`), [q, district, ver]);
  const refresh = () => setVer((v) => v + 1);
  const goTab = (k, c) => { if (c) setCrop(c); setTab(k); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const tabs = [['overview', 'home', t('mkOverview')], ['trend', 'chart', t('mkTrend')], ['compare', 'compare', t('mkCompare')], ['farmers', 'cart', t('mkFarmers')], ['live', 'refresh', t('lv_tab')], ...(canAdd ? [['manage', 'edit', t('mkManage')]] : [])];
  const markets = data ? new Set(data.items.map((i) => i.market_name.toLowerCase())).size : 0;
  const rising = data ? data.crops.filter((c) => c.changePct > 0.05).length : 0, falling = data ? data.crops.filter((c) => c.changePct < -0.05).length : 0;
  const noData = data && !data.crops.length;

  return <>
    <section className="hero-banner market">
      <div className="hb-text"><span className="hb-eyebrow"><Icon n="tag" /> {t('prices')}</span><h1>{t('mkHeroTitle')}</h1><p>{t('mkHeroSub')}</p>
        <div className="live-chip"><i className="pulse" />{t('lastUpdated')}: <b>{data?.updatedAt ? ago(data.updatedAt, lang) : t('neverUpdated')}</b>{data?.updated ? <span> · {t('pricesFrom')} {fmtDay(data.updated, lang, { day: 'numeric', month: 'short', year: 'numeric' })}</span> : null}</div>
        <div style={{ marginTop: '.8rem' }}><button type="button" className="btn gold" onClick={() => goTab('live')} aria-pressed={tab === 'live'}><Icon n="refresh" /> {t('lv_btn')}</button></div></div>
      <div className="hb-stats">
        <div><b>{data ? data.crops.length : '–'}</b><span>{t('cropsTracked')}</span></div><div><b>{data ? markets : '–'}</b><span>{t('marketsTracked')}</span></div>
        <div><b className="c-up">{data ? rising : '–'}</b><span>{t('risingWord')}</span></div><div><b className="c-down">{data ? falling : '–'}</b><span>{t('fallingWord')}</span></div></div>
    </section>
    {err && <p className="err">{err}</p>}
    {data?.hasSample && <div className="notice"><Icon n="alert" /><span>{t('sampleData')}</span></div>}
    <div className="tabs pill-tabs" role="tablist">{tabs.map(([k, ic, label]) => <button key={k} role="tab" aria-selected={tab === k} className={'tab' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}><Icon n={ic} /> {label}</button>)}
      <button className="ghost sm" style={{ marginLeft: 'auto' }} onClick={refresh}><Icon n="refresh" /> {t('refresh')}</button></div>

    {!data ? <Skeleton n={3} /> : <>
      {tab === 'manage' ? <ManageTab crops={data.crops.map((c) => c.crop_name)} data={data} refresh={refresh} ver={ver} />
        : noData && tab !== 'farmers' && tab !== 'live' ? <Empty icon="tag" text={t('noPrices')}>{canAdd && <button className="btn gold" onClick={() => setTab('manage')}><Icon n="plus" /> {t('addPrice')}</button>}</Empty>
        : tab === 'overview' ? <Overview data={data} q={q} setQ={setQ} district={district} setDistrict={setDistrict} crop={crop} pick={setCrop} goTab={goTab} />
        : tab === 'trend' ? <TrendTab data={data} crop={crop} setCrop={setCrop} ver={ver} />
        : tab === 'compare' ? <CompareTab data={data} crop={crop} setCrop={setCrop} ver={ver} />
        : tab === 'live' ? <LiveTab ver={ver} />
        : <FarmersTab data={data} />}
    </>}
  </>;
}
