const puppeteer=require('puppeteer-core');const fs=require('fs');
const roles={hospital_admin:'admin@example.com',doctor:'doctor@test.com',patient:'patient@test.com',receptionist:'reception@test.com',accountant:'accountant@test.com',nurse:'nurse@test.com',pharmacist:'pharmacist@test.com',lab_technician:'labtech@test.com',radiology_technician:'radiology@test.com',insurance_officer:'insurance@test.com',inventory_manager:'inventory@test.com',procurement_officer:'procurement@test.com',cashier:'cashier@test.com'};
const pw=r=>r==='hospital_admin'?'ChangeMe@12345':'Demo@12345';
const only=process.env.ONLY?process.env.ONLY.split(','):Object.keys(roles);
const budget=Number(process.env.BUDGET||90);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const PROG='/tmp/sweep-progress.json';
const prog=fs.existsSync(PROG)?JSON.parse(fs.readFileSync(PROG,'utf8')):{};
const t0=Date.now();
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage'],headless:'new'});
 fs.mkdirSync('/tmp/shots',{recursive:true});
 for(const r of only){
  if((Date.now()-t0)/1000>budget){console.log('BUDGET-STOP before',r);break}
  const ctx=await b.createBrowserContext();const p=await ctx.newPage();await p.setViewport({width:1366,height:850});
  let cur='';const issues=[];
  p.on('console',m=>{if(m.type()==='error'&&!/GSI_LOGGER|favicon/.test(m.text()))issues.push({page:cur,t:'console',m:m.text().slice(0,150)})});
  p.on('pageerror',e=>issues.push({page:cur,t:'pageerror',m:String(e).slice(0,150)}));
  p.on('response',x=>{const s=x.status();if(s>=400&&x.url().includes(':5000'))issues.push({page:cur,t:'api'+s,m:x.request().method()+' '+x.url().replace(/.*:5000/,'')})});
  try{
   cur='login';await p.goto('http://localhost:3000/login',{waitUntil:'networkidle2',timeout:30000});
   await p.type('input[type=email]',roles[r]);await p.type('input[type=password]',pw(r));
   await Promise.all([p.click('button[type=submit]'),p.waitForNavigation({timeout:20000,waitUntil:'networkidle2'}).catch(()=>{})]);
   await sleep(1000);
   const land=new URL(p.url()).pathname;
   let links=await p.$$eval('a[href^="/"]',a=>[...new Set(a.map(x=>x.getAttribute('href').split('?')[0]))]);
   links=links.filter(l=>l!=='/'&&!l.includes('[')&&!/logout|forgot-password|^\/login|^\/register/.test(l));
   const pages=[land,...links.filter(l=>l!==land)];
   const store='/tmp/sweep-'+r+'.json';
   const prev=fs.existsSync(store)?JSON.parse(fs.readFileSync(store,'utf8')):{r,land,res:[]};
   const done=new Set(prev.res.map(x=>x.vp+' '+x.l));
   let i=0;
   for(const l of pages){
    if((Date.now()-t0)/1000>budget){console.log('BUDGET-STOP at',r,i,'/',pages.length);break}
    for(const vp of [{n:'d',w:1366,h:850},{n:'m',w:390,h:844}]){
     if(done.has(vp.n+' '+l))continue;
     cur=l+':'+vp.n;issues.length=0;
     await p.setViewport({width:vp.w,height:vp.h});
     let rec={l,vp:vp.n,flags:[],errs:[]};
     try{await p.goto('http://localhost:3000'+l,{waitUntil:'domcontentloaded',timeout:25000});await sleep(800);
      const m=await p.evaluate(()=>({sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth,txt:document.body.innerText}));
      const fin=new URL(p.url()).pathname;
      if(fin!==l)rec.flags.push('redir:'+fin);
      if(m.txt.trim().length<80)rec.flags.push('blank');
      if(/undefined|NaN|Invalid Date|ليس رقمًا|\[object|Application error|Internal Server Error/.test(m.txt))rec.flags.push('badtext');
      const ov=m.sw-m.cw;if(ov>4)rec.flags.push('overflow:'+ov);
      rec.errs=issues.slice(0,4);
      if(rec.flags.length||rec.errs.length)await p.screenshot({path:`/tmp/shots/${r}_${vp.n}${l.replace(/\//g,'_')}.png`});
     }catch(e){rec.flags=['nav:'+e.message.slice(0,60)]}
     prev.res.push(rec);i++;
     if(rec.flags.length||rec.errs.length)console.log('  ',r,vp.n,l,JSON.stringify(rec.flags),JSON.stringify(rec.errs));
     fs.writeFileSync(store,JSON.stringify(prev,null,1));
    }
   }
   prog[r]=true;fs.writeFileSync(PROG,JSON.stringify(prog));
   console.log('== done',r,pages.length);
  }catch(e){console.log('ERR',r,e.message)}
  await ctx.close();
 }
 const all=Object.keys(roles).filter(r=>prog[r]);
 console.log('roles-complete',all.length,'/',Object.keys(roles).length,JSON.stringify(all));
 await b.close();process.exit(0)
})().catch(e=>{console.log('ERR',e.message);process.exit(1)});
