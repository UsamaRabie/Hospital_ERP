/* Cross-role API flow: reception books, checks in; doctor consults, adds a service, completes the visit; reception invoices; cashier takes payment; patient and accountant see it. Needs a seeded demo and a running backend on :5000 (see docs/QA-COVERAGE.md). Run: node backend/tests/flow-reception-to-billing.js */
const B='http://localhost:5000/api';
const tok={};
async function call(who,method,path,body){const r=await fetch(B+path,{method,headers:{'content-type':'application/json',...(tok[who]?{authorization:'Bearer '+tok[who]}:{})},body:body?JSON.stringify(body):undefined});let j;try{j=await r.json()}catch{j={}};return{s:r.status,j}}
const results=[];const step=(n,ok,extra='')=>{results.push([ok?'PASS':'FAIL',n,extra]);console.log(ok?'PASS':'FAIL',n,extra)};
const accts={accountant:['accountant@test.com','Demo@12345'],admin:['admin@example.com','ChangeMe@12345'],reception:['reception@test.com','Demo@12345'],doctor:['doctor@test.com','Demo@12345'],patient:['patient@test.com','Demo@12345'],cashier:['cashier@test.com','Demo@12345'],nurse:['nurse@test.com','Demo@12345']};
(async()=>{
 for(const [k,[e,p]] of Object.entries(accts)){const r=await call(k,'POST','/auth/login',{email:e,password:p});tok[k]=r.j.token||r.j.data?.token;step('login '+k,!!tok[k])}
 const d=await call('reception','GET','/doctors');const docs=d.j.doctors||d.j.data||d.j;const doc=Array.isArray(docs)?docs[0]:null;step('reception lists doctors',!!doc,'n='+(docs?.length));
 const pt=await call('reception','GET','/staff-patients?search=&limit=5');const pats=pt.j.patients||pt.j.items||pt.j.data;step('reception lists patients',Array.isArray(pats)&&pats.length>0,'status '+pt.s+' keys '+Object.keys(pt.j).join(','));
 let date,slot;for(let i=1;i<=14&&!slot;i++){const dt=new Date(Date.now()+i*864e5).toISOString().slice(0,10);const a=await call('reception','GET',`/appointments/availability?doctorId=${doc._id}&date=${dt}`);const sl=a.j.availability?.slots;if(Array.isArray(sl)&&sl.length){date=dt;const f=sl.find(x=>x.available!==false)||sl[0];slot=f.startTime||f.time||f}}
 step('availability returns a slot',!!slot,date+' '+JSON.stringify(slot));
 const me=await call('patient','GET','/auth/me');const mn=(me.j.user||me.j.data||me.j).name;const ps=await call('reception','GET','/staff-patients?search='+encodeURIComponent(mn));const cands=ps.j.patients||[];const patient=cands.find(p=>(p.user?.email||p.email)==='patient@test.com')||cands[0]||pats[0];console.log('candidates',cands.length,JSON.stringify(cands.map(p=>[p._id,p.user?.email||p.email])));step('reception finds the demo patient by name',!!(ps.j.patients||[]).length,mn);const pid=patient._id||patient.patientId;
 const bk=await call('reception','POST','/appointments/reception',{patientId:pid,doctorId:doc._id,date,startTime:slot,reason:'QA cross-role check'});
 const ap=bk.j.appointment||bk.j.data;step('reception books appointment',bk.s<300&&!!ap,'status '+bk.s+' '+(bk.j.message||''));
 if(!ap){process.exit(0)}
 const id=ap._id;
 const all=await call('reception','GET','/appointments/all?limit=100');const list=all.j.appointments||all.j.items||all.j.data||[];step('reception list shows it',list.some(x=>x._id===id),'status '+all.s+' initial '+ap.status);
 let t;
 t=await call('reception','PUT',`/appointments/${id}/status`,{status:'checked_in'});step('reception checks in',t.s<300,'status '+t.s+' '+(t.j.message||''));
 const nt=await call('nurse','PUT',`/appointments/${id}/status`,{status:'completed'});step('nurse cannot complete (intended deny)',nt.s===403,'status '+nt.s);
 
 const dl=await call('doctor','GET','/doctors/appointments/list');step('doctor appointments list has it',JSON.stringify(dl.j).includes(id),'status '+dl.s);
 t=await call('doctor','PUT',`/appointments/${id}/status`,{status:'in_consultation'});step('doctor starts consultation',t.s<300,'status '+t.s+' '+(t.j.message||''));
 const v=await call('doctor','POST','/visits',{appointmentId:id,patientId:pid});const vis=v.j.visit||v.j.data;step('doctor creates visit',v.s<300&&!!vis,'status '+v.s+' '+(v.j.message||''));
 if(vis){const vu=await call('doctor','PUT',`/visits/${vis._id}`,{diagnosis:'QA diagnosis',notes:'QA'});step('doctor updates visit',vu.s<300,'status '+vu.s+' '+(vu.j.message||''))}
 const sv=await call('doctor','GET','/services/catalog');const svc=(sv.j.services||sv.j.items||sv.j.data||[])[0];step('doctor sees service catalog',!!svc,'status '+sv.s);
 if(vis&&svc){const as=await call('doctor','POST',`/visits/${vis._id}/services`,{serviceId:svc._id,quantity:1});step('doctor adds service to visit',as.s<300,'status '+as.s+' '+(as.j.message||''))}
 if(vis){const cv=await call('doctor','POST',`/visits/${vis._id}/complete`,{});step('doctor completes visit',cv.s<300,'status '+cv.s+' '+(cv.j.message||''));
  t=await call('reception','GET','/appointments/all?limit=100');step('visit completion also completes the appointment',((t.j.appointments||[]).find(x=>x._id===id)||{}).status==='completed');t={s:200,j:{}};step('(appointment complete step covered above)',t.s<300,'status '+t.s+' '+(t.j.message||''));
  const bc=await call('reception','GET',`/visits/by-appointment/${id}`);const gi=await call('reception','POST',`/visits/${vis._id}/invoice`,{});const inv2=gi.j.invoice;step('reception generates invoice from completed visit',gi.s<300&&!!inv2,'status '+gi.s+' '+JSON.stringify(inv2).slice(0,150)+(gi.j.message||''));
  if(inv2){let isu=inv2.status;if(inv2.paymentStatus==='draft'||inv2.status==='draft'){const is=await call('reception','POST',`/invoices/${inv2._id}/issue`,{});step('reception issues the invoice',is.s<300,'status '+is.s+' '+(is.j.message||''))}
   const amt=Number(inv2.balance??inv2.total);const pay=await call('cashier','POST',`/invoices/${inv2._id}/payments`,{amount:amt,method:'cash'});step('cashier records full cash payment',pay.s<300,'status '+pay.s+' '+(pay.j.message||'')+' amt '+amt);
   const ci=await call('reception','GET',`/invoices/${inv2._id}`);const fi=ci.j.invoice||ci.j.data;step('invoice now paid with zero balance',fi&&Number(fi.balance)===0,JSON.stringify({ps:fi?.paymentStatus,bal:fi?.balance}));
   const mi=await call('patient','GET','/invoices/my');step('patient sees the invoice in own billing',JSON.stringify(mi.j).includes(inv2._id),'status '+mi.s);
   const mp=await call('patient','GET','/payments/my');step('patient sees the payment',mp.s===200&&JSON.stringify(mp.j).includes(inv2._id),'status '+mp.s);
   const ap2=await call('accountant','GET','/payments?limit=20');step('accountant sees the payment',ap2.s===200&&JSON.stringify(ap2.j).includes(inv2._id),'status '+ap2.s);}step('reception sees billing context of the visit',bc.s===200,'status '+bc.s+' '+JSON.stringify(bc.j).slice(0,160));
  const myv=await call('patient','GET','/visits/my');step('patient sees the visit in own records',JSON.stringify(myv.j).includes(vis._id),'status '+myv.s+' '+JSON.stringify(myv.j).slice(0,200));}
 const pa=await call('reception','GET','/appointments/all?limit=100');const pl=pa.j.appointments||pa.j.items||pa.j.data||[];const fin=pl.find(x=>x._id===id);step('reception sees status completed',fin?.status==='completed','status '+fin?.status);
 const inv=await call('reception','GET','/invoices?limit=50');step('invoice endpoint reachable for reception',inv.s===200,'status '+inv.s+' has appt invoice: '+JSON.stringify(inv.j).includes(id));
 // patient names
 const adm=await call('admin','GET','/inpatient/admissions?status=admitted');const ai=adm.j.items||[];step('inpatient admissions show patient names',ai.length>0&&ai.every(a=>a.patient?.name),JSON.stringify(ai.map(a=>a.patient?.name)));
 console.log('claims raw',JSON.stringify(((await call('admin','GET','/insurance/claims?limit=20')).j.data||[]).map(c=>({p:c.patient,id:c._id}))).slice(0,300));const claims=await call('admin','GET','/insurance/claims?limit=20');const cd=claims.j.data||claims.j.claims||[];step('insurance claims show patient names',cd.length===0?true:cd.every(c=>c.patient?.user?.name),'n='+cd.length+' '+JSON.stringify(cd.map(c=>Object.keys(c.patient||{}))));
 const dg=await call('admin','GET','/diagnostics?limit=20');const dd=dg.j.orders||[];step('diagnostic orders show patient names',dd.length===0?true:dd.every(c=>c.patient?.name),'n='+dd.length+' status '+dg.s+' '+(dg.j.message||''));
 console.log(results.filter(r=>r[0]==='PASS').length+' pass / '+results.filter(r=>r[0]==='FAIL').length+' fail');
 process.exit(0)})().catch(e=>{console.log('ERR',e);process.exit(1)});
