import React, { useState } from 'react';
import { api } from '../api.js'; import { useApp } from '../context.jsx';
import { Icon, PageHead, useLoad, Skeleton, Empty, fmtDay, fmtWhen, downloadCsv } from '../components.jsx';

const TYPES = ['training', 'awareness', 'advisory', 'input_support', 'financial_support', 'market_linkage', 'other'];
const ORG_TYPES = ['ngo', 'bank', 'agri_support', 'other'];
const TYPE_ICON = { training: 'bulb', awareness: 'chat', advisory: 'leaf', input_support: 'package', financial_support: 'wallet', market_linkage: 'cart', other: 'heart' };
const ORG_ICON = { ngo: 'heart', bank: 'building', agri_support: 'sprout', other: 'store' };
const STATUS_TONE = { open: '', closed: 'warn', completed: 'info', cancelled: 'danger' };
const day = (d, lang) => (d ? fmtDay(d, lang, { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const daysUntil = (d) => Math.round((new Date(d + 'T00:00:00') - new Date(new Date().toDateString())) / 864e5);

const Verified = () => { const { t } = useApp(); return <span className="chip info" title={t('verifiedHint')}><Icon n="shield" /> {t('verified')}</span>; };

function TypeChips({ value, onChange }) { const { t } = useApp(); return <div className="tabs" role="tablist">
  <button role="tab" aria-selected={value === ''} className={'tab' + (value === '' ? ' on' : '')} onClick={() => onChange('')}>{t('allOrders')}</button>
  {TYPES.map((k) => <button key={k} role="tab" aria-selected={value === k} className={'tab' + (value === k ? ' on' : '')} onClick={() => onChange(k === value ? '' : k)}><Icon n={TYPE_ICON[k]} /> {t('pt_' + k)}</button>)}</div>; }

/* ───────── program card ───────── */
function ProgramCard({ p, role, onChanged, onEdit, onParticipants }) {
  const { t, lang, notify } = useApp(); const [busy, setBusy] = useState(false);
  const full = p.seats != null && p.enrolled >= p.seats; const joined = p.my_status === 'registered';
  const ended = p.status !== 'open';
  const left = daysUntil(p.start_day);
  const when = left > 0 ? t('startsInDays').replace('{n}', left) : left === 0 ? t('startsToday') : t('startedAlready');
  const act = async (fn) => { setBusy(true); try { await fn(); onChanged(); } catch (x) { notify(x.message); } finally { setBusy(false); } };
  const join = () => act(async () => { await api(`/programs/${p.id}/enroll`, { method: 'POST', body: {} }); notify('✓ ' + t('joinedOk2')); });
  const leave = () => act(async () => { await api(`/programs/${p.id}/enroll`, { method: 'DELETE' }); notify(t('leftOk')); });
  const del = () => { if (confirm(t('confirmDel'))) act(() => api('/programs/' + p.id, { method: 'DELETE' })); };
  const setStatus = (status) => act(() => api(`/programs/${p.id}/status`, { method: 'PATCH', body: { status } }));
  return <article className={'card program t-' + p.type + (ended ? ' ended' : '')}>
    <header><div className="prog-ico"><Icon n={TYPE_ICON[p.type] || 'heart'} /></div>
      <div className="grow"><h3>{p.title}</h3><small className="muted">{p.organization} {Number(p.verified) ? <Verified /> : null}</small></div>
      <span className={'chip ' + STATUS_TONE[p.status]}>{t('ps_' + p.status)}</span></header>
    <div className="row" style={{ margin: '.2rem 0' }}><span className="chip">{t('pt_' + p.type)}</span><span className="chip s-hidden"><Icon n={p.mode === 'online' ? 'video' : 'pin'} /> {t('mode_' + p.mode)}</span>
      {p.status === 'open' && left >= 0 && left <= 14 && <span className="chip soon"><Icon n="clock" /> {when}</span>}</div>
    {p.description && <p className="prog-desc">{p.description}</p>}
    <ul className="facts-list">
      <li><Icon n="calendar" /> {day(p.start_day, lang)}{p.end_day && p.end_day !== p.start_day ? ' → ' + day(p.end_day, lang) : ''}</li>
      {p.mode !== 'online' && (p.venue || p.district) && <li><Icon n="mappin" /> {[p.venue, p.district, p.division].filter(Boolean).join(', ')}</li>}
      {p.mode === 'online' && (p.district || p.division) && <li><Icon n="mappin" /> {[p.district, p.division].filter(Boolean).join(', ')}</li>}
      {p.mode === 'online' && (p.online_link
        ? <li><Icon n="link" /> <a className="tel" href={p.online_link} target="_blank" rel="noreferrer noopener">{t('joinOnline')}</a></li>
        : p.has_link ? <li className="muted"><Icon n="link" /> {t('linkAfterJoin')}</li> : null)}
      {p.contact_phone && <li><Icon n="phone" /> <a className="tel" href={'tel:' + p.contact_phone}>{p.contact_phone}</a></li>}</ul>
    <div className="seats"><div className="meter"><i style={{ width: p.seats ? Math.min(100, (p.enrolled / p.seats) * 100) + '%' : '100%', background: full ? 'var(--danger)' : undefined }} /></div>
      <small className="muted">{p.seats ? `${p.enrolled}/${p.seats} ${t('seatsWord')} · ${Math.max(0, p.seats - p.enrolled)} ${t('seatsLeft')}` : `${p.enrolled} ${t('joinedWord')} · ${t('unlimited')}`}</small></div>
    <div className="row">
      {role === 'farmer' && (joined ? <><span className="chip">✓ {t('youJoined')}</span><button className="btn sm alt2" disabled={busy} onClick={leave}>{t('leaveProgram')}</button></>
        : <button className="btn" disabled={busy || ended || full} onClick={join}><Icon n="heart" /> {full ? t('seatsFull') : ended ? t('closedLabel') : t('joinProgram')}</button>)}
      {role === 'ngo' && <>
        <button className="btn sm alt2" onClick={() => onParticipants(p)}><Icon n="users" /> {t('participants')} ({p.enrolled})</button>
        <button className="btn sm alt2" onClick={() => onEdit(p)}><Icon n="edit" /> {t('edit')}</button>
        {p.status === 'open' && <button className="btn sm alt2" disabled={busy} onClick={() => setStatus('closed')}>{t('closeEnrollment')}</button>}
        {p.status === 'closed' && <button className="btn sm alt2" disabled={busy} onClick={() => setStatus('open')}>{t('reopen')}</button>}
        {(p.status === 'open' || p.status === 'closed') && <button className="btn sm alt2" disabled={busy} onClick={() => setStatus('completed')}><Icon n="check" /> {t('markCompleted')}</button>}
        <button className="btn sm danger" onClick={del} aria-label={t('delete')}><Icon n="trash" /></button></>}
      {role === 'admin' && <><button className="btn sm alt2" onClick={() => onParticipants(p)}><Icon n="users" /> {t('participants')} ({p.enrolled})</button><button className="btn sm danger" onClick={del}><Icon n="trash" /> {t('delete')}</button></>}
    </div></article>;
}

/* ───────── create / edit a program ───────── */
const blank = { title: '', type: 'training', description: '', mode: 'in_person', division: '', district: '', venue: '', online_link: '', start_date: '', end_date: '', seats: '', contact_phone: '' };
function ProgramForm({ program, onDone, onCancel }) {
  const { t, notify, user } = useApp();
  const [f, setF] = useState(program ? { ...blank, ...program, start_date: program.start_day, end_date: program.end_day || '', seats: program.seats ?? '', description: program.description || '', venue: program.venue || '', online_link: program.online_link || '', division: program.division || '', district: program.district || '', contact_phone: program.contact_phone || '' } : { ...blank, contact_phone: user.phone || '' });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => { e.preventDefault(); setErr(''); setBusy(true);
    try { await api(program ? '/programs/' + program.id : '/programs', { method: program ? 'PUT' : 'POST', body: f }); notify('✓ ' + t(program ? 'saved' : 'programCreated')); onDone(); } catch (x) { setErr(x.message); } finally { setBusy(false); } };
  const online = f.mode === 'online';
  return <form className="card grid" onSubmit={submit}>
    <h2 className="full"><Icon n={program ? 'edit' : 'plus'} /> {program ? t('editProgram') : t('newProgram')}</h2>
    <label className="field full"><span>{t('programTitle')}</span><input required minLength="4" maxLength="200" value={f.title} onChange={set('title')} placeholder={t('programTitleHint')} /></label>
    <div className="full"><span className="lbl">{t('programType')}</span><div className="seg" role="radiogroup">{TYPES.map((k) => <button type="button" key={k} role="radio" aria-checked={f.type === k} className={f.type === k ? 'on' : ''} onClick={() => setF({ ...f, type: k })}><Icon n={TYPE_ICON[k]} /> {t('pt_' + k)}</button>)}</div></div>
    <label className="field full" style={{ marginTop: '.8rem' }}><span>{t('programDesc')}</span><textarea rows="4" maxLength="2000" value={f.description} onChange={set('description')} placeholder={t('programDescHint')} /></label>
    <div className="full"><span className="lbl">{t('programMode')}</span><div className="seg" role="radiogroup">{['in_person', 'online'].map((m) => <button type="button" key={m} role="radio" aria-checked={f.mode === m} className={f.mode === m ? 'on' : ''} onClick={() => setF({ ...f, mode: m })}><Icon n={m === 'online' ? 'video' : 'pin'} /> {t('mode_' + m)}</button>)}</div></div>
    <label className="field" style={{ marginTop: '.8rem' }}><span>{t('startDate')}</span><input type="date" required value={f.start_date} onChange={set('start_date')} /></label>
    <label className="field" style={{ marginTop: '.8rem' }}><span>{t('endDate')}</span><input type="date" min={f.start_date} value={f.end_date} onChange={set('end_date')} /></label>
    {online
      ? <label className="field full"><span>{t('onlineLink')}</span><input required type="url" maxLength="300" value={f.online_link} onChange={set('online_link')} placeholder={t('onlineLinkHint')} /><small>{t('linkAfterJoin')}</small></label>
      : <label className="field full"><span>{t('venue')}</span><input required maxLength="200" value={f.venue} onChange={set('venue')} placeholder={t('venueHint')} /></label>}
    <label className="field"><span>{t('division')}</span><input maxLength="80" value={f.division} onChange={set('division')} /></label>
    <label className="field"><span>{t('district')}</span><input maxLength="80" value={f.district} onChange={set('district')} /></label>
    <label className="field"><span>{t('seats')}</span><input type="number" min="1" inputMode="numeric" value={f.seats} onChange={set('seats')} placeholder={t('unlimited')} /></label>
    <label className="field"><span>{t('contactPhone')}</span><input type="tel" maxLength="30" value={f.contact_phone} onChange={set('contact_phone')} /></label>
    {err && <p className="err full" role="alert">{err}</p>}
    <div className="row full"><button className="btn" disabled={busy}>{t('save')}</button><button type="button" className="btn alt2" onClick={onCancel}>{t('cancel')}</button></div></form>;
}

/* ───────── participants of one program ───────── */
function Participants({ program, onBack, canRemove }) {
  const { t, lang, notify } = useApp(); const [rows, reload] = useLoad(() => api(`/programs/${program.id}/participants`), [program.id]);
  const remove = async (r) => { if (!confirm(t('confirmRemove'))) return; try { await api(`/programs/${program.id}/participants/${r.id}`, { method: 'DELETE' }); reload(); } catch (x) { notify(x.message); } };
  const exportCsv = () => downloadCsv(`participants-${program.id}.csv`, ['name', 'phone', 'division', 'district', 'village', 'message', 'created_at'], rows);
  return <div className="card"><div className="bar"><h2 style={{ margin: 0 }}><Icon n="users" /> {t('participants')}: {program.title}</h2>
      <div className="row" style={{ margin: 0 }}>{rows && rows.length > 0 && <button className="btn sm alt2" onClick={exportCsv}><Icon n="download" /> {t('exportCsv')}</button>}<button className="btn sm alt2" onClick={onBack}>{t('goBack')}</button></div></div>
    {!rows ? <p>{t('loading')}</p> : !rows.length ? <p className="muted">{t('noParticipants')}</p> : <div className="tbl-wrap"><table className="tbl"><thead><tr><th>{t('name')}</th><th>{t('phone')}</th><th>{t('district')}</th><th>{t('village')}</th><th>{t('joinedOn')}</th><th /></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.id}><td><b>{r.name}</b>{r.message && <small className="muted" style={{ display: 'block' }}>“{r.message}”</small>}</td><td><a className="tel" href={'tel:' + r.phone}>{r.phone}</a></td><td>{r.district}</td><td>{r.village}</td><td><small className="muted">{fmtWhen(r.created_at, lang)}</small></td>
        <td className="num">{canRemove && <button className="ghost sm danger-h" onClick={() => remove(r)}><Icon n="userminus" /> {t('removeParticipant')}</button>}</td></tr>)}</tbody></table></div>}</div>;
}

