const puppeteer=require('puppeteer-core');
const F='http://localhost:3000';const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const br=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
 const pg=await br.newPage();await pg.setViewport({width:1440,height:900});
 const posts=[];
 pg.on('response',async r=>{if(r.url().includes(':5000')&&['POST','PATCH'].includes(r.request().method())){let b='';try{b=(await r.text()).slice(0,200)}catch{};posts.push(r.status()+' '+r.request().method()+' '+r.url().replace('http://localhost:5000','')+' '+b)}});
 pg.on('pageerror',e=>console.log('  pageerror',String(e).slice(0,160)));
 pg.on('console',m=>{if(m.type()==='error')console.log('  console',m.text().slice(0,160))});
 await pg.goto(F+'/login',{waitUntil:'networkidle2'});
 await pg.type('input[type=email]','insurance@test.com');await pg.type('input[type=password]','Demo@12345');
 await Promise.all([pg.click('button[type=submit]'),pg.waitForNavigation({timeout:20000,waitUntil:'networkidle2'}).catch(()=>{})]);
 await sleep(1500);
 console.log('landing',new URL(pg.url()).pathname);

 /* discover a patient that actually holds an active policy, using the same endpoints the UI calls */
 const found=await pg.evaluate(async()=>{
  const j=async u=>{const r=await fetch('http://localhost:5000/api'+u,{credentials:'include'});try{return await r.json()}catch{return null}};
  const list=await j('/staff-patients?page=1&limit=50');
  const pts=(list&&(list.patients||list.data))||[];
  for(const p of pts){
   const pol=await j('/insurance/policies/patient/'+p._id);
   const arr=(pol&&pol.data)||[];
   if(arr.length)return {id:p._id,name:(p.user&&p.user.name)||p.name,policy:arr[0]._id,policies:arr.length};
  }
  return {count:pts.length,sample:pts.slice(0,3).map(p=>({id:p._id,name:p.user&&p.user.name}))};
 });
 console.log('patient-with-policy',JSON.stringify(found));

 await pg.goto(F+'/admin/insurance/claims',{waitUntil:'networkidle2'});await sleep(2500);
 const before=await pg.evaluate(()=>document.body.innerText.slice(0,400).replace(/\n+/g,' | '));
 console.log('page-before',before.slice(0,300));
 const opened=await pg.evaluate(()=>{const b=Array.from(document.querySelectorAll('button')).find(x=>/مطالبة جديدة/.test(x.textContent));if(!b)return false;b.click();return true});
 console.log('clicked-new-claim',opened);await sleep(2000);
 const scope=await pg.evaluateHandle(()=>{
  const panels=Array.from(document.querySelectorAll('div.fixed.inset-0.z-50 > div.relative'));
  return panels.find(p=>p.textContent.includes('بنود المطالبة'))||panels[panels.length-1]||document.body;
 });
 const scopeText=await pg.evaluate(e=>e.textContent.slice(0,200).replace(/\s+/g,' '),scope);
 console.log('modal-scope',scopeText.slice(0,120));
 const ins=await scope.$$('input');
 console.log('modal inputs',ins.length);
 const term=(found.name||'محم').slice(0,4);
 await pg.evaluate(e=>{const i=e.querySelector('input');i.focus()},scope);
 await pg.keyboard.type(term,{delay:40});
 await sleep(2000);
 const results=await scope.$$('div.absolute button, button');
 const labels=await pg.evaluate(e=>Array.from(e.querySelectorAll('button')).map(b=>b.textContent.trim()).filter(t=>t&&t.length<60),scope);
 console.log('modal buttons',JSON.stringify(labels).slice(0,300));
 /* click the patient result row (the dropdown buttons sit above the footer buttons) */
 const picked=await pg.evaluate((e,target)=>{
  const btns=Array.from(e.querySelectorAll('button')).filter(b=>!['إلغاء','إنشاء','إضافة بند'].includes(b.textContent.trim())&&b.className.includes('w-full'));
  if(!btns.length)return null;btns[0].click();return btns[0].textContent.trim();
 },scope,found.name);
 console.log('picked-patient',picked);
 await sleep(2500);
 const selVals=await pg.evaluate(e=>Array.from(e.querySelectorAll('select')).map(s=>({n:s.options.length,first:s.options[1]&&s.options[1].textContent.trim(),val:s.value})),scope);
 console.log('selects-after-patient',JSON.stringify(selVals));
 /* choose the policy */
 const policyOk=await pg.evaluate(e=>{const s=e.querySelector('select');if(!s||s.options.length<2)return false;s.selectedIndex=1;s.dispatchEvent(new Event('change',{bubbles:true}));return s.options[1].textContent.trim()},scope);
 console.log('policy',policyOk);
 await sleep(800);
 await pg.evaluate(e=>{const b=Array.from(e.querySelectorAll('button')).find(x=>/إضافة بند/.test(x.textContent));b&&b.click()},scope);
 await sleep(1200);
 const svc=await pg.evaluate(e=>{const ss=Array.from(e.querySelectorAll('select'));const s=ss[ss.length-1];if(!s||s.options.length<2)return {ok:false,n:s?s.options.length:0};s.selectedIndex=1;s.dispatchEvent(new Event('change',{bubbles:true}));return {ok:true,label:s.options[1].textContent.trim(),n:s.options.length}},scope);
 console.log('service',JSON.stringify(svc));
 await sleep(800);
 const nums=await pg.evaluate(e=>Array.from(e.querySelectorAll('input[type=number]')).map(i=>i.value),scope);
 console.log('line-numbers',JSON.stringify(nums));
 if(nums.length<2||!Number(nums[1])){await pg.evaluate(e=>{const i=e.querySelector('input[type=number]:nth-of-type(1)');return true},scope);}
 const totalText=await pg.evaluate(e=>{const p=Array.from(e.querySelectorAll('p')).find(x=>x.textContent.includes('الإجمالي'));return p?p.textContent.trim():''},scope);
 console.log('total-line',totalText);
 await pg.screenshot({path:'/tmp/shots/ui_claim_form.png'});
 await pg.evaluate(e=>{const b=Array.from(e.querySelectorAll('button')).find(x=>x.textContent.trim()==='إنشاء');b&&b.click()},scope);
 await sleep(3500);
 const toasts=await pg.evaluate(()=>Array.from(document.querySelectorAll('div')).map(d=>d.textContent.trim()).filter(t=>t&&t.length<90&&/تم |فشل|تعذر|مطلوبة|غير صالح|موجود|يجب/.test(t)).slice(0,5));
 console.log('toasts',JSON.stringify(toasts).slice(0,400));
 const rows=await pg.evaluate(()=>Array.from(document.querySelectorAll('tbody tr')).slice(0,3).map(r=>r.innerText.replace(/\n+/g,' | ')));
 console.log('rows',JSON.stringify(rows).slice(0,600));
 await pg.screenshot({path:'/tmp/shots/ui_claim_after.png'});
 console.log('POSTS');posts.forEach(p=>console.log('  '+p.slice(0,300)));
 await br.close();process.exit(0)
})().catch(e=>{console.log('ERR',e.message);process.exit(1)});
