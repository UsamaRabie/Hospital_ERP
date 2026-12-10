/* Page check across roles and viewports: console errors, API failures, overflow, bad text. TARGETS env: JSON list of {role,path}. See docs/QA-COVERAGE.md. */
const puppeteer=require('puppeteer-core');
const F='http://localhost:3000';
const targets=JSON.parse(process.env.TARGETS||'[]');
const roles={hospital_admin:['admin@example.com','ChangeMe@12345'],nurse:['nurse@test.com','Demo@12345'],patient:['patient@test.com','Demo@12345'],cashier:['cashier@test.com','Demo@12345'],insurance_officer:['insurance@test.com','Demo@12345'],doctor:['doctor@test.com','Demo@12345']};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const br=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
 const out=[];
 for(const role of [...new Set(targets.map(t=>t.role))]){
  const ctx=await br.createBrowserContext();const pg=await ctx.newPage();
  const errs=[];
  pg.on('pageerror',e=>errs.push('pageerror: '+String(e).slice(0,120)));
  pg.on('console',m=>{if(m.type()==='error')errs.push('console: '+m.text().slice(0,120))});
  pg.on('response',r=>{const s=r.status();if(s>=400&&r.url().includes(':5000'))errs.push('api'+s+' '+r.request().method()+' '+r.url().replace(/.*:5000/,''))});
  await pg.setViewport({width:1440,height:900});
  await pg.goto(F+'/login',{waitUntil:'networkidle2'});
  await pg.type('input[type=email]',roles[role][0]);await pg.type('input[type=password]',roles[role][1]);
  await Promise.all([pg.click('button[type=submit]'),pg.waitForNavigation({timeout:20000,waitUntil:'networkidle2'}).catch(()=>{})]);
  await sleep(1200);
  for(const t of targets.filter(x=>x.role===role)){
   for(const vp of [{name:'desktop',width:1440,height:900},{name:'mobile',width:390,height:844}]){
    errs.length=0;
    await pg.setViewport({width:vp.width,height:vp.height});
    let rec={role,path:t.path,vp:vp.name,errs:[],overflow:0,badtext:false,blank:false};
    try{
     await pg.goto(F+t.path,{waitUntil:'networkidle2',timeout:25000});await sleep(1200);
     const m=await pg.evaluate(()=>({sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth,txt:document.body.innerText}));
     rec.overflow=Math.max(0,m.sw-m.cw);
     rec.badtext=/undefined|NaN|Invalid Date|\[object/.test(m.txt);
     rec.blank=m.txt.trim().length<80;
     rec.errs=errs.slice(0,6);
     await pg.screenshot({path:`/tmp/shots/${vp.name}_${t.path.replace(/\//g,'_')}.png`,fullPage:false});
    }catch(e){rec.errs=['nav: '+e.message.slice(0,80)]}
    out.push(rec);
   }
  }
  await ctx.close();
 }
 console.log(JSON.stringify(out,null,0));
 process.exit(0)})().catch(e=>{console.log('ERR',e.message);process.exit(1)});
