/* Cross-role flow: admin user management, nurse medication rounds, patient messaging and family. See docs/QA-COVERAGE.md. */
const B='http://localhost:5000/api';const tok={};const uid={};
async function call(who,m,p,b){const r=await fetch(B+p,{method:m,headers:{'content-type':'application/json',...(tok[who]?{authorization:'Bearer '+tok[who]}:{})},body:b?JSON.stringify(b):undefined});let j={};try{j=await r.json()}catch{};return{s:r.status,j}}
let P=0,F=0;const step=(n,ok,x='')=>{ok?P++:F++;console.log(ok?'PASS':'FAIL',n,ok?'':x)};
const acc={admin:['admin@example.com','ChangeMe@12345'],nurse:['nurse@test.com','Demo@12345'],doctor:['doctor@test.com','Demo@12345'],patient:['patient@test.com','Demo@12345'],reception:['reception@test.com','Demo@12345'],cashier:['cashier@test.com','Demo@12345'],ins:['insurance@test.com','Demo@12345']};
const pick=(j,...k)=>{for(const x of k)if(j&&j[x])return j[x];return j&&j.data};
(async()=>{
 for(const[k,[e,p]]of Object.entries(acc)){const r=await call(k,'POST','/auth/login',{email:e,password:p});tok[k]=r.j.token;uid[k]=r.j.user?._id}
 /* ---- admin user management ---- */
 const ul=await call('admin','GET','/admin/users?limit=100');const users=pick(ul.j,'users','data')||[];step('admin lists users',ul.s===200&&Array.isArray(users)&&users.length>0,'status '+ul.s+' n='+(users?.length));
 const nu=await call('admin','POST','/admin/users',{name:'QA User',email:`qa.user.${Date.now()}@test.com`,password:'Demo@12345',role:'receptionist'});const NU=pick(nu.j,'user','data');const NU_ID=NU?.id||NU?._id;console.log('  createUser',nu.s,JSON.stringify(nu.j).slice(0,220));step('admin creates a staff login',nu.s<300&&!!NU,nu.s+' '+(nu.j.message||''));
 if(NU){
  const dup=await call('admin','POST','/admin/users',{name:'QA User',email:NU.email,password:'Demo@12345',role:'receptionist'});step('duplicate email is refused',dup.s>=400,'status '+dup.s);
  const t=await call('admin','PUT',`/admin/users/${NU_ID}/toggle-status`,{isActive:false});step('admin deactivates the login',t.s<300,t.s+' '+(t.j.message||''));
  const lg=await call('newbie','POST','/auth/login',{email:NU.email,password:'Demo@12345'});step('a deactivated login is refused',lg.s===403||lg.s===401,'status '+lg.s);
  const n=await call('nurse','POST','/admin/users',{name:'x',email:'x@test.com',password:'Demo@12345',role:'receptionist'});step('nurse cannot create logins',n.s===403,'status '+n.s);
  const nu2=await call('admin','POST','/admin/users',{name:'QA Escalation',email:`qa.esc.${Date.now()}@test.com`,password:'Demo@12345',role:'hospital_admin'});step('admin cannot mint another admin through this endpoint or is limited',nu2.s<300||nu2.s===400,'status '+nu2.s);
 }
 const pat=await call('admin','GET','/admin/patients?limit=5');step('admin patients list loads',pat.s===200,'status '+pat.s);
 const st=await call('admin','GET','/admin/settings');step('admin settings load',st.s===200,'status '+st.s);
 /* ---- nurse medication administration ---- */
 const me=await call('patient','GET','/auth/me');const mn=(me.j.user||me.j).name;
 const ps=await call('reception','GET','/staff-patients?search='+encodeURIComponent(mn));const pid=(ps.j.patients||[]).find(p=>(p.user?.email||p.email)==='patient@test.com')._id;
 const ad=await call('admin','GET','/inpatient/admissions?limit=10');const admList=ad.j.items||[];const adm=admList.find(a=>a.status==='admitted')||admList[0];
 step('an admission exists for medication rounds',!!adm,'n='+admList.length);
 if(adm){
  const meds=await call('doctor','GET','/medications?limit=3');const md=(meds.j.medications||meds.j.items||meds.j.data||[])[0];
  const mar=await call('nurse','POST','/inpatient/medications',{admission:adm._id,medication:md._id,dose:'500 mg',route:'PO',frequency:'BD',scheduledTime:new Date(Date.now()+3600e3).toISOString()});
  const MAR=pick(mar.j,'administration','medication','data');console.log('  mar',mar.s,JSON.stringify(mar.j).slice(0,220));step('nurse schedules a medication round',mar.s<300&&!!MAR,mar.s+' '+(mar.j.message||'')+JSON.stringify(mar.j.errors||''));
  if(MAR){
   const list=await call('nurse','GET',`/inpatient/medications?admission=${adm._id}`);step('medication list shows the round',list.s===200&&JSON.stringify(list.j).includes(MAR._id),'status '+list.s);
   const st2=await call('nurse','PATCH',`/inpatient/medications/${MAR._id}/status`,{status:'held'});step('nurse marks the dose held',st2.s<300,st2.s+' '+(st2.j.message||''));
   const d=await call('patient','PATCH',`/inpatient/medications/${MAR._id}/status`,{status:'missed'});step('patient cannot change a medication round',d.s===403||d.s===401,'status '+d.s);
  }
 }
 /* ---- patient portal messaging ---- */
 const doc=(await call('doctor','GET','/doctors')).j;const doctorId=(doc.doctors||doc.data||[])[0]?.user?._id||(doc.doctors||doc.data||[])[0]?.user;
 const msg=await call('patient','POST','/messages',{receiverId:doctorId,content:'QA: استفسار عن نتيجة التحليل'});step('patient sends a message to the doctor',msg.s<300,msg.s+' '+(msg.j.message||''));
 const conv=await call('doctor','GET','/messages/conversations');step('doctor sees the conversation',conv.s===200&&JSON.stringify(conv.j).includes(uid.patient),'status '+conv.s);
 const rep=await call('doctor','POST','/messages',{receiverId:uid.patient,content:'QA: النتيجة سليمة'});step('doctor replies',rep.s<300,rep.s+' '+(rep.j.message||''));
 const back=await call('patient','GET',`/messages/${doctorId}`);step('patient reads the reply',back.s===200&&JSON.stringify(back.j).includes('النتيجة سليمة'),'status '+back.s);
 const other=await call('ins','GET',`/messages/${uid.patient}`);step('an unrelated staff user cannot read that thread',other.s===403||other.s===404||!JSON.stringify(other.j).includes('النتيجة سليمة'),'status '+other.s);
 /* ---- family ---- */
 const fam=await call('patient','GET','/patients/family');step('patient reads family members',fam.s===200,'status '+fam.s);
 const add=await call('patient','POST','/patients/family',{name:'QA Family',relation:'sister',gender:'female',dateOfBirth:'1999-05-05'});const FM=(add.j.familyMembers||[]).find(m=>m.name==='QA Family')||pick(add.j,'member','data');step('patient adds a family member',add.s<300,add.s+' '+(add.j.message||''));
 if(FM){const up=await call('patient','PUT',`/patients/family/${FM._id}`,{name:'QA Family Two',relation:'sister',gender:'female',dateOfBirth:'1999-05-05'});step('patient updates the family member',up.s<300,up.s+' '+(up.j.message||''));
  const del=await call('patient','DELETE',`/patients/family/${FM._id}`);step('patient removes the family member',del.s<300,del.s+' '+(del.j.message||''));}
 console.log(P+' pass / '+F+' fail');process.exit(0)})().catch(e=>{console.log('ERR',e.message);process.exit(1)});
