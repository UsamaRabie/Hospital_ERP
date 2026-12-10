/* Shared-network login budget: a hospital's staff all sign in from one address,
   so a shift handover must never be throttled, while one account must still be
   protected from repeated wrong passwords. See docs/QA-COVERAGE.md. */
const B='http://localhost:5000/api';
let P=0,F=0;const step=(n,ok,x='')=>{ok?P++:F++;console.log(ok?'PASS':'FAIL',n,ok?'':x)};
async function call(m,p,b,tok){const r=await fetch(B+p,{method:m,headers:{'content-type':'application/json',...(tok?{authorization:'Bearer '+tok}:{})},body:b?JSON.stringify(b):undefined});let j={};try{j=await r.json()}catch{};return{s:r.status,j}}
const staff=[['admin@example.com','ChangeMe@12345'],['doctor@test.com','Demo@12345'],['patient@test.com','Demo@12345'],['reception@test.com','Demo@12345'],['accountant@test.com','Demo@12345'],['nurse@test.com','Demo@12345'],['pharmacist@test.com','Demo@12345'],['labtech@test.com','Demo@12345'],['radiology@test.com','Demo@12345'],['insurance@test.com','Demo@12345'],['inventory@test.com','Demo@12345'],['procurement@test.com','Demo@12345'],['cashier@test.com','Demo@12345']];
(async()=>{
 /* 1. a handover: every member of staff signs in from the same address, twice over */
 let throttled=0,failed=0;
 for(let round=0;round<3;round++){
  for(const [e,p] of staff){
   const r=await call('POST','/auth/login',{email:e,password:p});
   if(r.s===429)throttled++;
   if(r.s!==200)failed++;
  }
 }
 step('39 sign-ins from one address are never throttled',throttled===0,'429 count '+throttled);
 step('39 sign-ins from one address all succeed',failed===0,'non-200 count '+failed);

 /* 2. brute force on one account is still stopped */
 const admin=await call('POST','/auth/login',{email:'admin@example.com',password:'ChangeMe@12345'});
 const email='qa.lock.'+Date.now()+'@test.com';
 const cu=await call('POST','/admin/users',{name:'QA Lock Target',email,password:'Demo@12345',role:'nurse'},admin.j.token);
 step('admin creates a throwaway account for the lockout test',cu.s===201||cu.s===200,'status '+cu.s+' '+(cu.j.message||''));
 let wrong=0,accepted=0;
 for(let i=0;i<12;i++){
  const r=await call('POST','/auth/login',{email,password:'Wrong@'+i+'999'});
  if(r.s===401)wrong++;
  if(r.s===200)accepted++;
 }
 step('twelve wrong passwords are all refused',wrong===12,'refused '+wrong+' accepted '+accepted);
 step('no wrong password ever signs in',accepted===0,'accepted '+accepted);
 const after=await call('POST','/auth/login',{email,password:'Demo@12345'});
 step('the correct password is refused while the account is locked',after.s===401,'status '+after.s);
 step('a locked account answers exactly like a wrong password',JSON.stringify(after.j.message||'')===JSON.stringify((await call('POST','/auth/login',{email:'nobody@test.com',password:'x'})).j.message||''),JSON.stringify(after.j.message));
 console.log('\nsummary pass='+P+' fail='+F);
 process.exit(F?1:0);
})().catch(e=>{console.log('ERR',e.message);process.exit(1)});
