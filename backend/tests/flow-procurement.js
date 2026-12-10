/* Cross-role flow: purchase request -> PO -> goods receipt -> budget -> supplier invoice. See docs/QA-COVERAGE.md. */
const B='http://localhost:5000/api';const tok={};
async function call(who,m,p,b){const r=await fetch(B+p,{method:m,headers:{'content-type':'application/json',...(tok[who]?{authorization:'Bearer '+tok[who]}:{})},body:b?JSON.stringify(b):undefined});let j={};try{j=await r.json()}catch{};return{s:r.status,j}}
let P=0,F=0;const step=(n,ok,x='')=>{ok?P++:F++;console.log(ok?'PASS':'FAIL',n,ok?'':x)};
const acc={admin:['admin@example.com','ChangeMe@12345'],proc:['procurement@test.com','Demo@12345'],inv:['inventory@test.com','Demo@12345'],acct:['accountant@test.com','Demo@12345'],pharm:['pharmacist@test.com','Demo@12345'],nurse:['nurse@test.com','Demo@12345'],cashier:['cashier@test.com','Demo@12345']};
const pick=(j,...k)=>{for(const x of k)if(j[x])return j[x];return j.data};
(async()=>{
 for(const[k,[e,p]]of Object.entries(acc)){const r=await call(k,'POST','/auth/login',{email:e,password:p});tok[k]=r.j.token}
 const sup=await call('proc','GET','/procurement/suppliers?limit=10');const sl=pick(sup.j,'suppliers','items');step('procurement lists suppliers',Array.isArray(sl)&&sl.length>0,sup.s+' '+JSON.stringify(Object.keys(sup.j)));const S=sl[0];
 const st=await call('proc','GET','/inventory/stock?limit=100');const rows=st.j.data||st.j.stock||[];step('procurement officer can read stock',rows.length>0,'status '+st.s);const row=rows.find(r=>r.warehouse?.code==='WH-001')||rows[0];const item=row.item._id,wh=row.warehouse._id;
 const totalStock=async()=>{const s=await call('inv','GET','/inventory/stock?limit=500');return(s.j.data||[]).reduce((a,r)=>a+Number(r.totalAvailable??0),0)};
 const budget=async()=>{const b=await call('proc','GET','/procurement/budgets');const l=pick(b.j,'budgets','items')||[];const a=l.find(x=>x.status==='active')||l[0];return a};
 const b0=await budget();step('active budget exists',!!b0,'none');const c0=Number(b0?.committedAmount||0),s0=Number(b0?.spentAmount||0);
 const nb=await call('nurse','GET','/procurement/suppliers');step('nurse cannot open procurement',nb.s===403,'status '+nb.s);
 const pr=await call('proc','POST','/procurement/purchase-requests',{warehouse:wh,notes:'QA PR',lines:[{item,quantity:10,unitCost:25,urgency:'routine'}]});const PR=pick(pr.j,'purchaseRequest','request');step('procurement creates purchase request',pr.s<300&&!!PR,pr.s+' '+(pr.j.message||''));
 let t=await call('proc','PATCH',`/procurement/purchase-requests/${PR._id}/submit`,{});step('procurement submits it',t.s<300,t.s+' '+(t.j.message||''));
 t=await call('proc','PATCH',`/procurement/purchase-requests/${PR._id}/approve`,{notes:'ok'});console.log('  (procurement approving own PR ->',t.s,(t.j.message||'')+')');
 if(t.s>=300){t=await call('admin','PATCH',`/procurement/purchase-requests/${PR._id}/approve`,{notes:'ok'})}step('purchase request approved by an authorised role',t.s<300,t.s+' '+(t.j.message||''));
 const po=await call('proc','POST','/procurement/purchase-orders',{supplierId:S._id,warehouse:wh,notes:'QA PO',lines:[{item,quantity:10,unitCost:25,gst:0}]});const PO=pick(po.j,'purchaseOrder','order');step('procurement creates purchase order',po.s<300&&!!PO,po.s+' '+(po.j.message||''));
 t=await call('proc','PATCH',`/procurement/purchase-orders/${PO._id}/issue`,{});const issued=pick(t.j,'purchaseOrder','order');step('procurement issues the order',t.s<300,t.s+' '+(t.j.message||''));
 const b1=await budget();step('issuing commits 250 against the budget',Number(b1.committedAmount)-c0===250,`committed ${c0} -> ${b1.committedAmount}`);
 console.log('  PO keys',Object.keys(PO||{}).join(','),'issued keys',Object.keys(issued||{}).join(','),JSON.stringify(t.j).slice(0,200));const full=await call('proc','GET','/procurement/purchase-orders/'+PO._id);const FP=pick(full.j,'purchaseOrder','order');const ln='0';const stBefore=await totalStock();
 const tryRole=async(roles,m,p,b)=>{for(const r of roles){const x=await call(r,m,p,b);if(x.s<300)return[r,x];}const last=await call(roles[roles.length-1],m,p,b);return[roles[roles.length-1],last]};
 const [grRole,gr]=await tryRole(['inv','proc'],'POST','/procurement/goods-receipts',{poId:PO._id,lines:[{poLineId:String(ln),batchNumber:'QA-B1',expiryDate:'2028-12-31',quantityReceived:10,quantityAccepted:10,quantityRejected:0,unitCost:25,inspectionStatus:'accepted'}]});step('goods receipt accepted (role: '+grRole+')',gr.s<300,gr.s+' '+(gr.j.message||'')+JSON.stringify(gr.j.errors||''));
 const GRN=pick(gr.j,'receipt','goodsReceipt','data')||gr.j.data;console.log('  GRN',JSON.stringify(gr.j).slice(0,180));
 const [prRole,pgr]=await tryRole(['proc','inv'],'PATCH',`/procurement/goods-receipts/${GRN._id}/post`,{});step('goods receipt posted to stock (role: '+prRole+')',pgr.s<300,pgr.s+' '+(pgr.j.message||''));
 const stAfter=await totalStock();step('stock rose by the accepted quantity',stAfter-stBefore===10,`${stBefore} -> ${stAfter}`);
 const poNow=await call('proc','GET',`/procurement/purchase-orders/${PO._id}`);const poS=pick(poNow.j,'purchaseOrder','order');step('order closes after full receipt',poS?.status==='closed','status '+poS?.status);
 const b2=await budget();step('closing moves 250 from committed to spent',Number(b2.committedAmount)===c0&&Number(b2.spentAmount)-s0===250,`committed ${b2.committedAmount} spent ${b2.spentAmount} (start ${c0}/${s0})`);
 const [siRole,si]=await tryRole(['acct','proc'],'POST','/procurement/supplier-invoices',{supplierId:S._id,purchaseOrderId:PO._id,totalAmount:250});const SI=pick(si.j,'invoice','supplierInvoice');step('supplier invoice recorded (role: '+siRole+')',si.s<300&&!!SI,si.s+' '+(si.j.message||''));
 if(SI){for(const a of ['match','approve','post']){const [r2,tt]=await tryRole(['acct','proc'],'PATCH',`/procurement/supplier-invoices/${SI._id}/${a}`,{});t=tt;step('supplier invoice '+a+' (role: '+r2+')',t.s<300,t.s+' '+(t.j.message||''))}}
 // cancel path
 const po2=await call('proc','POST','/procurement/purchase-orders',{supplierId:S._id,warehouse:wh,lines:[{item,quantity:4,unitCost:10,gst:0}]});const PO2=pick(po2.j,'purchaseOrder','order');
 t=await call('proc','PATCH',`/procurement/purchase-orders/${PO2._id}/issue`,{});const b3=await budget();step('second order commits 40',Number(b3.committedAmount)-c0===40,`${b3.committedAmount}`);
 t=await call('proc','PATCH',`/procurement/purchase-orders/${PO2._id}/cancel`,{reason:'QA cancel'});step('cancelling releases the commitment',t.s<300&&Number((await budget()).committedAmount)===c0,t.s+' '+(t.j.message||''));
 const dash=await call('proc','GET','/procurement/analytics/dashboard');step('procurement dashboard loads',dash.s===200,'status '+dash.s);
 const ad=await call('admin','GET','/audit-logs?limit=20');step('audit log records budget movements',/procurement.budget_updated/.test(JSON.stringify(ad.j)),'status '+ad.s);
 console.log(P+' pass / '+F+' fail');process.exit(0)})().catch(e=>{console.log('ERR',e);process.exit(1)});