/* ───────── organization profile (NGO / bank / agricultural support) ───────── */
function OrgProfile() {
  const { t, notify } = useApp(); const [p, , , setP] = useLoad(() => api('/ngo/profile'), []); const [err, setErr] = useState('');
  if (!p) return <Skeleton n={1} />;
  const set = (k) => (e) => setP({ ...p, [k]: e.target.value });
  const save = async (e) => { e.preventDefault(); setErr(''); try { setP(await api('/ngo/profile', { method: 'PUT', body: p })); notify('✓ ' + t('saved')); } catch (x) { setErr(x.message); } };
  return <form className="card grid" onSubmit={save}>
    <h2 className="full"><Icon n={ORG_ICON[p.org_type] || 'heart'} /> {t('orgProfile')} {Number(p.verified) ? <Verified /> : <span className="chip warn">{t('notVerified')}</span>}</h2>
    <p className="full muted" style={{ marginTop: 0 }}>{t('orgProfileSub')}</p>
    <label className="field"><span>{t('orgName')}</span><input required maxLength="200" value={p.organization || ''} onChange={set('organization')} /></label>
    <label className="field"><span>{t('orgType')}</span><select value={p.org_type || 'ngo'} onChange={set('org_type')}>{ORG_TYPES.map((o) => <option key={o} value={o}>{t('ot_' + o)}</option>)}</select></label>
    <label className="field"><span>{t('regNo')}</span><input maxLength="80" value={p.reg_no || ''} onChange={set('reg_no')} /></label>
    <label className="field"><span>{t('website')}</span><input type="url" maxLength="200" value={p.website || ''} onChange={set('website')} placeholder="https://" /></label>
    <label className="field full"><span>{t('focusAreas')}</span><input maxLength="300" value={p.focus || ''} onChange={set('focus')} placeholder={t('focusHint')} /></label>
    <label className="field full"><span>{t('aboutOrg')}</span><textarea rows="4" maxLength="1000" value={p.description || ''} onChange={set('description')} /></label>
    {err && <p className="err full" role="alert">{err}</p>}<button className="btn full">{t('save')}</button></form>;
}

