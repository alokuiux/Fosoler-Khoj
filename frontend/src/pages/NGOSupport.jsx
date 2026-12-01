import React, { useState } from 'react';
import { api } from '../api.js';
import { useApp } from '../context.jsx';
import { PageHead, Icon, useLoad, Skeleton, Empty } from '../components.jsx';

const TYPES=[['general','General Support'],['advisory','Expert Advisory'],['input_support','Input Support'],['financial','Financial / Loan'],['market_linkage','Market Linkage']];

function FarmerSupport(){
 const {notify}=useApp(); const [ngos,runNgos]=useLoad(()=>api('/ngo-hub/directory'),[]);
 const [enrollments,runE]=useLoad(()=>api('/ngo-hub/my-enrollments'),[]);
 const [requests,runR]=useLoad(()=>api('/ngo-hub/requests'),[]);
 const [ngo,setNgo]=useState(''),[type,setType]=useState('general'),[title,setTitle]=useState(''),[details,setDetails]=useState(''),[busy,setBusy]=useState(false);
 const enroll=async(id)=>{try{await api('/ngo-hub/enroll/'+id,{method:'POST',body:{}});notify('You are enrolled with the NGO.');runE();}catch(e){notify(e.message)}};
 const submit=async()=>{setBusy(true);try{await api('/ngo-hub/requests',{method:'POST',body:{ngo_id:Number(ngo),type,title,details}});notify('Support request submitted.');setTitle('');setDetails('');runR();}catch(e){notify(e.message)}finally{setBusy(false)}};
 const activeIds=new Set((enrollments||[]).filter(x=>x.status==='active').map(x=>x.ngo_id));
 return <>
  <PageHead title="NGO Farmer Support" sub="Enroll with a verified support organization and request the help you need."/>
  <div className="cards">{!ngos?<Skeleton n={2}/>:ngos.filter(n=>Number(n.verified)).slice(0,12).map(n=><div className="card" key={n.id}><div className="bar"><div><h2>{n.organization}</h2><small className="muted">{n.focus||'Farmer support organization'}</small></div><span className="chip">Verified</span></div><p className="muted">{n.description||'Training, advisory, input and market support.'}</p>{activeIds.has(n.id)?<span className="chip">✓ Enrolled</span>:<button className="btn sm" onClick={()=>enroll(n.id)}>Enroll as farmer</button>}</div>)}</div>
  <div className="two">
   <div className="card"><h2>Request Support</h2><label className="field"><span>NGO</span><select value={ngo} onChange={e=>setNgo(e.target.value)}><option value="">Select enrolled NGO</option>{(enrollments||[]).filter(x=>x.status==='active').map(e=><option key={e.ngo_id} value={e.ngo_id}>{e.organization}</option>)}</select></label><label className="field"><span>Support type</span><select value={type} onChange={e=>setType(e.target.value)}>{TYPES.map(x=><option key={x[0]} value={x[0]}>{x[1]}</option>)}</select></label><label className="field"><span>Title</span><input value={title} onChange={e=>setTitle(e.target.value)} placeholder="e.g. Need advice for rice disease"/></label><label className="field"><span>Details</span><textarea rows="4" value={details} onChange={e=>setDetails(e.target.value)} placeholder="Describe your problem or support need."/></label><button className="btn" disabled={busy||!ngo||title.length<4} onClick={submit}>{busy?'Submitting…':'Submit support request'}</button></div>
   <div className="card"><h2>My Requests</h2>{!requests?<Skeleton n={2}/>:requests.length?requests.map(r=><div className="list-line" key={r.id}><span><b>{r.title}</b><small>{r.organization||'NGO'} · {r.status}</small></span><span className="chip">{r.type}</span></div>):<Empty icon="chat" text="No support requests yet."/>}</div>
  </div>
 </>;
}

function Expert(){
 const {notify}=useApp(); const [rows,run]=useLoad(()=>api('/ngo-hub/requests'),[]);
 const [answer,setAnswer]=useState({});
 const send=async(r)=>{try{await api('/ngo-hub/requests/'+r.id+'/answer',{method:'PATCH',body:{response:answer[r.id]||''}});notify('Advisory response sent.');run();}catch(e){notify(e.message)}};
 return <><PageHead title="NGO Expert Advisory" sub="Answer farmer advisory requests assigned by NGOs."/>
 {!rows?<Skeleton n={3}/>:rows.length?<div className="cards">{rows.map(r=><div className="card" key={r.id}><div className="bar"><h2>{r.title}</h2><span className="chip">{r.status}</span></div><p><b>Farmer:</b> {r.farmer_name}</p><p className="muted">{r.details}</p>{r.response?<div className="notice"><Icon n="check"/><span>{r.response}</span></div>:<><textarea rows="4" value={answer[r.id]||''} onChange={e=>setAnswer({...answer,[r.id]:e.target.value})} placeholder="Write agricultural guidance..."/><button className="btn" style={{marginTop:'.6rem'}} onClick={()=>send(r)}>Send advisory</button></>}</div>)}</div>:<Empty icon="chat" text="No advisory requests assigned."/>}</>;
}

function Supplier(){
 const {notify}=useApp(); const [rows,run]=useLoad(()=>api('/ngo-hub/requests'),[]);
 const update=async(id,status)=>{try{await api('/ngo-hub/requests/'+id+'/status',{method:'PATCH',body:{status}});notify('Distribution status updated.');run();}catch(e){notify(e.message)}};
 return <><PageHead title="NGO Supplier Support" sub="Manage input-support requests assigned by NGOs."/>
 {!rows?<Skeleton n={3}/>:rows.length?<div className="cards">{rows.map(r=><div className="card" key={r.id}><div className="bar"><h2>{r.title}</h2><span className="chip">{r.status}</span></div><p><b>Farmer:</b> {r.farmer_name}</p><p className="muted">{r.details}</p>{r.distribution_id&&<p><b>Input:</b> {r.input_name} · <b>Qty:</b> {r.quantity} · <span className="chip">{r.distribution_status}</span></p>}<div className="row"><button className="btn sm" onClick={()=>update(r.id,'in_progress')}>Prepare</button><button className="btn sm" onClick={async()=>{if(r.distribution_id)try{await api('/ngo-hub/distributions/'+r.distribution_id+'/status',{method:'PATCH',body:{status:'delivered'}});notify('Input marked delivered.');run();}catch(e){notify(e.message)}else update(r.id,'resolved')}}>Mark Delivered</button></div></div>)}</div>:<Empty icon="store" text="No input requests assigned."/>}</>;
}

export default function NGOSupport(){
 const {user}=useApp();
 if(user.role==='expert') return <Expert/>;
 if(user.role==='supplier') return <Supplier/>;
 return <FarmerSupport/>;
}
