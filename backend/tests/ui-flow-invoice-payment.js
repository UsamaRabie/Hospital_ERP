/* Browser flow: reception records a payment against an invoice from the invoice list. See docs/QA-COVERAGE.md. */
const puppeteer=require('puppeteer-core');
const F='http://localhost:3000';const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const br=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
 const pg=await br.newPage();await pg.setViewport({width:1440,height:900});
 pg.on('response',async r=>{if(r.url().includes(':5000')&&/invoices|payments/.test(r.url())&&r.request().method()!=='OPTIONS'){let b='';try{b=(await r.text()).slice(0,140)}catch{};console.log('  net',r.request().method(),r.status(),r.url().replace('http://localhost:5000',''),b)}});
 await pg.goto(F+'/login',{waitUntil:'networkidle2'});
 await pg.type('input[type=email]','reception@test.com');await pg.type('input[type=password]','Demo@12345');
 await Promise.all([pg.click('button[type=submit]'),pg.waitForNavigation({timeout:20000,waitUntil:'networkidle2'}).catch(()=>{})]);
 await sleep(1500);
 await pg.goto(F+'/reception/invoices',{waitUntil:'networkidle2'});await sleep(2500);
 // click the eye button in the first row
 const clicked=await pg.evaluate(()=>{const tr=document.querySelector('tbody tr');if(!tr)return 'no row';const b=tr.querySelector('button');if(!b)return 'no button';b.click();return 'ok'});
 console.log('row action',clicked);await sleep(2000);
 const modal=await pg.evaluate(()=>({buttons:Array.from(document.querySelectorAll('button')).map(b=>b.textContent.trim()).filter(Boolean).slice(0,20),
  inputs:Array.from(document.querySelectorAll('input')).map(i=>i.type+':'+(i.placeholder||'')).slice(0,10),
  text:(document.querySelector('main')||document.body).innerText.slice(-500).replace(/\n+/g,' | ')}));
 console.log('detail',JSON.stringify(modal).slice(0,400));
 await pg.screenshot({path:'/tmp/shots/ui_pay_1.png'});
 for(const b of await pg.$$('button')){const t=await pg.evaluate(e=>e.textContent.trim(),b);if(t==='تسجيل دفعة'){await b.click();break}}
 await sleep(1500);
 const payForm=await pg.evaluate(()=>({inputs:Array.from(document.querySelectorAll('input')).map(i=>({t:i.type,l:(i.previousElementSibling&&i.previousElementSibling.textContent||i.placeholder||'').trim().slice(0,20)})),selects:Array.from(document.querySelectorAll('select')).map(s=>Array.from(s.options).map(o=>o.textContent.trim())),buttons:Array.from(document.querySelectorAll('button')).map(b=>b.textContent.trim()).filter(Boolean).slice(0,14)}));
 console.log('payForm',JSON.stringify(payForm).slice(0,600));
 await pg.screenshot({path:'/tmp/shots/ui_pay_2.png'});
 const amt=await pg.evaluate(()=>{const i=Array.from(document.querySelectorAll('input')).find(x=>x.type==='number');if(!i)return 'none';const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set;set.call(i,'250');i.dispatchEvent(new Event('input',{bubbles:true}));return i.value});
 console.log('amount filled',amt);
 const ms=await pg.$$('select');if(ms[1])await ms[1].select('cash');
 let ok=false;for(const b of await pg.$$('button')){const t=await pg.evaluate(e=>e.textContent.trim(),b);if(t==='تأكيد الدفع'){await b.click();ok=true;break}}
 await sleep(3000);
 const res=await pg.evaluate(()=>({toast:Array.from(document.querySelectorAll('div')).map(d=>d.textContent).filter(t=>t.length<120&&/تم|فشل|تعذر|خطأ|مطلوب/.test(t)).slice(0,3),text:(document.querySelector('main')||document.body).innerText.slice(0,300).replace(/\n+/g,' | ')}));
 console.log('confirm clicked',ok,'result',JSON.stringify(res).slice(0,500));
 await pg.screenshot({path:'/tmp/shots/ui_pay_after.png'});
 await br.close();process.exit(0)})().catch(e=>{console.log('ERR',e.message);process.exit(1)});
