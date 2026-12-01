import React, { useState } from 'react';
import { api } from '../api.js';
import { useApp } from '../context.jsx';
import { PageHead, Stat, Icon, useLoad, Skeleton, Empty, money } from '../components.jsx';

const typeLabel={general:'General',advisory:'Expert Advisory',input_support:'Input Support',financial:'Financial / Loan',market_linkage:'Market Linkage'};

function RequestCard({r, experts, suppliers, onRefresh}){
  const {notify}=useApp(); const [busy,setBusy]=useState(false);
  const act=async(url,body)=>{setBusy(true);try{await api(url,{method:'PATCH',body});notify('Updated successfully.');onRefresh();}catch(e){notify(e.message)}finally{setBusy(false)}};
  return <article className="card ngo-request">
    <div className="bar"><div><span className="chip">{typeLabel[r.type]||r.type}</span><h3 style={{marginTop:'.45rem'}}>{r.title}</h3><small className="muted">{r.farmer_name} · {r.farmer_phone||'No phone'}</small></div><span className={'chip '+(r.status==='new'?'warn':'')}>{r.status}</span></div>
    {r.details&&<p className="muted">{r.details}</p>}
    {r.response&&<div className="notice"><Icon n="check"/><span><b>Expert response:</b> {r.response}</span></div>}
    {r.type==='advisory' && <div className="row">
      <select disabled={busy} value={r.assigned_expert_id||''} onChange={e=>e.target.value&&act(`/ngo-hub/requests/${r.id}/assign-expert`,{expert_id:Number(e.target.value)})}>
        <option value="">Assign expert</option>{experts.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}
      </select>
    </div>}
    {r.type==='input_support' && <div className="row">
      <select disabled={busy} value={r.assigned_supplier_id||''} onChange={e=>e.target.value&&act(`/ngo-hub/requests/${r.id}/assign-supplier`,{supplier_id:Number(e.target.value),input_name:'Agricultural input',quantity:1})}>
        <option value="">Assign supplier</option>{suppliers.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}
      </select>
    </div>}
    <div className="row"><select disabled={busy} value={r.status} onChange={e=>act(`/ngo-hub/requests/${r.id}/status`,{status:e.target.value})}>
      {['new','assigned','in_progress','resolved','closed'].map(s=><option key={s}>{s}</option>)}
    </select></div>
  </article>;
}

function Profile({p,onSave}){
 const {notify}=useApp(); const [f,setF]=useState(p); const [busy,setBusy]=useState(false);
 const save=async()=>{setBusy(true);try{const x=await api('/ngo/profile',{method:'PUT',body:f});setF(x);onSave(x);notify('Organization profile saved.')}catch(e){notify(e.message)}finally{setBusy(false)}};
 return <div className="card grid"><h2 className="full"><Icon n="building"/> Organization Profile {Number(f.verified)?<span className="chip">Verified</span>:<span className="chip warn">Pending verification</span>}</h2>
  <label className="field"><span>Organization name</span><input value={f.organization||''} onChange={e=>setF({...f,organization:e.target.value})}/></label>
  <label className="field"><span>Registration number</span><input value={f.reg_no||''} onChange={e=>setF({...f,reg_no:e.target.value})}/></label>
  <label className="field full"><span>Focus areas</span><input value={f.focus||''} onChange={e=>setF({...f,focus:e.target.value})}/></label>
  <label className="field full"><span>About organization</span><textarea rows="4" value={f.description||''} onChange={e=>setF({...f,description:e.target.value})}/></label>
  <button className="btn full" disabled={busy} onClick={save}>{busy?'Saving…':'Save profile'}</button>
 </div>;
}

