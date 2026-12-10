const puppeteer=require('puppeteer-core');const fs=require('fs');
const roles={hospital_admin:'admin@example.com',doctor:'doctor@test.com',patient:'patient@test.com',receptionist:'reception@test.com',accountant:'accountant@test.com',nurse:'nurse@test.com',pharmacist:'pharmacist@test.com',lab_technician:'labtech@test.com',radiology_technician:'radiology@test.com',insurance_officer:'insurance@test.com',inventory_manager:'inventory@test.com',procurement_officer:'procurement@test.com',cashier:'cashier@test.com'};
const pw=r=>r==='hospital_admin'?'ChangeMe@12345':'Demo@12345';
const only=process.env.ONLY?process.env.ONLY.split(','):Object.keys(roles);
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox'],headless:'new'});
 const out=[];fs.mkdirSync('/tmp/shots',{recursive:true});
 for(const r of only){
  const ctx=await b.createBrowserContext();const p=await ctx.newPage();await p.setViewport({width:1366,height:850});
  let cur='';const issues=[];
  p.on('console',m=>{if(m.type()==='error')issues.push({page:cur,t:'console',m:m.text().slice(0,160)})});
  p.on('pageerror',e=>issues.push({page:cur,t:'pageerror',m:String(e).slice(0,160)}));
  p.on('response',x=>{const s=x.status();if(s>=400&&x.url().includes(':5000'))issues.push({page:cur,t:'api'+s,m:x.request().method()+' '+x.url().replace(/.*:5000/,'')})});
  try{
   cur='login';await p.goto('http://localhost:3000/login',{waitUntil:'networkidle2',timeout:30000});
   await p.type('input[type=email]',roles[r]);await p.type('input[type=password]',pw(r));
   await Promise.all([p.click('button[type=submit]'),p.waitForNavigation({timeout:20000,waitUntil:'networkidle2'}).catch(()=>{})]);
   await new Promise(s=>setTimeout(s,1500));
   const land=new URL(p.url()).pathname;
   let links=await p.$$eval('a[href^="/"]',a=>[...new Set(a.map(x=>x.getAttribute('href').split('?')[0]))]);
   links=links.filter(l=>l!=='/'&&!l.includes('[')&&!/logout/.test(l));
   let pages=[land,...links.filter(l=>l!==land)];if(process.env.SLICE){const[a,z]=process.env.SLICE.split('-').map(Number);pages=pages.slice(a,z)}
   const res=[];
   for(const l of pages){cur=l;
    try{await p.goto('http://localhost:3000'+l,{waitUntil:'networkidle2',timeout:25000});await new Promise(s=>setTimeout(s,500));
     const fin=new URL(p.url()).pathname;const txt=await p.evaluate(()=>document.body.innerText);
     const flags=[];if(fin!==l)flags.push('redir:'+fin);if(txt.trim().length<80)flags.push('blank');if(/undefined|NaN|\[object|Application error/.test(txt))flags.push('badtext');
     await p.screenshot({path:`/tmp/shots/${r}__${l.replace(/\//g,'_')}.png`});
     res.push({l,flags});}catch(e){res.push({l,flags:['nav:'+e.message.slice(0,60)]})}}
   out.push({r,land,n:pages.length,res,issues});
  }catch(e){out.push({r,error:e.message})}
  fs.writeFileSync('/tmp/crawl-'+r+(process.env.SLICE||'')+'.json',JSON.stringify(out[out.length-1],null,1));await ctx.close();
 }
 fs.writeFileSync('/tmp/crawl-'+(process.env.TAG||'all')+'.json',JSON.stringify(out,null,1));
 process.exit(0);
})();
