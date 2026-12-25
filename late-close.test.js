// Kech yopilgan buyurtmalar: tushum buyurtma kuniga yoziladi, mijozga xabar ketmaydi, keshbek bir marta yoziladi
const test=require('node:test'),assert=require('node:assert/strict'),http=require('http'),fs=require('fs'),os=require('os'),path=require('path'),{spawn}=require('child_process');
const day=t=>new Date(t+5*36e5).toISOString().slice(0,10),H=36e5;
const noon=n=>Date.parse(day(Date.now()-n*24*H)+'T07:00:00Z'); // n kun oldin, Toshkentda 12:00
const listen=s=>new Promise(r=>s.listen(0,'127.0.0.1',()=>r(s.address().port)));
const order=(id,t,x={})=>({id,t,name:'A',phone:'+998 90 000 00 0'+id%10,addr:'x',note:'',pay:'Naqd',lg:'uz',uid:id,items:[{id:1,n:'Osh',p:50000,q:1}],sub:50000,fee:5000,km:1,total:55000,st:1,tg:true,m:{a:{c:'-1',i:id}},
  log:[{k:'new',t},{k:'acc',t:t+1e5,by:'X',uid:1,r:'a'},{k:'cook',t:t+2e5,by:'X',uid:1,r:'a'},{k:'rdy',t:t+3e5,by:'X',uid:1,r:'a'}],...x});
test('oldingi kun buyurtmalarini kech yopish',async t=>{
  const calls=[];
  const tg=http.createServer((q,s)=>{let d='';q.on('data',c=>d+=c);q.on('end',()=>{const m=q.url.split('/').pop();let b={};try{b=JSON.parse(d||'{}')}catch{}calls.push({m,b});
    const go=()=>{s.setHeader('content-type','application/json');s.end(JSON.stringify({ok:true,result:m==='getUpdates'?[]:m==='getMe'?{username:'b'}:{message_id:1}}))};m==='getUpdates'?setTimeout(go,300):go()})});
  const tp=await listen(tg),dir=fs.mkdtempSync(path.join(os.tmpdir(),'late-'));
  const y=noon(1),y2=noon(2),now=Date.now();
  const users={};for(const id of[1,2,3,4,5,6,7,99])users[id]={id,fn:'U'+id,ln:'',un:'',t0:y2,t1:y2,n:1,s:0,ph:'',ad:''};
  users[1].ref=99; // taklif qilingan mijoz
  const wait=order(6,y,{ps:'wait',st:0,log:[{k:'new',t:y}]}),cook=order(5,y);cook.log=cook.log.slice(0,3);
  fs.writeFileSync(path.join(dir,'data.json'),JSON.stringify({users,settings:{cbOn:1},stats:{},lastId:1000,orders:[order(1,y),order(2,y2),order(3,y,{st:2}),order(4,now),cook,wait,order(7,y,{st:4,done:y+4e5})]}));
  const ps=http.createServer(),port=await listen(ps);await new Promise(r=>ps.close(r));
  const srv=spawn(process.execPath,['server.js'],{cwd:__dirname,env:{PATH:process.env.PATH,PORT:port,DATA_DIR:dir,ADMIN_PASSWORD:'sinov-parol-1',SECRET:'s',BOT_TOKEN:'1:t',CHAT_ID:'-1',COURIER_CHAT_ID:'-2',TG_API:'http://127.0.0.1:'+tp},stdio:'pipe'});
  let err='';srv.stderr.on('data',d=>err+=d);srv.stdout.on('data',d=>err+=d);
  t.after(()=>{srv.kill('SIGKILL');tg.closeAllConnections();tg.close();fs.rmSync(dir,{recursive:true,force:true})});
  const base='http://127.0.0.1:'+port;let cookie='';
  const post=(u,b)=>fetch(base+u,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(b)});
  for(let i=0;;i++){try{await fetch(base+'/healthz');break}catch(e){if(i>60)throw new Error('server yonmadi: '+err);await new Promise(r=>setTimeout(r,100))}}
  assert.equal((await post('/api/admin/close-late',{ids:[1]})).status,401); // parolsiz ishlamaydi
  const l=await post('/api/login',{password:'sinov-parol-1'});cookie=l.headers.get('set-cookie').split(';')[0];
  assert.equal((await post('/api/admin/close-late',{ids:[]})).status,400);
  calls.length=0;
  const r=await(await post('/api/admin/close-late',{ids:[1,2,3,4,5,6,7,12345]})).json();
  assert.deepEqual(r.done,[1,2,3]);assert.deepEqual(r.failed,[]); // bugungi, pishayotgan, toʻlanmagan, bekor qilingan tegilmaydi
  const again=await(await post('/api/admin/close-late',{ids:[1,2,3]})).json();assert.deepEqual(again.done,[]); // ikkinchi marta yozilmaydi
  await new Promise(r=>setTimeout(r,500));
  assert.deepEqual(calls.filter(c=>c.m==='sendMessage'),[]); // hech kimga yangi xabar ketmadi
  assert.equal(calls.filter(c=>c.m==='editMessageText').length,3); // admin guruhidagi eski xabar yangilandi
  const d=await(await fetch(base+'/api/admin/data',{headers:{cookie}})).json(),st=id=>d.orders.find(o=>o.id===id).st;
  assert.deepEqual([1,2,3,4,5,7].map(st),[3,3,3,1,1,4]);assert.notEqual(st(6),3); // 6: toʻlanmagan, muddati oʻtib oʻzi bekor boʻlishi mumkin
  assert.equal(d.today.n,0);assert.equal(d.today.s,0); // bugungi tushumga qoʻshilmadi
  const s=await(await fetch(base+`/api/admin/stats?from=${day(y2)}&to=${day(now)}`,{headers:{cookie}})).json(),by=Object.fromEntries(s.days.map(x=>[x.d,x]));
  assert.equal(by[day(y)].n,2);assert.equal(by[day(y)].c,1);assert.equal(by[day(y2)].n,1);assert.equal(by[day(now)].n,0);
  const u=(await(await fetch(base+'/api/admin/users',{headers:{cookie}})).json()).users,U=id=>u.find(x=>x.id===id);
  assert.equal(U(1).cb,1000);assert.equal(U(1).s,55000);assert.equal(U(99).cb,2500);assert.equal(U(4).cb||0,0);
  // Oddiy yoʻl (bugungi buyurtma) oʻzgarmagan: mijoz ikkala xabarni oladi
  calls.length=0;
  for(const action of['way','dl']){const v=(await(await fetch(base+'/api/admin/data',{headers:{cookie}})).json()).orders.find(o=>o.id===4).log.length;assert.equal((await post('/api/admin/status',{id:4,action,version:v})).status,200)}
  await new Promise(r=>setTimeout(r,300));
  assert.equal(calls.filter(c=>c.m==='sendMessage'&&c.b.chat_id===4).length,2);
});
