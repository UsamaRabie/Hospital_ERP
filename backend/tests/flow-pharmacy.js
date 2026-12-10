/* Cross-role flow: doctor prescribes, pharmacist dispenses, stock drops, patient and doctor see status. See docs/QA-COVERAGE.md. */
const B='http://localhost:5000/api';const tok={};
async function call(who,m,p,b){const r=await fetch(B+p,{method:m,headers:{'content-type':'application/json',...(tok[who]?{authorization:'Bearer '+tok[who]}:{})},body:b?JSON.stringify(b):undefined});let j={};try{j=await r.json()}catch{};return{s:r.status,j}}
let P=0,F=0;const step=(n,ok,x='')=>{ok?P++:F++;console.log(ok?'PASS':'FAIL',n,ok?'':x)};
const acc={admin:['admin@example.com','ChangeMe@12345'],doctor:['doctor@test.com','Demo@12345'],patient:['patient@test.com','Demo@12345'],pharm:['pharmacist@test.com','Demo@12345'],inv:['inventory@test.com','Demo@12345'],nurse:['nurse@test.com','Demo@12345'],reception:['reception@test.com','Demo@12345']};
(async()=>{
 for(const[k,[e,p]]of Object.entries(acc)){const r=await call(k,'POST','/auth/login',{email:e,password:p});tok[k]=r.j.token}
 const st=await call('inv','GET','/inventory/stock?limit=100');const rows=st.j.data||st.j.stock||[];const row=rows.find(r=>r.warehouse?.code==='WH-002')||rows[0];const inv=row.item;console.log('item',inv.name,inv.code);
 const meds=await call('doctor','GET','/medications?limit=100');const md=(meds.j.medications||meds.j.items||meds.j.data||[]);console.log('meds',md.length,md.slice(0,12).map(x=>x.genericName||x.name).join('|'));
 const med=md.find(x=>(x.genericName||'').toLowerCase().includes((inv.code||'').split('-')[1]?.toLowerCase()||'zz'))||md[0];
 const me=await call('patient','GET','/auth/me');const mn=(me.j.user||me.j.data||me.j).name;
 const ps=await call('reception','GET','/staff-patients?search='+encodeURIComponent(mn));const pid=(ps.j.patients||[]).find(p=>(p.user?.email||p.email)==='patient@test.com')._id;
 const stockOf=async()=>{const s=await call('inv','GET',`/inventory/item/${inv._id}/stock`);return JSON.stringify(s.j)};
 const bal=async()=>{const s=await call('inv','GET','/inventory/stock?limit=500');const rows=s.j.data||s.j.stock||[];return rows.reduce((a,r)=>a+Number(r.totalAvailable??r.availableQuantity??0),0)};
 const before=await bal();step('inventory manager reads stock for the drug',before>0,'before '+before+' item '+inv?.name);
 const rx=await call('doctor','POST','/prescriptions',{patientId:pid,items:[{medicationId:med._id,dosage:'1 tab',frequency:'twice daily',duration:'5 days',quantity:3}],notes:'QA rx'});const r=rx.j.prescription||rx.j.data;step('doctor creates prescription draft',rx.s<300&&!!r,rx.s+' '+(rx.j.message||''));
 if(!r)return process.exit(0);
 step('prescription is created as issued',r.status==='issued',r.status);const line=r.items[0]._id;
 const q=await call('pharm','GET','/pharmacy/queue');step('pharmacist queue shows it',JSON.stringify(q.j).includes(r._id),'status '+q.s);
 const nq=await call('nurse','GET','/pharmacy/queue');step('nurse cannot open the pharmacy queue',nq.s===403,'status '+nq.s);
 const nd=await call('nurse','POST',`/pharmacy/prescriptions/${r._id}/dispense`,{lines:[{itemId:line,quantity:1}]});step('nurse cannot dispense',nd.s===403,'status '+nd.s);
 const pr=await call('patient','GET','/prescriptions/my');step('patient sees the issued prescription',JSON.stringify(pr.j).includes(r._id),'status '+pr.s);
 const d=await call('pharm','POST',`/pharmacy/prescriptions/${r._id}/dispense`,{lines:[{itemId:line,quantity:3}],idempotencyKey:'qa-'+Date.now()+'-key'});step('pharmacist dispenses',d.s<300,d.s+' '+(d.j.message||''));
 const after=await bal();step('stock dropped by the dispensed quantity',before-after===3,`before ${before} after ${after}`);
 const q2=await call('pharm','GET','/pharmacy/queue');step('dispensed prescription leaves the actionable queue',!JSON.stringify(q2.j).includes(r._id),'still queued');
 const hist=await call('pharm','GET','/pharmacy/dispensing');step('dispensing history lists it',JSON.stringify(hist.j).includes(r._id),'status '+hist.s);
 const pr2=await call('patient','GET','/prescriptions/my');step('patient sees it as dispensed',/dispensed/.test(JSON.stringify(pr2.j)),'status '+pr2.s);
 const dr=await call('doctor','GET','/prescriptions/doctor');step('doctor sees dispensed status',/dispensed/.test(JSON.stringify(dr.j)),'status '+dr.s);
 const dup=await call('pharm','POST',`/pharmacy/prescriptions/${r._id}/dispense`,{lines:[{itemId:line,quantity:1}]});step('second dispense on a fully dispensed prescription is refused',dup.s>=400,'status '+dup.s);
 const mv=await call('inv','GET',`/inventory/movements?limit=5`);step('stock ledger shows the dispense movement',mv.s===200&&/DEDUCT|dispens/i.test(JSON.stringify(mv.j)),'status '+mv.s);
 console.log(P+' pass / '+F+' fail');process.exit(0)})().catch(e=>{console.log('ERR',e);process.exit(1)});
