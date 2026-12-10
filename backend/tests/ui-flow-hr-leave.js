/* Browser flow: employee submits a leave request from the self-service page. See docs/QA-COVERAGE.md. */
const puppeteer=require('puppeteer-core');
const F='http://localhost:3000';const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const br=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
 const pg=await br.newPage();await pg.setViewport({width:1440,height:900});
 await pg.goto(F+'/login',{waitUntil:'networkidle2'});
 await pg.type('input[type=email]','nurse@test.com');await pg.type('input[type=password]','Demo@12345');
 await Promise.all([pg.click('button[type=submit]'),pg.waitForNavigation({timeout:20000,waitUntil:'networkidle2'}).catch(()=>{})]);
 await sleep(1500);
 await pg.goto(F+'/my-hr',{waitUntil:'networkidle2'});await sleep(1800);
 for(const b of await pg.$$('button')){const t=await pg.evaluate(e=>e.textContent.trim(),b);if(t==='طلب إجازة'){await b.click();break}}
 await sleep(1500);
 const form=await pg.evaluate(()=>({selects:Array.from(document.querySelectorAll('select')).map(s=>({opts:Array.from(s.options).map(o=>o.textContent.trim()).slice(0,4)})),inputs:Array.from(document.querySelectorAll('input')).map(i=>({type:i.type,name:i.name,label:(i.previousElementSibling&&i.previousElementSibling.textContent||'').trim().slice(0,24)})),textareas:document.querySelectorAll('textarea').length,text:document.body.innerText.slice(-400).replace(/\n+/g,' | ')}));
 console.log('modal',JSON.stringify(form).slice(0,800));
 // fill: first select = leave type, date inputs, textarea = reason
 const sels=await pg.$$('select');if(sels[0]){const vals=await pg.evaluate(s=>Array.from(s.options).map(o=>o.value),sels[0]);await sels[0].select(vals[1]||vals[0])}
 const d1=new Date(Date.now()+10*864e5).toISOString().slice(0,10),d2=new Date(Date.now()+11*864e5).toISOString().slice(0,10);
 const dates=await pg.$$('input[type=date]');
 if(dates[0])await dates[0].evaluate((el,v)=>{const s=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set;s.call(el,v);el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))},d1);
 if(dates[1])await dates[1].evaluate((el,v)=>{const s=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set;s.call(el,v);el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))},d2);
 const ta=await pg.$('textarea');
 if(ta)await ta.evaluate(el=>{const s=Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype,'value').set;s.call(el,'QA: طلب إجازة من الواجهة');el.dispatchEvent(new Event('input',{bubbles:true}))});
 await pg.screenshot({path:'/tmp/shots/ui_hr_form.png'});
 let submitted=false;
 for(const b of await pg.$$('button')){const t=await pg.evaluate(e=>e.textContent.trim(),b);if(/إرسال|تقديم|حفظ|طلب الإجازة/.test(t)&&t.length<20){await b.click();submitted=true;console.log('clicked',t);break}}
 await sleep(2500);
 const res=await pg.evaluate(()=>({toast:Array.from(document.querySelectorAll('div')).map(d=>d.textContent).filter(t=>t.length<120&&/تم|فشل|تعذر|خطأ|مطلوب/.test(t)).slice(0,3),text:document.body.innerText.slice(-300).replace(/\n+/g,' | ')}));
 console.log('submitted',submitted,'result',JSON.stringify(res).slice(0,500));
 await pg.screenshot({path:'/tmp/shots/ui_hr_after.png'});
 await br.close();process.exit(0)})().catch(e=>{console.log('ERR',e.message);process.exit(1)});