/* ───────── directory of organizations; admins verify here ───────── */
function Directory({ admin }) {
  const { t, notify } = useApp(); const [list, reload] = useLoad(() => api('/ngo'), []); const [filter, setFilter] = useState(admin ? 'pending' : 'all'); const [q, setQ] = useState('');
  const verify = async (n) => { try { await api(`/ngo/${n.id}/verify`, { method: 'PATCH', body: { verified: !Number(n.verified) } }); reload(); } catch (x) { notify(x.message); } };
  if (!list) return <Skeleton n={2} />;
  const shown = list.filter((n) => (filter === 'all' || (filter === 'pending' ? !Number(n.verified) : Number(n.verified))) && (!q || (n.organization + ' ' + (n.focus || '') + ' ' + (n.district || '')).toLowerCase().includes(q.toLowerCase())));
  const pending = list.filter((n) => !Number(n.verified)).length;
  return <>
    <div className="row" style={{ marginTop: 0 }}>
      <div className="tabs" style={{ margin: 0 }}>{[['all', t('allOrgs')], ['verified', t('verifiedOnly')], ['pending', t('pendingOnly') + (pending ? ` (${pending})` : '')]].map(([k, label]) => <button key={k} className={'tab' + (filter === k ? ' on' : '')} onClick={() => setFilter(k)}>{label}</button>)}</div>
      <div className="searchbox"><Icon n="search" /><input type="search" placeholder={t('searchPrograms')} value={q} onChange={(e) => setQ(e.target.value)} /></div></div>
    {!shown.length ? <Empty icon="heart" text={t('noNgos')} /> : <div className="cards">{shown.map((n) => <article key={n.id} className="card ngo-card">
      <header><div className="prog-ico"><Icon n={ORG_ICON[n.org_type] || 'heart'} /></div><div className="grow"><h3>{n.organization}</h3><small className="muted">{t('ot_' + (n.org_type || 'ngo'))}{n.district ? ' · ' + n.district : ''}</small></div>{Number(n.verified) ? <Verified /> : <span className="chip warn">{t('notVerified')}</span>}</header>
      {n.focus && <p className="muted" style={{ margin: '.3rem 0' }}>{n.focus}</p>}{n.description && <p className="prog-desc">{n.description}</p>}
      {admin && n.reg_no && <p className="muted" style={{ margin: '.2rem 0' }}>{t('regNo')}: <b>{n.reg_no}</b></p>}
      <p style={{ margin: '.3rem 0' }}><span className="chip">{n.open_programs} {t('openProgramsWord')}</span> <span className="chip s-hidden">{n.total_programs} {t('programsWord')}</span></p>
      <div className="row">{n.website && <a className="btn sm alt2" href={n.website} target="_blank" rel="noreferrer noopener"><Icon n="link" /> {t('website')}</a>}
        {admin && <button className={'btn sm ' + (Number(n.verified) ? 'alt2' : '')} onClick={() => verify(n)}><Icon n="shield" /> {Number(n.verified) ? t('removeVerification') : t('verifyNgo')}</button>}</div></article>)}</div>}</>;
}