export default function NGODashboard(){
 const {user}=useApp(); const [tab,setTab]=useState('overview');
 const [d,run]=useLoad(()=>api('/ngo-hub/dashboard'),[]);
 if(!d)return <Skeleton n={5}/>;
 const tabs=[['overview','home','Overview'],['farmers','users','Farmers'],['requests','chat','Applications & Support'],['programs','heart','Programs'],['loans','wallet','Loans'],['impact','chart','Impact Reports'],['notifications','alert','Notifications'],['profile','building','Organization Profile']];
 return <>
  <section className="ngo-hero">
   <div><span className="chip">{d.verified?'Verified NGO':'Verification pending'}</span><h1>{d.profile.organization}</h1><p>Farmer Support Organization · connect farmers with experts, suppliers, finance and markets.</p></div>
   <div className="ngo-hero-mark"><Icon n="heart"/></div>
  </section>
  <div className="tabs pill-tabs">{tabs.map(([k,ic,label])=><button key={k} className={'tab '+(tab===k?'on':'')} onClick={()=>setTab(k)}><Icon n={ic}/>{label}</button>)}</div>

  {tab==='overview'&&<>
   <div className="stats">
    <Stat n={d.stats.farmers} label="Enrolled farmers" icon="users"/>
    <Stat n={d.stats.newRequests} label="Open support requests" icon="chat" tone="gold"/>
    <Stat n={d.stats.programs} label="Programs" icon="heart"/>
    <Stat n={d.stats.experts} label="Expert assignments" icon="bulb" tone="sky"/>
    <Stat n={d.stats.suppliers} label="Supplier links" icon="store"/>
    <Stat n={d.stats.loans} label="Active loans" icon="wallet" tone="gold"/>
    <Stat n={money(d.stats.outstanding)} label="Outstanding loans" icon="wallet" tone="gold"/>
    <Stat n={d.stats.marketLinks} label="Market links" icon="cart"/>
   </div>
   <div className="two">
    <div className="card"><div className="bar"><h2>Recent support requests</h2><button className="btn sm alt2" onClick={()=>setTab('requests')}>View all</button></div>{d.requests.slice(0,6).map(r=><div className="list-line" key={r.id}><span><b>{r.title}</b><small>{r.farmer_name} · {typeLabel[r.type]}</small></span><span className="chip">{r.status}</span></div>)}</div>
    <div className="card"><h2>Quick actions</h2><div className="actions">
      <button className="card action" onClick={()=>setTab('farmers')}><div className="ico-wrap"><Icon n="users"/></div><span><b>Manage farmers</b><small>Enroll and support farmers</small></span></button>
      <button className="card action" onClick={()=>setTab('requests')}><div className="ico-wrap"><Icon n="chat"/></div><span><b>Assign support</b><small>Experts and suppliers</small></span></button>
      <a className="card action" href="/programs"><div className="ico-wrap"><Icon n="heart"/></div><span><b>Run programs</b><small>Training and awareness</small></span></a>
      <a className="card action" href="/loans"><div className="ico-wrap"><Icon n="wallet"/></div><span><b>Manage loans</b><small>Applications and repayment</small></span></a>
    </div></div>
   </div>
  </>}

  {tab==='farmers'&&<div className="card"><div className="bar"><h2>Enrolled Farmers</h2><span className="chip">{d.stats.farmers} active</span></div>{d.farmers.length?<div className="table-wrap"><table><thead><tr><th>Farmer</th><th>Phone</th><th>Location</th><th>Status</th><th>Enrolled</th></tr></thead><tbody>{d.farmers.map(f=><tr key={f.id}><td><b>{f.name}</b><small>{f.email}</small></td><td>{f.phone}</td><td>{f.district||'—'}, {f.division||'—'}</td><td><span className="chip">{f.status}</span></td><td>{new Date(f.created_at).toLocaleDateString()}</td></tr>)}</tbody></table></div>:<Empty icon="users" text="No farmers enrolled yet."/>}</div>}

  {tab==='requests'&&<><div className="notice"><Icon n="link"/><span>Workflow: <b>Farmer request → NGO review → Expert/Supplier assignment → Support → Resolution.</b></span></div><div className="cards wide">{d.requests.length?d.requests.map(r=><RequestCard key={r.id} r={r} experts={d.experts} suppliers={d.suppliers} onRefresh={run}/>):<Empty icon="chat" text="No support requests yet."/>}</div></>}

  {tab==='programs'&&<div className="card"><PageHead title="Programs" sub="Training, awareness, advisory, input support and market linkage programs."/><a className="btn" href="/programs">Open Program Management</a></div>}

  {tab==='loans'&&<><div className="stats"><Stat n={d.stats.loans} label="Active / overdue loans" icon="wallet"/><Stat n={money(d.stats.outstanding)} label="Outstanding balance" icon="wallet" tone="gold"/></div><div className="card"><div className="bar"><h2>Recent Loans</h2><a className="btn sm alt2" href="/loans">Open Loan Center</a></div>{d.loans.length?d.loans.slice(0,15).map(l=><div className="list-line" key={l.id}><span><b>{l.borrower_name}</b><small>{l.title} · Next payment {l.next_payment_date||'Completed'}</small></span><span><b>{money(l.remaining_balance)}</b><small>{l.status}</small></span></div>):<p className="muted">No active loans.</p>}</div></>}

  {tab==='impact'&&<div className="stats"><Stat n={d.impact.enrolled} label="Farmers enrolled" icon="users"/><Stat n={d.impact.supported} label="Requests resolved" icon="check"/><Stat n={d.impact.trainings} label="Training & awareness" icon="heart"/><Stat n={d.impact.marketMatches} label="Market links completed" icon="cart"/><Stat n={money(d.impact.repayments)} label="Repayments received" icon="wallet" tone="sky"/></div>}

  {tab==='notifications'&&<div className="cards">{d.notifications.length?d.notifications.map(n=><div className="card" key={n.id}><div className="bar"><h3>{n.title}</h3><small className="muted">{new Date(n.created_at).toLocaleString()}</small></div><p>{n.body}</p></div>):<Empty icon="alert" text="No notifications yet."/>}</div>}

  {tab==='profile'&&<Profile p={d.profile} onSave={()=>run()}/>}
 </>;
}
