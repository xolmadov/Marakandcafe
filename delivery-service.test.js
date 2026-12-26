// Yetkazish xizmati: paneldagi sozlama → buyurtma → iiko ga ketgan maʼlumot → admin guruhidagi xabar (butun server, soxta iiko va Telegram)
const test=require('node:test'),assert=require('node:assert/strict'),http=require('http'),fs=require('fs'),os=require('os'),path=require('path'),{spawn}=require('child_process');
const listen=s=>new Promise(r=>s.listen(0,'127.0.0.1',()=>r(s.address().port)));
const SVC='11111111-2222-3333-4444-555555555555';
const order=(id,x={})=>({id,t:Date.now(),name:'A',phone:'+998 90 000 00 00',addr:'x',note:'',pay:'Naqd',lg:'uz',items:[{id:'osh',n:'Osh',p:50000,q:1}],sub:50000,fee:7500,km:2,total:57500,st:0,tg:null,m:{},log:[{k:'new',t:Date.now()}],...x});
const wait=async(f,ms=8000)=>{for(const e=Date.now()+ms;Date.now()<e;){const v=await f();if(v)return v;await new Promise(r=>setTimeout(r,60))}throw new Error('kutilgan holat kelmadi')};
async function boot(t,{orders,settings={},reject=()=>false,env={}}){
  const tgc=[],sent=[],upd=[];
  const read=(q,f)=>{let d='';q.on('data',c=>d+=c);q.on('end',()=>{let b={};try{b=JSON.parse(d||'{}')}catch{}f(q.url.split('?')[0],b)})};
  const json=(s,o,c=200)=>{s.statusCode=c;s.setHeader('content-type','application/json');s.end(JSON.stringify(o))};
  const tg=http.createServer((q,s)=>read(q,(u,b)=>{const m=u.split('/').pop();if(m!=='getUpdates')tgc.push({m,b});
    m==='getUpdates'?setTimeout(()=>json(s,{ok:true,result:upd.splice(0)}),150):json(s,{ok:true,result:m==='getMe'?{username:'b'}:m==='getChatMember'?{status:'administrator'}:{message_id:1}})}));
  const ik=http.createServer((q,s)=>read(q,(u,b)=>{
    if(u.endsWith('/access_token'))return json(s,{token:'t'});
    if(u==='/api/1/deliveries/create'){sent.push(b.order);return reject(b.order)?json(s,{errorDescription:'rad'},400):json(s,{correlationId:'c',orderInfo:{id:'o',creationStatus:'Success'}})}
    json(s,{})}));
  const tp=await listen(tg),ip=await listen(ik),dir=fs.mkdtempSync(path.join(os.tmpdir(),'svc-'));
  fs.writeFileSync(path.join(dir,'data.json'),JSON.stringify({users:{},settings,stats:{},lastId:1000,orders}));
  const ps=http.createServer(),port=await listen(ps);await new Promise(r=>ps.close(r));
  const srv=spawn(process.execPath,['server.js'],{cwd:__dirname,env:{PATH:process.env.PATH,PORT:port,DATA_DIR:dir,ADMIN_PASSWORD:'sinov-parol-1',SECRET:'s',BOT_TOKEN:'1:t',CHAT_ID:'-1',COURIER_CHAT_ID:'-2',TG_API:'http://127.0.0.1:'+tp,
    IIKO_BASE_URL:'http://127.0.0.1:'+ip,IIKO_APP_ID:'a',IIKO_CLIENT_SECRET:'s',IIKO_API_KEY:'k',IIKO_ORDERS:'1',IIKO_ORG_ID:'org1',IIKO_TERMINAL_GROUP_ID:'tg1',IIKO_ORDER_MODE:'delivery',...env},stdio:'pipe'});
  let err='';srv.stderr.on('data',d=>err+=d);srv.stdout.on('data',d=>err+=d);
  t.after(()=>{srv.kill('SIGKILL');for(const x of[tg,ik]){x.closeAllConnections();x.close()}fs.rmSync(dir,{recursive:true,force:true})});
  const base='http://127.0.0.1:'+port;
  await wait(async()=>{try{return(await fetch(base+'/healthz')).ok}catch{}}).catch(()=>{throw new Error('server yonmadi: '+err)});
  const l=await fetch(base+'/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password:'sinov-parol-1'})}),cookie=l.headers.get('set-cookie').split(';')[0];
  const post=(u,b)=>fetch(base+u,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(b)});
  const data=async()=>(await fetch(base+'/api/admin/data',{headers:{cookie}})).json();
  return{tgc,sent,upd,base,post,data,log:()=>err};
}
const by=(s,id)=>s.sent.filter(o=>o.comment.startsWith(`Dostavka bot #${id} `));
const sum=o=>o.items.reduce((a,i)=>a+i.amount*i.price,0);