/* ───────── program list with filters ───────── */
function List({ query, role, emptyText, onEdit, onParticipants, withFilters, onLoaded }) {
  const { t } = useApp(); const [type, setType] = useState(''); const [q, setQ] = useState(''); const [mode, setMode] = useState(''); const [place, setPlace] = useState('');
  const [list, reload] = useLoad(() => api(`/programs?${query}&type=${type}&mode=${mode}&place=${encodeURIComponent(place)}&q=${encodeURIComponent(q)}`).then((r) => { if (onLoaded) onLoaded(r); return r; }), [query, type, q, mode, place]);
  return <>
    {withFilters && <><TypeChips value={type} onChange={setType} />
      <div className="filter-row"><div className="searchbox grow"><Icon n="search" /><input type="search" placeholder={t('searchPrograms')} value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select className="inp-sm" value={mode} onChange={(e) => setMode(e.target.value)} aria-label={t('programMode')}><option value="">{t('anyMode')}</option><option value="in_person">{t('mode_in_person')}</option><option value="online">{t('mode_online')}</option></select>
        <input className="inp-sm" placeholder={t('placeFilter')} value={place} onChange={(e) => setPlace(e.target.value)} /></div></>}
    {!list ? <Skeleton n={2} /> : !list.length ? <Empty icon="heart" text={emptyText} /> : <div className="cards wide">{list.map((p) => <ProgramCard key={p.id} p={p} role={role} onChanged={reload} onEdit={onEdit} onParticipants={onParticipants} />)}</div>}</>;
}

