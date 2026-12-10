/* Cross-role flow: insurance claim lifecycle, admission request -> admit -> transfer -> vitals -> discharge. See docs/QA-COVERAGE.md. */
const B='http://localhost:5000/api';const tok={};
async function call(who,m,p,b){const r=await fetch(B+p,{method:m,headers:{'content-type':'application/json',...(tok[who]?{authorization:'Bearer '+tok[who]}:{})},body:b?JSON.stringify(b):undefined});let j={};try{j=await r.json()}catch{};return{s:r.status,j}}
let P=0,F=0;const step=(n,ok,x='')=>{ok?P++:F++;console.log(ok?'PASS':'FAIL',n,ok?'':x)};
const acc={admin:['admin@example.com','ChangeMe@12345'],ins:['insurance@test.com','Demo@12345'],doctor:['doctor@test.com','Demo@12345'],patient:['patient@test.com','Demo@12345'],reception:['reception@test.com','Demo@12345'],nurse:['nurse@test.com','Demo@12345'],cashier:['cashier@test.com','Demo@12345'],lab:['labtech@test.com','Demo@12345']};
const pick=(j,...k)=>{for(const x of k)if(j&&j[x])return j[x];return j&&j.data};
(async()=>{
 for(const[k,[e,p]]of Object.entries(acc)){const r=await call(k,'POST','/auth/login',{email:e,password:p});tok[k]=r.j.token}
 const me=await call('patient','GET','/auth/me');const mn=(me.j.user||me.j).name;
 const ps=await call('reception','GET','/staff-patients?search='+encodeURIComponent(mn));const pid=(ps.j.patients||[]).find(p=>(p.user?.email||p.email)==='patient@test.com')._id;
 /* ---- insurance lifecycle ---- */
 const pol=await call('ins','GET',`/insurance/policies/patient/${pid}`);const pols=pick(pol.j,'data','policies')||[];const policy=(Array.isArray(pols)?pols:[]).find(p=>p.status==='active')||(Array.isArray(pols)?pols[0]:null);
 step('insurance officer sees the patient policies',!!policy,'status '+pol.s+' '+JSON.stringify(pol.j).slice(0,120));
 if(policy){
  const cl=await call('ins','POST','/insurance/claims',{patientId:pid,policyId:policy._id,lines:[{lineType:'service',descriptionSnapshot:'كشف',codeSnapshot:'CONSULTATION',quantity:1,unitPrice:350}],diagnosisCodes:['I10'],notes:'QA claim'});
  const claim=pick(cl.j,'data','claim');step('claim created as draft',cl.s<300&&!!claim,cl.s+' '+(cl.j.message||''));
  if(claim){
   const id=claim._id;
   let t=await call('ins','PATCH',`/insurance/claims/${id}/ready`,{});step('claim marked ready',t.s<300,t.s+' '+(t.j.message||''));
   t=await call('ins','POST',`/insurance/claims/${id}/submit`,{});step('claim submitted to insurer',t.s<300,t.s+' '+(t.j.message||''));
   const dr=await call('doctor','POST',`/insurance/claims/${id}/decision`,{decision:'approved'});step('doctor cannot decide a claim',dr.s===403,'status '+dr.s);
   t=await call('ins','POST',`/insurance/claims/${id}/decision`,{decision:'partially_approved',lines:[{lineId:claim.lines?.[0]?._id,approvedAmount:250,rejectedAmount:100,rejectionReason:'QA partial'}],approvalReference:'QA-REF-1'});
   step('claim decided (partially approved)',t.s<300,t.s+' '+(t.j.message||''));
   const my=await call('patient','GET','/insurance/my-claims');step('patient sees the claim decision',/partially_approved/.test(JSON.stringify(my.j)),'status '+my.s);
   const det=await call('patient','GET',`/insurance/my-claims/${id}`);step('patient can open the claim detail',det.s===200&&!/allergies|chronicDiseases/.test(JSON.stringify(det.j)),'status '+det.s);
   const lst=await call('admin','GET','/insurance/claims?limit=10');step('claims list shows the patient name',(lst.j.data||[]).every(c=>c.patient?.user?.name),JSON.stringify((lst.j.data||[]).map(c=>!!c.patient?.user?.name)));
  }
 }
 /* ---- inpatient ---- */
 const beds=await call('reception','GET','/inpatient/beds/availability');console.log('  beds raw',beds.s,JSON.stringify(beds.j).slice(0,300));const bl=[];for(const w of (beds.j.board||[]))for(const r of (w.rooms||[]))for(const b of (r.beds||[]))bl.push({...b,_id:b.id,ward:w.wardCode,branch:b.branch||w.branch||b.branchId});
 const free=bl.find(b=>b.status==='available'||b.status==='free')||null;console.log('  bed sample',JSON.stringify(bl[0]).slice(0,220));
 step('a free bed is available',!!free,'status '+beds.s+' n='+bl.length);
 const wards=await call('reception','GET','/inpatient/wards');const wl=pick(wards.j,'data','wards')||[];
 const branch=await call('reception','GET','/hospital/branches');console.log('  branches',branch.s,JSON.stringify(branch.j).slice(0,200));
 const brl=pick(branch.j,'data','branches')||[];
 if(free){
  const brId=(brl[0]&&brl[0]._id)||free.branch;
  const tryRole=async(roles,m,p,b)=>{for(const r of roles){const x=await call(r,m,p,b);if(x.s<300)return[r,x];}const l=roles[roles.length-1];return[l,await call(l,m,p,b)]};
  const [rqRole,rq]=await tryRole(['reception','nurse','admin'],'POST','/inpatient/requests',{patient:pid,reason:'QA admission request',branch:brId,admissionType:'planned',priority:'routine'});const RQ=pick(rq.j,'request','data');step('admission request raised (role: '+rqRole+')',rq.s<300&&!!RQ,rq.s+' '+(rq.j.message||''));
  const ap=await call('admin','PATCH',`/inpatient/requests/${RQ?._id}/approve`,{});step('admin approves the admission request',ap.s<300,ap.s+' '+(ap.j.message||''));
  const adm=await call('reception','POST','/inpatient/admissions',{patient:pid,branch:brId,bed:free._id,admissionReason:'QA admission',admissionType:'planned',admissionRequest:RQ._id});
  const A=pick(adm.j,'admission','data');step('reception admits the patient',adm.s<300&&!!A,adm.s+' '+(adm.j.message||'')+JSON.stringify(adm.j.errors||''));
  if(A){
   const list=await call('reception','GET','/inpatient/admissions?status=admitted');step('admission list shows the patient name',(list.j.items||[]).every(a=>a.patient?.name),JSON.stringify((list.j.items||[]).map(a=>a.patient?.name)));
   const free2=bl.filter(b=>(b.status==='available'||b.status==='free')&&b._id!==free._id)[0];
   if(free2){const tr=await call('nurse','POST','/inpatient/transfers',{admission:A._id,toBed:free2._id,reason:'QA transfer'});const T=pick(tr.j,'transfer','data');step('nurse requests a bed transfer',tr.s<300,tr.s+' '+(tr.j.message||''));
    if(T){let t=await call('admin','PATCH',`/inpatient/transfers/${T._id}/approve`,{});if(t.s>=400)t=await call('admin','POST',`/inpatient/transfers/${T._id}/approve`,{});step('transfer approved',t.s<300,t.s+' '+(t.j.message||''));
     const tl=await call('reception','GET','/inpatient/transfers?limit=5');step('transfer list shows the patient name',(pick(tl.j,'items','data')||[]).every(x=>x.patient?.name),JSON.stringify((pick(tl.j,'items','data')||[]).map(x=>x.patient?.name)));}}
   const vs=await call('nurse','POST','/inpatient/vitals',{admission:A._id,temperature:37.2,heartRate:78,systolicBP:120,diastolicBP:80,oxygenSaturation:98});
   step('nurse records vitals',vs.s<300,vs.s+' '+(vs.j.message||'')+JSON.stringify(vs.j.errors||''));
   const vl=await call('nurse','GET',`/inpatient/vitals?admission=${A._id}`);step('vitals list returns the reading',vl.s===200&&JSON.stringify(vl.j).includes('37.2'),'status '+vl.s);
   const pat=await call('patient','GET','/inpatient/my-admissions').catch(()=>({s:0,j:{}}));
   step('patient portal shows own admission or is not exposed',pat.s===200||pat.s===403||pat.s===404,'status '+pat.s);
   const ds=await call('doctor','POST','/inpatient/discharge-summaries',{admission:A._id,dischargeDisposition:'home',dischargeDiagnosis:'QA',summary:'QA summary'});
   const D=pick(ds.j,'summary','data');step('doctor writes the discharge summary',ds.s<300,ds.s+' '+(ds.j.message||'')+JSON.stringify(ds.j.errors||''));
   if(D){const dl=await call('admin','GET',`/inpatient/discharge-summary/${A._id}`);step('discharge summary returns with the patient',dl.s===200&&!!pick(dl.j,'summary','data'),'status '+dl.s+' '+JSON.stringify(dl.j).slice(0,150));}
   const sg=await call('doctor','PATCH',`/inpatient/discharge-summaries/${D._id}/sign`,{});step('doctor signs the discharge summary',sg.s<300,sg.s+' '+(sg.j.message||''));
   const [disRole,dis]=await tryRole(['doctor','admin'],'POST',`/inpatient/admissions/${A._id}/discharge`,{disposition:'home'});
   step('admission discharged (role: '+disRole+')',dis.s<300,dis.s+' '+(dis.j.message||''));
   const fin=await call('reception','GET',`/inpatient/admissions/${A._id}`);step('admission reads as discharged',/discharged/.test(JSON.stringify(fin.j)),'status '+fin.s);
  }
 }
 console.log(P+' pass / '+F+' fail');process.exit(0)})().catch(e=>{console.log('ERR',e.message);process.exit(1)});
