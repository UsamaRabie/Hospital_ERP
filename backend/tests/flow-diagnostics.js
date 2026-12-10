/* Cross-role flow: doctor orders lab and radiology, technicians work them, patient sees finalised results. See docs/QA-COVERAGE.md. */
const B='http://localhost:5000/api';const tok={};
async function call(who,m,p,b){const r=await fetch(B+p,{method:m,headers:{'content-type':'application/json',...(tok[who]?{authorization:'Bearer '+tok[who]}:{})},body:b?JSON.stringify(b):undefined});let j={};try{j=await r.json()}catch{};return{s:r.status,j}}
let P=0,F=0;const step=(n,ok,x='')=>{ok?P++:F++;console.log(ok?'PASS':'FAIL',n,ok?'':x)};
const acc={admin:['admin@example.com','ChangeMe@12345'],doctor:['doctor@test.com','Demo@12345'],patient:['patient@test.com','Demo@12345'],lab:['labtech@test.com','Demo@12345'],rad:['radiology@test.com','Demo@12345'],nurse:['nurse@test.com','Demo@12345'],reception:['reception@test.com','Demo@12345'],cashier:['cashier@test.com','Demo@12345']};
(async()=>{
 for(const[k,[e,p]]of Object.entries(acc)){const r=await call(k,'POST','/auth/login',{email:e,password:p});tok[k]=r.j.token}
 const cat=await call('doctor','GET','/services/catalog');const sv=cat.j.services||cat.j.items||cat.j.data||[];console.log('catalog',sv.length,JSON.stringify(sv.slice(0,40).map(x=>[x.category,x.name,x.code])).slice(0,500));
 const labS=sv.find(x=>/lab|مختبر|تحليل/i.test(x.category||x.type||''));const radS=sv.find(x=>/imaging|rad/i.test(x.category||x.type||''));
 step('catalog has a lab and a radiology service',!!labS&&!!radS,JSON.stringify([...new Set(sv.map(x=>x.category))]));
 if(!labS||!radS)return process.exit(0);
 const me=await call('patient','GET','/auth/me');const mn=(me.j.user||me.j.data||me.j).name;
 const ps=await call('reception','GET','/staff-patients?search='+encodeURIComponent(mn));const pat=(ps.j.patients||[]).find(p=>(p.user?.email||p.email)==='patient@test.com');const pid=pat._id;
 for(const [dom,svc,tech,other] of [['lab',labS,'lab','rad'],['radiology',radS,'rad','lab']]){
  const o=await call('doctor','POST','/diagnostics',{patientId:pid,domain:dom,priority:'routine',clinicalIndication:'QA '+dom,items:[{serviceId:svc._id}]});const ord=o.j.order||o.j.data;step(dom+': doctor orders',o.s<300&&!!ord,o.s+' '+(o.j.message||''));if(!ord)continue;const id=ord._id;
  const lst=await call(tech,'GET','/diagnostics?limit=50');step(dom+': matching technician sees the order',JSON.stringify(lst.j).includes(id),'status '+lst.s);
  const lo=await call(other,'GET','/diagnostics?limit=50');step(dom+': the other domain technician does not see it',!JSON.stringify(lo.j).includes(id),'status '+lo.s);
  const nn=await call('nurse','GET','/diagnostics?limit=50');step(dom+': nurse can read status',nn.s===200&&JSON.stringify(nn.j).includes(id),'status '+nn.s);
  const nd=await call('nurse','POST',`/diagnostics/${id}/accept`,{});step(dom+': nurse cannot accept',nd.s===403,'status '+nd.s);
  const rc=await call('rad'===tech?'lab':'rad','POST',`/diagnostics/${id}/accept`,{});step(dom+': other-domain tech cannot accept',rc.s===403||rc.s===404,'status '+rc.s);
  let t=await call(tech,'POST',`/diagnostics/${id}/accept`,{});step(dom+': technician accepts',t.s<300,t.s+' '+(t.j.message||''));
  if(dom==='lab'){t=await call(tech,'POST',`/diagnostics/${id}/specimen`,{type:'blood',accessionNumber:'ACC-QA-'+Date.now()});step('lab: specimen collected',t.s<300,t.s+' '+(t.j.message||''))}
  t=await call(tech,'POST',`/diagnostics/${id}/start`,{});step(dom+': technician starts',t.s<300,t.s+' '+(t.j.message||''));
  t=await call(tech,'POST',`/diagnostics/${id}/perform`,{});step(dom+': technician performs',t.s<300,t.s+' '+(t.j.message||''));
  const body=dom==='lab'?{values:[{name:'Hb',valueNumeric:13.5,unit:'g/dL'}],impression:'normal'}:{findings:'No acute findings',impression:'Normal study',reportText:'QA report'};
  t=await call(tech,'POST',`/diagnostics/${id}/result`,body);step(dom+': technician saves result',t.s<300,t.s+' '+(t.j.message||'')+JSON.stringify(t.j.errors||''));
  const pre=await call('patient','GET','/diagnostics/my/results');step(dom+': patient does not see an unfinalised result',!JSON.stringify(pre.j).includes(id),'leak');
  t=await call(tech,'POST',`/diagnostics/${id}/result/finalize`,{});step(dom+': technician finalises',t.s<300,t.s+' '+(t.j.message||''));
  const dr=await call('doctor','GET',`/diagnostics/${id}`);step(dom+': doctor reads the final result',dr.s===200&&/final|completed/i.test(JSON.stringify(dr.j)),'status '+dr.s);
  t=await call('doctor','POST',`/diagnostics/${id}/review`,{notes:'reviewed QA'});step(dom+': doctor reviews',t.s<300,t.s+' '+(t.j.message||''));
  const po=await call('patient','GET','/diagnostics/my/results');step(dom+': patient sees the finalised result',JSON.stringify(po.j).includes(id),'status '+po.s);
  const iv=await call('reception','POST',`/diagnostics/${id}/invoice`,{});step(dom+': reception invoices the order',iv.s<300,iv.s+' '+(iv.j.message||''));
 }
 const adm=await call('admin','GET','/diagnostics?limit=20');const od=adm.j.orders||[];step('admin list shows patient names on orders',od.length>0&&od.every(o=>o.patient?.name),JSON.stringify(od.map(o=>o.patient)));
 console.log(P+' pass / '+F+' fail');process.exit(0)})().catch(e=>{console.log('ERR',e);process.exit(1)});