/* ───────── page ───────── */
export default function Programs() {
  const { t, user } = useApp(); const role = user.role;
  const tabs = role === 'ngo' ? [['mine', 'heart', t('myPrograms')], ['new', 'plus', t('newProgram')], ['org', 'user', t('orgProfile')]]
    : role === 'admin' ? [['all', 'heart', t('allPrograms')], ['ngos', 'shield', t('organizations')]]
    : [['discover', 'search', t('discover')], ['joined', 'check', t('myEnrollments')], ['ngos', 'building', t('organizations')]];
  const [tab, setTab] = useState(tabs[0][0]); const [edit, setEdit] = useState(null); const [people, setPeople] = useState(null); const [key, setKey] = useState(0);
  const [stats, setStats] = useState(null);
  const refresh = () => setKey((k) => k + 1);
  const sub = role === 'ngo' ? t('ngoProgramsSub') : role === 'admin' ? t('adminProgramsSub') : t('farmerProgramsSub');
  const hero = role === 'ngo' ? [t('ngoHeroTitle'), t('ngoHeroSub')] : role === 'admin' ? [t('adminHeroTitle'), t('adminHeroSub')] : [t('progHeroTitle'), t('progHeroSub')];
  const onLoaded = (rows) => setStats({ total: rows.length, open: rows.filter((p) => p.status === 'open').length, people: rows.reduce((s, p) => s + Number(p.enrolled || 0), 0) });
  if (people) return <><PageHead title={t('programs')} sub={sub} /><Participants program={people} canRemove onBack={() => setPeople(null)} /></>;
  if (edit) return <><PageHead title={t('programs')} sub={sub} /><ProgramForm program={edit.id ? edit : null} onCancel={() => setEdit(null)} onDone={() => { setEdit(null); setTab('mine'); refresh(); }} /></>;
  return <>
    <section className="hero-banner programs">
      <div className="hb-text"><span className="hb-eyebrow"><Icon n="heart" /> {t('programs')}</span><h1>{hero[0]}</h1><p>{hero[1]}</p>
        {role === 'ngo' && <button className="btn gold" onClick={() => setTab('new')}><Icon n="plus" /> {t('newProgram')}</button>}</div>
      <div className="hb-stats">
        <div><b>{stats ? stats.total : '–'}</b><span>{t('programsWord')}</span></div><div><b>{stats ? stats.open : '–'}</b><span>{t('openNow')}</span></div>
        {role !== 'farmer' && <div><b>{stats ? stats.people : '–'}</b><span>{t('totalParticipants')}</span></div>}</div>
    </section>
    <div className="tabs pill-tabs" role="tablist">{tabs.map(([k, ic, label]) => <button key={k} role="tab" aria-selected={tab === k} className={'tab' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}><Icon n={ic} /> {label}</button>)}</div>
    {tab === 'discover' && <List key={key} query="upcoming=0" role={role} withFilters emptyText={t('noPrograms')} onLoaded={onLoaded} />}
    {tab === 'joined' && <List key={key} query="joined=1" role={role} emptyText={t('noEnrollments')} onLoaded={onLoaded} />}
    {tab === 'mine' && <List key={key} query="mine=1" role={role} emptyText={t('noMyPrograms')} onEdit={setEdit} onParticipants={setPeople} onLoaded={onLoaded} />}
    {tab === 'new' && <ProgramForm onCancel={() => setTab('mine')} onDone={() => { setTab('mine'); refresh(); }} />}
    {tab === 'org' && <OrgProfile />}
    {tab === 'all' && <List key={key} query="all=1" role={role} withFilters emptyText={t('noPrograms')} onParticipants={setPeople} onLoaded={onLoaded} />}
    {tab === 'ngos' && <Directory admin={role === 'admin'} />}
  </>;
}
