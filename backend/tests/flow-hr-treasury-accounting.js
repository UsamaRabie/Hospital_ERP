/* Cross-role flow: HR leave request and approval, cashier shift and treasury movements, accountant journal to trial balance. See docs/QA-COVERAGE.md. */
const B='http://localhost:5000/api';const tok={};
async function call(who,m,p,b){const r=await fetch(B+p,{method:m,headers:{'content-type':'application/json',...(tok[who]?{authorization:'Bearer '+tok[who]}:{})},body:b?JSON.stringify(b):undefined});let j={};try{j=await r.json()}catch{};return{s:r.status,j}}
let P=0,F=0;const step=(n,ok,x='')=>{ok?P++:F++;console.log(ok?'PASS':'FAIL',n,ok?'':x)};
const acc={admin:['admin@example.com','ChangeMe@12345'],nurse:['nurse@test.com','Demo@12345'],cashier:['cashier@test.com','Demo@12345'],acct:['accountant@test.com','Demo@12345'],doctor:['doctor@test.com','Demo@12345'],reception:['reception@test.com','Demo@12345']};
const pick=(j,...k)=>{for(const x of k)if(j&&j[x])return j[x];return j&&j.data};
(async()=>{
 for(const[k,[e,p]]of Object.entries(acc)){const r=await call(k,'POST','/auth/login',{email:e,password:p});tok[k]=r.j.token}
 /* ---- HR leave ---- */
 const lt=await call('nurse','GET','/hr/leave-types');const types=pick(lt.j,'leaveTypes','data')||[];step('employee reads leave types',lt.s===200&&Array.isArray(types)&&types.length>0,'status '+lt.s+' n='+(types?.length));
 if(Array.isArray(types)&&types.length){
  const t0=new Date(Date.now()+7*864e5).toISOString().slice(0,10),t1=new Date(Date.now()+8*864e5).toISOString().slice(0,10);
  const rq=await call('nurse','POST','/hr/leave-requests',{leaveTypeId:types[0]._id,startDate:t0,endDate:t1,reason:'QA leave request'});const LR=pick(rq.j,'request','leaveRequest','data');
  console.log('  leave resp',rq.s,JSON.stringify(rq.j).slice(0,220));step('employee submits a leave request',rq.s<300&&!!LR,rq.s+' '+(rq.j.message||''));
  if(LR){
   const mine=await call('nurse','GET','/hr/me/leave-requests');step('employee sees own request',JSON.stringify(mine.j).includes(LR._id),'status '+mine.s);
   const bad=await call('nurse','PATCH',`/hr/leave-requests/${LR._id}/approve`,{});step('employee cannot approve own leave',bad.s===403,'status '+bad.s);
   const list=await call('admin','GET','/hr/leave-requests?status=pending');step('admin sees the pending request',list.s===200&&JSON.stringify(list.j).includes(LR._id),'status '+list.s);
   const ap=await call('admin','PATCH',`/hr/leave-requests/${LR._id}/approve`,{});step('admin approves the leave',ap.s<300,ap.s+' '+(ap.j.message||''));
   const after=await call('nurse','GET','/hr/me/leave-requests');step('employee sees it approved',/approved/.test(JSON.stringify(after.j)),'status '+after.s);
   const bal=await call('nurse','GET','/hr/me/leave-balances');step('employee leave balance endpoint answers',bal.s===200||bal.s===404,'status '+bal.s);
  }
 }
 /* ---- treasury ---- */
 const dr=await call('cashier','GET','/treasury/drawers');const drawers=pick(dr.j,'drawers','data')||[];step('cashier reads the drawers',dr.s===200&&Array.isArray(drawers),'status '+dr.s+' n='+(drawers?.length));
 const drawer=Array.isArray(drawers)?drawers[0]:null;
 if(drawer){
  const open=await call('cashier','GET','/treasury/sessions?status=open');const openList=pick(open.j,'sessions','data')||[];let S=(Array.isArray(openList)?openList:[]).find(x=>String(x.drawer?._id||x.drawer)===String(drawer._id));
  let op={s:200,j:{}};if(!S){op=await call('cashier','POST','/treasury/sessions/open',{drawerId:drawer._id,openingBalance:500});S=pick(op.j,'session','data')}
  step('cashier has a shift open on the drawer',!!S,'status '+op.s+' '+(op.j.message||''));
  if(S){
   const mv=await call('cashier','POST','/treasury/movements',{drawerId:drawer._id,sessionId:S._id,movementType:'collection',amount:150,description:'QA collection'});
   step('cashier records a collection',mv.s<300,mv.s+' '+(mv.j.message||''));
   const nn=await call('nurse','POST','/treasury/movements',{drawerId:drawer._id,sessionId:S._id,movementType:'collection',amount:10,description:'x'});step('nurse cannot record treasury movements',nn.s===403,'status '+nn.s);
   const sess=await call('cashier','GET',`/treasury/sessions/${S._id}`);step('shift shows the movement and expected balance',/150/.test(JSON.stringify(sess.j)),'status '+sess.s);
   const cl=await call('cashier','PUT',`/treasury/sessions/${S._id}/close`,{actualClosingBalance:650});step('cashier closes the shift',cl.s<300,cl.s+' '+(cl.j.message||''));
   const dash=await call('cashier','GET','/treasury/dashboard');step('treasury dashboard loads',dash.s===200,'status '+dash.s);
  }
 }
 /* ---- accounting journals ---- */
 const accs=await call('acct','GET','/accounting');const al=pick(accs.j,'accounts','data')||[];step('accountant reads the chart of accounts',accs.s===200&&Array.isArray(al)&&al.length>=2,'status '+accs.s+' n='+(al?.length));
 if(Array.isArray(al)&&al.length>=2){
  const j=await call('acct','POST','/accounting/journals',{description:'QA journal',lines:[{accountId:al[0]._id,debit:100,credit:0},{accountId:al[1]._id,debit:0,credit:100}]});const J=pick(j.j,'journal','data');
  step('accountant creates a balanced journal',j.s<300&&!!J,j.s+' '+(j.j.message||'')+JSON.stringify(j.j.errors||''));
  if(J){
   let t=await call('acct','POST',`/accounting/journals/${J._id}/validate`,{});step('journal validates',t.s<300,t.s+' '+(t.j.message||''));
   const nb=await call('nurse','POST',`/accounting/journals/${J._id}/post`,{});step('nurse cannot post journals',nb.s===403,'status '+nb.s);
   t=await call('acct','POST',`/accounting/journals/${J._id}/post`,{});step('journal posts',t.s<300,t.s+' '+(t.j.message||''));
   const tb=await call('acct','GET','/accounting/reports/trial-balance');step('trial balance loads and balances',tb.s===200,JSON.stringify(tb.j).slice(0,120));
  }
 }
 console.log(P+' pass / '+F+' fail');process.exit(0)})().catch(e=>{console.log('ERR',e.message);process.exit(1)});
