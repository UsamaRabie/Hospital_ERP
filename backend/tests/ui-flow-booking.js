/* Browser flow: patient books an appointment from the portal booking screen. See docs/QA-COVERAGE.md. */
const puppeteer=require('puppeteer-core');
const F='http://localhost:3000';const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const br=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
 const pg=await br.newPage();pg.on('response',async r=>{if(/availability|appointments/.test(r.url())&&!r.url().includes(':3000')){let b='';try{b=(await r.text()).slice(0,160)}catch{};console.log('  net',r.request().method(),r.status(),r.url().replace('http://localhost:5000',''),b)}});await pg.setViewport({width:1440,height:900});
 await pg.goto(F+'/login',{waitUntil:'networkidle2'});
 await pg.type('input[type=email]','patient@test.com');await pg.type('input[type=password]','Demo@12345');
 await Promise.all([pg.click('button[type=submit]'),pg.waitForNavigation({timeout:20000,waitUntil:'networkidle2'}).catch(()=>{})]);
 await sleep(1500);
 const links=await pg.$$eval('a[href^="/"]',a=>a.map(x=>x.getAttribute('href')));
 console.log('links',JSON.stringify([...new Set(links)].filter(l=>/book|appoint/i.test(l))));
 const target=[...new Set(links)].find(l=>/book/i.test(l))||'/appointments/book';
 await pg.goto(F+target,{waitUntil:'networkidle2'});await sleep(2000);
 const info=await pg.evaluate(()=>({buttons:Array.from(document.querySelectorAll('button')).map(b=>b.textContent.trim()).filter(Boolean).slice(0,20),
  selects:Array.from(document.querySelectorAll('select')).map(s=>Array.from(s.options).map(o=>o.textContent.trim()).slice(0,3)),
  inputs:Array.from(document.querySelectorAll('input')).map(i=>i.type+':'+(i.placeholder||'')).slice(0,12),
  text:document.body.innerText.slice(0,260).replace(/\n+/g,' | ')}));
 console.log('page',target,JSON.stringify(info).slice(0,700));
 await pg.screenshot({path:'/tmp/shots/ui_book_1.png'});
 const sels=await pg.$$('select');
 if(sels[0]){const vals=await pg.evaluate(s=>Array.from(s.options).map(o=>o.value),sels[0]);await sels[0].select(vals[1]||vals[0]);console.log('selected doctor',vals[1])}
 await sleep(1500);
 const dates=await pg.$$('input[type=date]');
 const d='2026-12-12';console.log('date',d);
 if(dates[0])await dates[0].evaluate((el,v)=>{const s=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set;s.call(el,v);el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))},d);
 await sleep(2500);
 await pg.screenshot({path:'/tmp/shots/ui_book_2.png'});
 const slots=await pg.evaluate(()=>{const labels=Array.from(document.querySelectorAll('label,input[type=radio],input[type=time],select')).map(e=>e.tagName+':'+(e.textContent||'').trim().slice(0,20));
   const main=document.querySelector('main')||document.body;return {labels:labels.slice(0,12),text:main.innerText.slice(0,700).replace(/\n+/g,' | ')}});
 console.log('slots',JSON.stringify(slots));
 let picked=false;for(const b of await pg.$$('button')){const t=await pg.evaluate(e=>e.textContent.trim(),b);if(t==='09:00'){await b.click();picked=true;break}}console.log('picked slot',picked);
 await sleep(800);
 const ta=await pg.$('textarea');if(ta)await ta.evaluate(el=>{const s=Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype,'value').set;s.call(el,'QA booking from the portal');el.dispatchEvent(new Event('input',{bubbles:true}))});
 let clicked=null;
 for(const b of await pg.$$('button')){const t=await pg.evaluate(e=>e.textContent.trim(),b);if(/تأكيد|احجز|حجز/.test(t)&&t.length<18){await b.click();clicked=t;break}}
 await sleep(3000);
 const res=await pg.evaluate(()=>({toast:Array.from(document.querySelectorAll('div')).map(d=>d.textContent).filter(t=>t.length<140&&/تم|فشل|تعذر|مطلوب|غير/.test(t)).slice(0,4)}));
 console.log('clicked',clicked,'result',JSON.stringify(res).slice(0,400));
 await pg.screenshot({path:'/tmp/shots/ui_book_after.png'});
 await br.close();process.exit(0)})().catch(e=>{console.log('ERR',e.message);process.exit(1)});