test('sozlama: notoʻgʻri ID saqlanmaydi, toʻgʻrisi saqlanadi va mijozlarga koʻrinmaydi',async t=>{
  const s=await boot(t,{orders:[]});
  const d=(await s.data()).settings;assert.equal(d.svcOn,0);assert.equal(d.svcP,5000);
  assert.equal((await s.post('/api/admin/settings',{settings:{...d,svcOn:true,svcId:'00339'}})).status,400);
  const r=await(await s.post('/api/admin/settings',{settings:{...d,svcOn:true,svcId:' '+SVC.toUpperCase()+' ',svcP:'5000'}})).json();
  assert.deepEqual([r.settings.svcOn,r.settings.svcId,r.settings.svcP,r.settings.delFirst],[1,SVC,5000,5000]);
  assert.doesNotMatch(await(await fetch(s.base+'/api/cfg')).text(),/svc|11111111-2222/);
});
test('toʻlangan va naqd buyurtma: kassadagi jami mijoz summasiga teng, olib ketishga qoʻshilmaydi',async t=>{
  const done={st:'err',t:1,err:'x'},m={a:{c:'-1',i:1}};
  const s=await boot(t,{settings:{svcOn:1,svcId:SVC,svcP:5000},orders:[order(1,{pay:'Click',ps:'paid'}),order(2,{pay:'Payme',ps:'paid',pk:1,fee:0,total:50000}),order(3,{tg:true,m,ik:done})]});
  await wait(()=>by(s,1).length&&by(s,2).length);
  s.upd.push({update_id:1,callback_query:{id:'q',from:{id:5,first_name:'X'},data:'o|3|ik',message:{message_id:1,chat:{id:-1,type:'supergroup'}}}});
  await wait(()=>by(s,3).length);
  const[a]=by(s,1),[b]=by(s,2),[c]=by(s,3);
  for(const o of[a,c]){assert.deepEqual(o.items[1],{type:'Product',productId:SVC,amount:1.5,price:5000});assert.equal(sum(o),57500);assert.match(o.comment,/QO'SHILGAN, qayta qo'shilmasin/)}
  assert.match(c.comment,/To'lov: Naqd/);assert.equal(b.items.length,1);assert.equal(sum(b),50000);
  await wait(async()=>(await s.data()).orders.filter(o=>o.ik&&o.ik.st==='ok').length===3);
  assert.ok(!s.tgc.some(x=>/Dostavka xizmati kassaga oʻtmadi/.test(x.b.text||'')));
});
test('iiko xizmatni rad etsa: buyurtma baribir tushadi, admin guruhi ogohlantiriladi',async t=>{
  const s=await boot(t,{settings:{svcOn:1,svcId:SVC,svcP:5000},orders:[order(1,{pay:'Click',ps:'paid'})],reject:o=>o.items.length>1});
  await wait(()=>s.tgc.some(x=>/Dostavka xizmati kassaga oʻtmadi:<\/b> kassir 7\s500 soʻmni qoʻlda qoʻshsin/.test(x.b.text||'')));
  assert.equal(by(s,1).length,2);assert.match(by(s,1)[1].comment,/dostavka xizmati 7500 so'mni qo'lda qo'shing/);
});
test('yetkazish narxi: masofa kafe nuqtasidan, km 200 m gacha oshsa keyingi km qoʻshilmaydi',async t=>{
  let metr=0,from='';
  const osrm=http.createServer((q,s)=>{from=q.url.split('/driving/')[1].split(';')[0];s.setHeader('content-type','application/json');s.end(JSON.stringify({code:'Ok',routes:[{distance:metr}]}))});
  const op=await listen(osrm);t.after(()=>{osrm.closeAllConnections();osrm.close()});
  const s=await boot(t,{orders:[],env:{OSRM_URL:'http://127.0.0.1:'+op}});
  const quote=async m=>{metr=m;return(await(await s.post('/api/admin/quote',{lat:40.8955,lng:72.2530})).json()).fee};
  for(const[m,fee]of[[300,5000],[1000,5000],[1130,5000],[1200,5000],[1300,7500],[2000,7500],[2200,7500],[2300,10000],[3200,10000],[4200,12500],[5200,15000],[5300,17500]])assert.equal(await quote(m),fee,m+' m');
  assert.equal(from,'72.252775,40.895001');
  const d=(await s.data()).settings;assert.equal(d.delTol,200);
  assert.equal((await(await s.post('/api/admin/settings',{settings:{...d,delTol:'0'}})).json()).settings.delTol,0);
  assert.deepEqual([await quote(1000),await quote(1130),await quote(2000),await quote(2100)],[5000,7500,7500,10000]); // 0 — avvalgi qoida
});
test('koʻcha nomi: paneldagi roʻyxat xaritadan kelgan manzilga qoʻllanadi, koordinata aniq yuboriladi',async t=>{
  const asked=[];
  const ya=http.createServer((q,s)=>{const u=new URL(q.url,'http://x');asked.push(u.searchParams.get('geocode'));s.setHeader('content-type','application/json');
    s.end(JSON.stringify({response:{GeoObjectCollection:{featureMember:[{GeoObject:{Point:{pos:'72.2518 40.8793'},metaDataProperty:{GeocoderMetaData:{precision:'exact',text:'Oʻzbekiston, Andijon viloyati, Izboskan tumani, Poytug‘, Shinam mahalla fuqarolar yigʻini, Chorvador koʻchasi, 42',Address:{Components:[{kind:'street'},{kind:'house'}]}}}}}]}}}))});
  const yp=await listen(ya);t.after(()=>{ya.closeAllConnections();ya.close()});
  const s=await boot(t,{orders:[],env:{YANDEX_GEO_URL:'http://127.0.0.1:'+yp+'/',YANDEX_GEO_KEY:'k'}});
  const rev=async()=>(await(await s.post('/api/rev',{lat:40.88,lng:72.2518})).json()).addr,pre='Andijon viloyati, Izboskan tumani, Poytug‘, Shinam mahalla fuqarolar yigʻini, ';
  assert.equal(await rev(),pre+'Chorvador koʻchasi, 42');assert.equal(asked[0],'72.251800,40.880000');
  const d=(await s.data()).settings;assert.equal(d.strFix,'');
  assert.equal((await s.post('/api/admin/settings',{settings:{...d,strFix:'Chorvador Tadbirkor'}})).status,400);
  assert.equal((await s.post('/api/admin/settings',{settings:{...d,strFix:'Shinam: Chorvador = Tadbirkor'}})).status,200);
  assert.equal(await rev(),pre+'Tadbirkor koʻchasi, 42'); // xotiradagi eski javobga ham qoʻllanadi
  assert.equal((await(await s.post('/api/suggest',{q:'chorvador'})).json()).list[0].t,pre+'Tadbirkor koʻchasi, 42');
});
