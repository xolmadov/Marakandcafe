const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto'),zlib=require('zlib');
// .env fayli (ixtiyoriy): KEY=VALUE qatorlari
try{for(const l of fs.readFileSync(path.join(__dirname,'.env'),'utf8').split(/\r?\n/)){const m=l.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);if(m&&!(m[1] in process.env))process.env[m[1]]=m[2].replace(/^["']|["']$/g,'')}}catch{}
const E=process.env,PORT=+E.PORT||3000,PASS=E.ADMIN_PASSWORD||'',AP='/'+(E.ADMIN_PATH||'panel').replace(/^\/+/,''),SEC=E.SECRET||crypto.randomBytes(32).toString('hex'),TG=E.TG_API||'https://api.telegram.org';
const DIR=E.DATA_DIR||__dirname,DB=path.join(DIR,'data.json'),UP=path.join(DIR,'uploads'),PUB=path.join(__dirname,'public');
// Supabase (ixtiyoriy): SUPABASE_URL + SUPABASE_KEY berilsa, ma'lumot va rasmlar Supabase'da saqlanadi
const SB=E.SUPABASE_URL&&E.SUPABASE_KEY?{u:E.SUPABASE_URL.replace(/\/+$/,''),k:E.SUPABASE_KEY,b:E.SUPABASE_BUCKET||'uploads'}:null;
if(!SB)fs.mkdirSync(UP,{recursive:true});
const KEEP=E.ORDER_KEEP_DAYS!==undefined&&E.ORDER_KEEP_DAYS!==''?Math.max(0,+E.ORDER_KEEP_DAYS||0):3;
// Mini App havolasi (https): PUBLIC_URL yoki Render bergan RENDER_EXTERNAL_URL. Chatlar: admin va (ixtiyoriy) kuryerlar
const PURL=(E.PUBLIC_URL||E.RENDER_EXTERNAL_URL||'').trim().replace(/\/+$/,''),WA=/^https:\/\//.test(PURL)?PURL:'';
const CH_A=String(E.CHAT_ID||''),CH_C=E.COURIER_CHAT_ID&&String(E.COURIER_CHAT_ID)!==CH_A?String(E.COURIER_CHAT_ID):'';
const TZ=5*36e5,dkey=t=>new Date(t+TZ).toISOString().slice(0,10); // Toshkent kuni (UTC+5)
const CSP=(n,fa)=>["default-src 'self'","script-src 'self' 'nonce-"+n+"' https://cdnjs.cloudflare.com https://api-maps.yandex.ru https://yastatic.net https://telegram.org blob:","style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com https://yastatic.net","font-src 'self' https://fonts.gstatic.com https://yastatic.net data:","img-src 'self' data: blob: https://commons.wikimedia.org https://upload.wikimedia.org https://tile.openstreetmap.org https://*.tile.openstreetmap.org https://api.maptiler.com https://*.googleapis.com https://*.gstatic.com https://*.google.com https://*.googleusercontent.com https://*.maps.yandex.net https://*.yandex.net https://*.yandex.ru https://yastatic.net"+(SB?' https://*.supabase.co':'')+(IK.on&&IK.imgOrigins().length?' '+IK.imgOrigins().join(' '):''),"connect-src 'self' https://nominatim.openstreetmap.org https://api-maps.yandex.ru https://*.maps.yandex.net https://*.yandex.net https://*.yandex.ru https://yandex.ru","worker-src blob:","frame-src 'none'","object-src 'none'","base-uri 'self'","form-action 'self'","frame-ancestors "+(fa?"'self' https://web.telegram.org https://*.telegram.org https://telegram.org":"'none'")].join('; ');
const cl=(s,n)=>String(s??'').trim().slice(0,n),h=s=>String(s).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
const PLOV='https://commons.wikimedia.org/wiki/Special:FilePath/Samarkan_Pilaf.jpg?width=700';
const seedMenu=[
['Osh (palov)','Taomlar',38000,'Andijon uslubida, goʻsht va sabzi bilan'],['Lagʻmon','Taomlar',32000,'Qoʻlda choʻzilgan xamir, sabzavot'],
['Manti (5 dona)','Taomlar',30000,'Bugʻda pishgan, qaymoq bilan'],['Shurva','Taomlar',28000,'Goʻshtli, kartoshkali'],
['Shashlik (1 six)','Gril',22000,'Mol goʻshti, piyoz bilan'],['Somsa','Gril',12000,'Tandirda pishgan'],
['Achichuk','Salatlar',15000,'Pomidor, piyoz, ziravorlar'],['Tandir non','Salatlar',5000,'Issiq non'],
['Choy (choynak)','Ichimliklar',10000,'Qora yoki yashil'],['Coca-Cola 0.5 l','Ichimliklar',9000,'Sovuq'],['Chak-chak','Shirinliklar',18000,'Asal bilan']
].map((x,i)=>({id:i+1,n:x[0],c:x[1],p:x[2],e:'',d:x[3],a:1,img:i===0?PLOV:''}));
const seedSlides=[
{id:1,a:1,k:'Marakand cafe · Poytugʻ',h:'Milliy taomlarning *haqiqiy taʼmi*',p:'Issiq palov, lagʻmon, manti va shashlik. Kafemizda yoki uyingizda tanovul qiling.',b:'Menyuni koʻrish',l:'#menu',i1:'/photos/p3.jpg',i2:'/photos/p1.jpg',ic:'star',bt:'4.2 · Yandex Xaritalar',bs:'Mehmonlar bahosi'},
{id:2,a:1,k:'Yetkazib berish',h:'Issiq taom *eshigingizgacha*',p:'Saytdan buyurtma bering. Biz qabul qilamiz va siz bilan bogʻlanamiz.',b:'Buyurtma berish',l:'#menu',i1:'/photos/p2.jpg',i2:'/photos/p3.jpg',ic:'bike',bt:'Poytugʻ boʻylab',bs:'Yetkazib berish'},
{id:3,a:1,k:'Qulay toʻlov',h:'Toʻlov *naqd pul* bilan',p:'Oldindan hech narsa toʻlamaysiz. Taomni qabul qilganingizda kuryerga naqd toʻlaysiz.',b:'Menyuga oʻtish',l:'#menu',i1:'/photos/p1.jpg',i2:'/photos/p2.jpg',ic:'cash',bt:'Naqd pul',bs:'Kuryerga toʻlaysiz'},
{id:4,a:1,k:'Kofe olib ketish',h:'Kafemizga *xush kelibsiz*',p:'Qulay muhit, serviz dasturxon va mehmondoʻst xizmat. Kofeni oʻzingiz bilan olib ketishingiz ham mumkin.',b:'Manzilimiz',l:'#contact',i1:'/photos/p1.jpg',i2:'/photos/p3.jpg',ic:'clock',bt:'07:00 – 23:00',bs:'Ish vaqti'}];
const seedGal=[{id:1,img:'/photos/p1.jpg',t:''},{id:2,img:'/photos/p3.jpg',t:''},{id:3,img:'/photos/p2.jpg',t:''}];
// ---- kafe maʼlumotlari (admin paneldan oʻzgartiriladi) va menyu kategoriyalari ----
const hours=require('./hours');
const SET_DEF={...hours.defaults,phone:'1414',address:'Poytugʻ, Alisher Navoiy MFY, Alisher Navoiy 2-berk koʻchasi, 3',hours:'07:00 – 23:00',rating:'4.2 · Yandex Xaritalar',telegram:'',instagram:'https://www.instagram.com/marakand_poytug',lat:40.895001,lng:72.252775,delFirst:5000,delKm:2500,delTol:200,delOn:1,pkOn:0,minOn:0,minSum:0,firstOn:0,firstPct:20,payOn:0,svcOn:0,svcId:'',svcP:5000,strFix:'',cbOn:0,cbPct1:2,cbPct2:3,cbRef:5,cbLim:3,cbRefLim:1,cbTest:'',yandexKey:'',yandexGeoKey:''};
const DC=require('./discount'),CB=require('./cashback'),ST=require('./streets');
const urlOk=s=>/^https?:\/\/[^\s<>"']{3,200}$/i.test(String(s||'').trim())?String(s).trim():'';
const numIn=(v,min,max,d)=>{const x=v===''||v==null?NaN:+v;return Number.isFinite(x)&&x>=min&&x<=max?x:d};
const uuidIn=x=>{x=String(x||'').trim().toLowerCase();return/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(x)?x:''};
const cleanSettings=s=>{s=s||{};return{
  scheduled:s.scheduled&&s.scheduled!=='0'?1:0,paused:s.paused&&s.paused!=='0'?1:0,
  opens:hours.valid(s)?s.opens:hours.defaults.opens,closes:hours.valid(s)?s.closes:hours.defaults.closes,
  phone:cl(s.phone,30)||SET_DEF.phone,address:cl(s.address,200)||SET_DEF.address,hours:cl(s.hours,40)||SET_DEF.hours,rating:cl(s.rating,60),telegram:urlOk(s.telegram),instagram:urlOk(s.instagram),yandexKey:cl(s.yandexKey,80).replace(/[^\w-]/g,''),yandexGeoKey:cl(s.yandexGeoKey,80).replace(/[^\w-]/g,''),lat:numIn(s.lat,-90,90,SET_DEF.lat),lng:numIn(s.lng,-180,180,SET_DEF.lng),delFirst:Math.round(numIn(s.delFirst,0,1e6,SET_DEF.delFirst)),delKm:Math.round(numIn(s.delKm,0,1e6,SET_DEF.delKm)),delTol:Math.round(numIn(s.delTol,0,900,SET_DEF.delTol)),strFix:cl(s.strFix,4000),delOn:s.delOn===undefined?SET_DEF.delOn:(s.delOn&&s.delOn!=='0'?1:0),pkOn:s.pkOn&&s.pkOn!=='0'?1:0,minOn:s.minOn&&s.minOn!=='0'?1:0,minSum:Math.round(numIn(s.minSum,0,1e9,0)),firstOn:s.firstOn&&s.firstOn!=='0'?1:0,payOn:s.payOn&&s.payOn!=='0'?1:0,svcOn:s.svcOn&&s.svcOn!=='0'&&uuidIn(s.svcId)?1:0,svcId:uuidIn(s.svcId),svcP:Math.round(numIn(s.svcP,1,1e6,SET_DEF.svcP)),firstPct:Math.round(numIn(s.firstPct,1,50,SET_DEF.firstPct)),cbOn:s.cbOn&&s.cbOn!=='0'?1:0,cbPct1:numIn(s.cbPct1,0,20,SET_DEF.cbPct1),cbPct2:numIn(s.cbPct2,0,20,SET_DEF.cbPct2),cbRef:numIn(s.cbRef,0,20,SET_DEF.cbRef),cbLim:Math.round(numIn(s.cbLim,1,100,SET_DEF.cbLim)),cbRefLim:Math.round(numIn(s.cbRefLim,1,100,SET_DEF.cbRefLim)),cbTest:cl(s.cbTest,200).replace(/[^\w@,; ]/g,'')}};
const cleanCats=a=>[...new Set((Array.isArray(a)?a:[]).map(x=>cl(x,30)).filter(Boolean))].slice(0,30);
let db={menu:seedMenu,cats:cleanCats(seedMenu.map(m=>m.c)),settings:{},orders:[],slides:seedSlides,gallery:seedGal,about:{img:'/photos/p1.jpg'},users:{},inboxes:{},stats:{},paykeys:{},lastId:1000,ord:{ids:[],cats:[]}};
const cfgFull=()=>({...SET_DEF,...db.settings});
const stFix=a=>{const t=cfgFull().strFix;return t?ST.apply(a,ST.parse(t).rules):a}; // eski koʻcha nomi → yangi nomi
// Onlayn toʻlov sozlamadan yoqiladi. Oʻchiq paytda uni faqat panelga kirgan admin koʻradi (sinab koʻrish uchun)
// Payme sinov kaliti turganda Payme mijozlarga umuman koʻrinmaydi
// Click kalitlari paneldan kiritilgan boʻlsa, mijozlarga faqat alohida ruxsat berilgach koʻrinadi
const payMethods=req=>req&&authed(req)?PAY.methods:cfgFull().payOn?PAY.methods.filter(k=>k==='payme'?!PAY.test:!clickHidden()):[];
// Payme va Click kalitlari paneldan kiritiladi va faqat serverda turadi: panelga ham qaytarilmaydi
const {createOrderNotify}=require('./order-notify');
const {createPayNotify,groupId,cleanGroup}=require('./pay-notify');
const keyIn=x=>typeof x==='string'&&/^[\x21-\x7e]{8,100}$/.test(x.trim())?x.trim():'';
const cleanPay=x=>{x=x&&typeof x==='object'?x:{};return{id:/^[a-f0-9]{24}$/i.test(x.id||'')?x.id:'',field:/^[\w-]{1,40}$/.test(x.field||'')?x.field:'order_id',tk:keyIn(x.tk),k:keyIn(x.k),live:x.live?1:0,click:cleanClick(x.click),grp:cleanGroup(x.grp)}};
const clickId=x=>/^\d{1,12}$/.test(String(x??'').trim())?String(x).trim():'';
const cleanClick=x=>{x=x&&typeof x==='object'?x:{};return{s:clickId(x.s),m:clickId(x.m),k:keyIn(x.k),live:x.live?1:0}};
const clickConf=()=>{const c=cleanClick((db.paykeys||{}).click);return c.s&&c.m&&c.k?{service:c.s,merchant:c.m,key:c.k,test:!c.live}:null};
const clickHidden=()=>{const c=clickConf();return !!c&&c.test};
// Click kabinetiga yoziladigan manzil: doimiy IP ga ulangan domen
const CLICK_URL=(E.CLICK_URL||'https://marakandcafe.uz').trim().replace(/\/+$/,'')+'/api/pay/click';
const payConf=()=>{const p=db.paykeys;return p&&p.id?{merchant:p.id,key:p.live?p.k:p.tk,field:p.field,test:!p.live}:null};
const payAdm=()=>{const p=cleanPay(db.paykeys);return{...PAY.on,url:WA||SITE||'',test:PAY.test,recent:PAY.recent,panel:{id:p.id,field:p.field,tk:!!p.tk,k:!!p.k,live:p.live},clickUrl:CLICK_URL,clickRecent:PAY.recentClick,clickPanel:{s:p.click.s,m:p.click.m,k:!!p.click.k,live:p.click.live},grp:{c:p.grp.c,on:p.grp.on}}};
const cfgPub=req=>{const c=cfgFull();return{pay:payMethods(req),payMin:PAY_MIN,ordering:hours.availability(c),phone:c.phone,address:c.address,hours:c.scheduled?c.opens+' – '+c.closes:c.hours,rating:c.rating,telegram:c.telegram,instagram:c.instagram,yandexKey:c.yandexKey||cl(E.YANDEX_MAPS_KEY,80).replace(/[^\w-]/g,''),lat:c.lat,lng:c.lng,delFirst:c.delFirst,delKm:c.delKm,delOn:c.delOn?1:0,pkOn:c.pkOn?1:0,minOn:c.minOn?1:0,minSum:c.minSum||0}};
// ---- yetkazish: masofa, narx va manzilni aniqlash (Yandex geokoder; kalit boʻlmasa OpenStreetMap) ----
const UA='MarakandCafe/1.0',OSRM=(E.OSRM_URL||'https://router.project-osrm.org').replace(/\/+$/,''),YGEO=E.YANDEX_GEO_URL||'https://geocode-maps.yandex.ru/1.x/',NOM=(E.NOMINATIM_URL||'https://nominatim.openstreetmap.org').replace(/\/+$/,''),MAXKM=+E.DELIVERY_MAX_KM||60;
const rad=x=>x*Math.PI/180,hav=(a,b,c,d)=>{const x=Math.sin(rad(c-a)/2)**2+Math.cos(rad(a))*Math.cos(rad(c))*Math.sin(rad(d-b)/2)**2;return 12742*Math.asin(Math.sqrt(x))};
const fmtN=n=>Number(n).toLocaleString('ru-RU');
// 1 km gacha delFirst, undan keyin har bir boshlangan km uchun delKm. Km delTol metrgacha oshsa, keyingi km hisoblanmaydi
const feeOf=(km,c)=>c.delOn?c.delFirst+Math.max(0,Math.ceil((Math.round(km*1000)-1000-c.delTol)/1000))*c.delKm:0;
const minErr=(sub,c)=>c.minOn&&c.minSum>0&&sub<c.minSum?`Minimal buyurtma summasi ${fmtN(c.minSum)} soʻm. Yana ${fmtN(c.minSum-sub)} soʻm qoʻshing`:'';
const ptOf=b=>{const la=b.lat==null||b.lat===''?NaN:+b.lat,lo=b.lng==null||b.lng===''?NaN:+b.lng;return Number.isFinite(la)&&Number.isFinite(lo)&&Math.abs(la)<=90&&Math.abs(lo)<=180?{lat:la,lng:lo}:null};
const yKey=c=>c.yandexGeoKey||c.yandexKey||cl(E.YANDEX_GEO_KEY,80).replace(/[^\w-]/g,'')||cl(E.YANDEX_MAPS_KEY,80).replace(/[^\w-]/g,'');
let SITE=(E.SITE_URL||'').replace(/\/+$/,'');const BUILD='2026-11-05-g';
const yh=url=>SITE&&/yandex/.test(String(url))?{referer:SITE+'/',origin:SITE}:{};
async function getJson(url,ms=6000){const r=await fetch(url,{signal:AbortSignal.timeout(ms),headers:{'user-agent':UA,'accept-language':'uz,ru',...yh(url)}});if(!r.ok)throw new Error('HTTP '+r.status);return r.json()}
const GC=new Map(),RC=new Map(),memo=(m,k,v)=>{m.set(k,v);if(m.size>500)m.delete(m.keys().next().value);return v};
const YST={e:'',t:0};let MAPERR=null,MAPINFO='',MAPGPS=''; // YST: oxirgi Yandex geokoder xatosi; MAPERR: brauzerdagi oxirgi xarita xatosi
// Yandex geokoder: avval oʻzbekcha (uz_UZ), boʻlmasa ruscha (ru_RU) javob
let UZ_BAD=false; // Yandex uz_UZ tilini qabul qilmasa (HTTP 400) — keyingi soʻrovlarda ru_RU dan boshlanadi
async function ygeoReq(key,extra){
  let last=null;
  for(const lang of UZ_BAD?['ru_RU']:['uz_UZ','ru_RU']){
    try{
      const u=new URL(YGEO);u.search=new URLSearchParams({apikey:key,format:'json',lang,...extra});
      const fm=((((await getJson(u,4500)).response||{}).GeoObjectCollection||{}).featureMember)||[];
      last=null;YST.e='';
      if(fm.length)return fm;
    }catch(e){last=e;if(lang==='uz_UZ'&&e.message==='HTTP 400')UZ_BAD=true}
  }
  if(last){YST.e=last.message;YST.t=Date.now();throw last}
  return[];
}
const gObj=o=>{const m=(o.metaDataProperty||{}).GeocoderMetaData||{},p=String((o.Point||{}).pos||'').split(' ').map(Number);if(p.length!==2||!p.every(Number.isFinite))return null;return{lat:p[1],lng:p[0],text:cl(m.text,200),apx:!['exact','number','near'].includes(m.precision)}};
async function geoYandex(q,key,c){
  const f=(await ygeoReq(key,{geocode:q,results:'1',ll:c.lng+','+c.lat,spn:'0.3,0.3',rspn:'1'}))[0];return f?gObj(f.GeoObject):null;
}
async function geoOsm(q,c){
  const d=.15,u=new URL(NOM+'/search');u.search=new URLSearchParams({format:'jsonv2',limit:'1',countrycodes:'uz',q,viewbox:[c.lng-d,c.lat+d,c.lng+d,c.lat-d].join(','),bounded:'1','accept-language':'uz,ru'});
  const r=(await getJson(u))[0];if(!r)return null;
  return{lat:+r.lat,lng:+r.lon,text:cl(r.display_name,200),apx:!/^(house|building)$/.test(r.addresstype||r.type||'')};
}
async function geocode(addr,c){
  const k=addr.toLowerCase().replace(/\s+/g,' ');if(GC.has(k))return GC.get(k);
  const key=yKey(c);let g=null;
  if(key){try{g=await geoYandex(addr,key,c)}catch(e){console.error('Yandex geokoder xatosi:',e.message)}}
  if(!g){try{g=await geoOsm(addr,c)}catch(e){console.error('OSM geokoder xatosi:',e.message)}}
  return g?memo(GC,k,g):null;
}
// Davlat nomi koʻrsatilmaydi: manzil viloyatdan boshlanadi
const noC=t=>String(t||'').replace(/^\s*(?:O[ʻʼ‘’'`]?zbekiston|Ўзбекистон|Узбекистан|Uzbekistan)\s*,\s*/i,'').trim();
let LREV='';
async function yRev(key,la,lo,kind){
  const ex={geocode:(+lo).toFixed(6)+','+(+la).toFixed(6),results:'1'};if(kind)ex.kind=kind;
  const o=((await ygeoReq(key,ex))[0]||{}).GeoObject;if(!o)return null;
  const m=(o.metaDataProperty||{}).GeocoderMetaData||{},comp=(m.Address||{}).Components||[];
  return{text:cl(m.text||[o.description,o.name].filter(Boolean).join(', '),200),street:comp.some(x=>x.kind==='street'),house:comp.some(x=>x.kind==='house')};
}
// Koordinata boʻyicha toʻliq manzil: viloyat, tuman, aholi punkti, koʻcha, uy raqami
let RLOG=[];
async function revgeo(la,lo,c,nc){
  const k=la.toFixed(5)+','+lo.toFixed(5);if(!nc&&RC.has(k))return RC.get(k);
  RLOG=[];
  const keys=[...new Set([c.yandexGeoKey,c.yandexKey,cl(E.YANDEX_GEO_KEY,80).replace(/[^\w-]/g,''),cl(E.YANDEX_MAPS_KEY,80).replace(/[^\w-]/g,'')].filter(Boolean))];
  let best=null,src='';
  if(!keys.length)RLOG.push('Yandex kaliti kiritilmagan');
  for(const key of keys){
    const tag='kalit …'+key.slice(-4);
    try{
      for(const kind of['house','street','']){
        const r=await yRev(key,la,lo,kind),sc=x=>x?(x.house?2:x.street?1:0):-1;
        RLOG.push(tag+' ['+(kind||'umumiy')+']: '+(r?(r.house?'uy topildi':r.street?'koʻcha topildi':'faqat aholi punkti'):'natija yoʻq'));
        if(sc(r)>sc(best))best=r;if(best&&(best.house||best.street))break;
      }
      if(best)break;
    }catch(e){RLOG.push(tag+': xato '+e.message);console.error('Yandex teskari geokoder xatosi:',e.message)}
  }
  let a=best?noC(best.text):'';src=best?'yandex:'+(best.house?'uy':best.street?'koʻcha':'aholi punkti'):'';
  // Yandex koʻcha/uyni topa olmasa — OpenStreetMap maʼlumoti bilan toʻldiramiz
  if(!a||!(best&&(best.street||best.house))){
    try{
      const d=await getJson(NOM+'/reverse?format=jsonv2&addressdetails=1&accept-language=uz,ru&zoom=18&lat='+la+'&lon='+lo,4500),x=d.address||{};
      const base=a||[x.state,x.county||x.city_district||x.district,x.village||x.town||x.city||x.hamlet].filter(Boolean).join(', ');
      const add=[x.road,x.house_number].filter(p=>p&&!base.toLowerCase().includes(String(p).toLowerCase()));
      a=[base,...add].filter(Boolean).join(', ');RLOG.push('OSM: '+(add.length?'koʻcha/uy qoʻshildi':'koʻcha ham topilmadi'));if(add.length)src+=(src?'+':'')+'osm';else if(!src)src='osm';
    }catch(e){RLOG.push('OSM: xato '+e.message)}
  }
  a=cl(a,200);LREV=src;return a?memo(RC,k,a):'';
}
// Manzil qidirish (takliflar)
async function suggest(q,c){
  q=cl(q,120);if(q.length<2)return[];
  const key=yKey(c);let out=[];
  if(key){try{out=(await ygeoReq(key,{geocode:q,results:'6',ll:c.lng+','+c.lat,spn:'0.5,0.5',rspn:'0'})).map(f=>gObj(f.GeoObject)).filter(Boolean)}catch(e){console.error('Yandex qidiruv xatosi:',e.message)}}
  if(!out.length){try{const d=.4,u=new URL(NOM+'/search');u.search=new URLSearchParams({format:'jsonv2',limit:'6',countrycodes:'uz',q,viewbox:[c.lng-d,c.lat+d,c.lng+d,c.lat-d].join(','),bounded:'0','accept-language':'uz,ru'});out=(await getJson(u)).map(r=>({lat:+r.lat,lng:+r.lon,text:cl(r.display_name,200)}))}catch(e){}}
  return out.slice(0,6).map(r=>({t:stFix(noC(r.text)),lat:+r.lat.toFixed(6),lng:+r.lng.toFixed(6)}));
}
// Yoʻl masofasi (OSRM). Xizmat javob bermasa: toʻgʻri chiziq × 1.3 (taxminiy, est=1)
async function roadKm(la,lo,c){
  const air=hav(c.lat,c.lng,la,lo);
  try{
    const j=await getJson(`${OSRM}/route/v1/driving/${c.lng},${c.lat};${lo},${la}?overview=false&alternatives=false&steps=false`,5000),m=j&&j.code==='Ok'&&j.routes&&j.routes[0]&&j.routes[0].distance;
    if(m>0)return{km:Math.max(m/1000,air),est:0,air};
  }catch(e){console.error('OSRM xatosi:',e.message)}
  return{km:air*1.3,est:1,air};
}
// Yetkazish narxi: xaritadan belgilangan nuqta (lat/lng) boʻlsa — shu nuqta, boʻlmasa — yozilgan manzil geokodlanadi
async function quote(b,allowAddr){
  const c=cfgFull();if(!c.delOn)return{on:0,fee:0,km:0};
  let p=ptOf(b),src='pin',found='',apx=0;
  if(!p){
    if(!allowAddr)throw new Error('Yetkazish manzilini xaritadan tanlang');
    const addr=cl(b.addr,200);if(addr.length<3)throw new Error('Manzil yoki koordinata kiriting');
    const g=await geocode(addr,c);if(!g)throw new Error('Manzil topilmadi. Xaritadan joyingizni belgilang');
    p={lat:g.lat,lng:g.lng};src='addr';found=g.text;apx=g.apx?1:0;
  }
  const d=await roadKm(p.lat,p.lng,c);
  if(d.air>MAXKM)throw new Error(src==='pin'?'Bu joy yetkazish hududidan tashqarida':'Manzil yetkazish hududidan tashqarida yoki notoʻgʻri aniqlandi. Xaritadan belgilang');
  const km=Math.round(d.km*10)/10;
  return{on:1,fee:feeOf(km,c),km,lat:+p.lat.toFixed(6),lng:+p.lng.toFixed(6),src,found:stFix(found),apx,est:d.est};
}
// ---- Supabase (REST, kutubxonasiz) ----
const sbh=x=>({apikey:SB.k,...(SB.k.startsWith('sb_')?{}:{authorization:'Bearer '+SB.k}),...x});
async function sbFetch(url,opt,tries=3){let err;for(let i=0;i<tries;i++){try{const r=await fetch(url,opt);if(r.ok||r.status===409)return r;err=new Error('Supabase '+r.status+': '+(await r.text()).slice(0,180))}catch(e){err=e}await new Promise(s=>setTimeout(s,400*(i+1)))}throw err}
const sbPut=(key,value)=>sbFetch(`${SB.u}/rest/v1/kv?on_conflict=key`,{method:'POST',headers:sbh({'content-type':'application/json',prefer:'resolution=merge-duplicates,return=minimal'}),body:JSON.stringify({key,value,updated_at:new Date().toISOString()})});
const sbDel=key=>sbFetch(`${SB.u}/rest/v1/kv?key=eq.${encodeURIComponent(key)}`,{method:'DELETE',headers:sbh()});
async function sbAll(){const out=[];for(let off=0;;off+=1000){const r=await sbFetch(`${SB.u}/rest/v1/kv?select=key,value&order=key&limit=1000&offset=${off}`,{headers:sbh()});const rows=await r.json();out.push(...rows);if(rows.length<1000)break}return out}
async function sbUpload(name,buf){await sbFetch(`${SB.u}/storage/v1/object/${SB.b}/${name}`,{method:'POST',headers:sbh({'content-type':'image/jpeg','x-upsert':'true'}),body:buf});return `${SB.u}/storage/v1/object/public/${SB.b}/${name}`}
// ---- saqlash ----
// Tugagan buyurtmalar KEEP kundan keyin oʻchadi; ularning summasi kunlik statistikaga (db.stats) yigʻib qoʻyiladi
let statsDirty=false;
// Statistika kuni: buyurtma BERILGAN kun. Tugma ertasiga bosilsa ham tushum oʻz kuniga yoziladi.
const sday=o=>dkey(o.t||o.done);
function fold(o){
  if(!o.done||(o.st!==3&&o.st!==4)||o.ps==='wait'||o.tst)return; // toʻlanmay qolgan buyurtma statistikaga kirmaydi
  const k=sday(o),d=db.stats[k]||(db.stats[k]={n:0,s:0,c:0,it:{}});
  if(o.st===3){d.n++;d.s+=DC.net(o);d.f=(d.f||0)+(o.fee||0);for(const i of o.items){const x=d.it[i.n]||(d.it[i.n]=[0,0]);x[0]+=i.q;x[1]+=i.p*i.q}}else d.c++;
  statsDirty=true;
}
const PAY_KEEP=45; // toʻlov tranzaksiyasi bor buyurtmalar: Payme/Click solishtiruvi uchun uzoqroq saqlanadi
async function purge(){
  const n=Date.now(),old=db.orders.filter(o=>o.done&&n-o.done>=(o.pt&&o.pt.length?Math.max(KEEP,PAY_KEEP):KEEP)*864e5);let any=false;
  for(const o of old){try{if(SB)await sbDel('order:'+o.id);db.orders=db.orders.filter(x=>x!==o);fold(o);any=true}catch(e){console.error('Eski buyurtmani oʻchirish xatosi:',e.message)}}
  const lim=dkey(n-800*864e5);for(const k of Object.keys(db.stats))if(k<lim){delete db.stats[k];statsDirty=true}
  if(statsDirty){try{if(SB)await sbPut('stats',db.stats);else saveLocal();statsDirty=false}catch(e){console.error('Statistikani saqlash xatosi:',e.message)}}
  else if(any&&!SB)saveLocal();
}
// Davr boʻyicha statistika (sanalar Toshkent vaqti bilan, YYYY-MM-DD, ikkala chegara ham kiradi)
function statsRange(from,to){
  const days=new Map(),top=new Map(),iso=t=>new Date(t).toISOString().slice(0,10);
  for(let t=Date.parse(from),e=Date.parse(to);t<=e;t+=864e5)days.set(iso(t),{d:iso(t),n:0,s:0,c:0,f:0});
  const put=(k,n,s,c,f=0)=>{const d=days.get(k);if(d){d.n+=n;d.s+=s;d.c+=c;d.f+=f}};
  const dish=(name,q,s)=>{const x=top.get(name)||{n:name,q:0,s:0};x.q+=q;x.s+=s;top.set(name,x)};
  for(const[k,d]of Object.entries(db.stats))if(days.has(k)){put(k,d.n,d.s,d.c,d.f||0);for(const[name,v]of Object.entries(d.it||{}))dish(name,v[0],v[1])}
  for(const o of db.orders){
    if(!o.done||o.ps==='wait'||o.tst)continue;const k=sday(o);if(!days.has(k))continue;
    if(o.st===3){put(k,1,DC.net(o),0,o.fee||0);for(const i of o.items)dish(i.n,i.q,i.p*i.q)}else if(o.st===4)put(k,0,0,1);
  }
  const arr=[...days.values()],n=arr.reduce((a,d)=>a+d.n,0),s=arr.reduce((a,d)=>a+d.s,0),c=arr.reduce((a,d)=>a+d.c,0),f=arr.reduce((a,d)=>a+d.f,0);
  return{days:arr,tot:{n,s,c,f,avg:n?Math.round(s/n):0},top:[...top.values()].sort((a,b)=>b.q-a.q||b.s-a.s).slice(0,8)};
}
const saveLocal=()=>{fs.writeFileSync(DB+'.tmp',JSON.stringify(db));fs.renameSync(DB+'.tmp',DB)};
const saveK=async k=>{if(SB)await sbPut(k,db[k]);else saveLocal()};
// ---- iiko Cloud API (menyu + stop-list). IIKO_APP_ID, IIKO_CLIENT_SECRET, IIKO_API_KEY berilsa yoqiladi ----
const IKF=path.join(DIR,'iiko-cache.json');
const IK=require('./iiko')({env:E,service:()=>{const c=cfgFull();return{on:c.svcOn,id:c.svcId,price:c.svcP}},persist:{
  load:async()=>{if(SB){const r=await sbFetch(`${SB.u}/rest/v1/kv?select=value&key=eq.iiko`,{headers:sbh()}),a=await r.json();return a[0]&&a[0].value||null}try{return JSON.parse(fs.readFileSync(IKF,'utf8'))}catch{return null}},
  save:async v=>{if(SB)await sbPut('iiko',v);else{fs.writeFileSync(IKF+'.tmp',JSON.stringify(v));fs.renameSync(IKF+'.tmp',IKF)}}}});
// iiko menyusi faqat OʻQILADI. Bizda faqat tartib saqlanadi: db.ord = { ids: [taom id lar tartibi], cats: [kategoriya nomlari tartibi] }. iiko ga hech narsa yuborilmaydi.
const rank=a=>{const m=new Map();(a||[]).forEach((x,i)=>m.set(x,i));return m};
const byRank=(r,key)=>(a,b)=>((r.has(key(a.x))?r.get(key(a.x)):1e9)-(r.has(key(b.x))?r.get(key(b.x)):1e9))||a.i-b.i;
const iikoMerged=()=>{const r=rank(db.ord&&db.ord.ids);return IK.menu().map((x,i)=>({x,i})).sort(byRank(r,x=>x.id)).map(({x})=>({...x,iiko:1,a:1}))};
const menuSrc=()=>IK.on?iikoMerged():db.menu;
const catsAll=()=>{if(!IK.on)return db.cats;const r=rank(db.ord&&db.ord.cats);return IK.cats().map((x,i)=>({x,i})).sort(byRank(r,x=>x)).map(({x})=>x)};
const catsSrc=()=>{if(!IK.on)return db.cats;const m=menuSrc();return catsAll().filter(c=>m.some(x=>x.c===c))};
const pubItem=m=>({id:m.id,n:m.n,c:m.c,p:m.p,e:'',d:m.d||'',a:1,img:m.img||'',stop:m.stop?1:0});
const admItem=m=>({id:m.id,n:m.n,c:m.c,p:m.p,img:m.img||'',stop:m.stop?1:0,iiko:1});
const saveOrder=async o=>{if(SB)await sbPut('order:'+o.id,o);else saveLocal()};
const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const IMG=new RegExp('^(/img/[\\w-]+\\.jpg|/photos/[\\w-]+\\.jpg|https://commons\\.wikimedia\\.org/wiki/Special:FilePath/[\\w%.\\-]+(\\?width=\\d+)?'+(SB?'|'+esc(SB.u)+'/storage/v1/object/public/'+esc(SB.b)+'/[\\w-]+\\.jpg':'')+')$');
const okImg=s=>IMG.test(s||'')?s:'',ICS=['star','bike','cash','clock'];
const cleanMenu=(m,i)=>({id:Math.floor(+m.id)||Date.now()+i,n:cl(m.n,60),c:cl(m.c,30)||'Boshqa',p:Math.max(0,Math.floor(+m.p)||0),e:'',d:cl(m.d,120),a:m.a?1:0,img:okImg(m.img)});
const cleanSlide=(s,i)=>({id:Math.floor(+s.id)||Date.now()+i,a:s.a?1:0,k:cl(s.k,60),h:cl(s.h,120),p:cl(s.p,260),b:cl(s.b,30),l:/^(#[\w-]*|\/[\w\-\/]*)$/.test(s.l||'')?s.l:'#menu',i1:okImg(s.i1),i2:okImg(s.i2),ic:ICS.includes(s.ic)?s.ic:'',bt:cl(s.bt,50),bs:cl(s.bs,50)});
const cleanGal=(g,i)=>({id:Math.floor(+g.id)||Date.now()+i,img:okImg(g.img),t:cl(g.t,80)});
const cleanAbout=a=>({img:okImg(a&&a.img)});
function gc(){if(SB)return;try{const u=new Set(),add=x=>{const m=/^\/img\/([\w-]+\.jpg)$/.exec(x||'');if(m)u.add(m[1])};db.menu.forEach(m=>add(m.img));db.slides.forEach(s=>{add(s.i1);add(s.i2)});db.gallery.forEach(g=>add(g.img));add(db.about&&db.about.img);for(const f of fs.readdirSync(UP))if(!u.has(f)&&Date.now()-fs.statSync(path.join(UP,f)).mtimeMs>864e5)fs.unlinkSync(path.join(UP,f))}catch(e){console.error('gc:',e.message)}}
// ---- Telegram: bot, tugmalar, Mini App ----
const tgOn=()=>!!(E.BOT_TOKEN&&CH_A),BOT={un:'',mode:''};
const TGS=crypto.createHash('sha256').update('wh|'+(E.BOT_TOKEN||'')+'|'+SEC).digest('hex').slice(0,48);
async function tgCall(method,body){
  const r=await fetch(`${TG}/bot${E.BOT_TOKEN}/${method}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body||{}),signal:AbortSignal.timeout(method==='getUpdates'?40000:10000)});
  const j=await r.json().catch(()=>({}));if(!j.ok){const e=new Error(j.description||'HTTP '+r.status);e.telegramRejected=j.ok===false;e.retry=(j.parameters||{}).retry_after;throw e}return j.result}
const SN=['Yangi','Tayyorlanmoqda','Yoʻlda','Yetkazildi','Bekor qilindi'],SE=['🆕','🍳','🛵','✅','❌'];
const kst=o=>{const L=o.log||[];return L.some(e=>e.k==='rdy')?3:L.some(e=>e.k==='cook')?2:o.st>=1?1:0}; // oshxona: 1 qabul, 2 tayyorlanmoqda, 3 tayyor
const lab=o=>o.pk&&o.st===3?'Olib ketildi':o.st===1?['','Qabul qilindi','Tayyorlanmoqda','Tayyor'][kst(o)]:SN[o.st];
const emo=o=>o.st===1?['','📝','🍳','🍽'][kst(o)]:SE[o.st];
const tm=t=>new Date(t).toLocaleTimeString('ru-RU',{timeZone:'Asia/Tashkent',hour:'2-digit',minute:'2-digit'});
const nm=u=>cl([u.first_name,u.last_name].filter(Boolean).join(' ')||u.username||'ID '+u.id,60);
const RT={a:' (admin)',c:' (kuryer)',p:' (panel)'},LG={acc:'✅ Qabul qildi',cook:'🍳 Tayyorlashni boshladi',rdy:'🍽 Tayyor qildi',cl:'🙋 Kuryer',way:'🛵 Yoʻlga chiqdi',dl:'📦 Yetkazdi',cx:'❌ Bekor qildi',paid:'💳 Toʻlandi',back:'↩️ Pul qaytarildi'};
// Buyurtma xabari: ma'lumot + kim nima qilgani (tugmalar tepasida)
function msgText(o){
  const who=o.uid?`<a href="tg://user?id=${o.uid}">${h(o.name)}</a>`:h(o.name);
  let t=`${emo(o)} <b>Buyurtma #${o.id}</b> · <i>${lab(o)}</i>\n👤 ${who}\n📞 ${h(o.phone)}\n${o.pk?'🏃 <b>OLIB KETISH</b> (1-xonadan oladi'+(o.ps?'':', toʻlov ham 1-xonada')+')':'📍 '+h(o.addr)}\n━━━━━━━━\n`+o.items.map(i=>`• ${h(i.n)} × ${i.q} — ${(i.p*i.q).toLocaleString('ru-RU')}`).join('\n')+(o.disc?`\n🎁 Birinchi buyurtma chegirmasi ${o.dp}% — −${o.disc.toLocaleString('ru-RU')}`:'')+(o.cbu?`\n💰 Keshbek ishlatildi — −${o.cbu.toLocaleString('ru-RU')}`:'')+(o.fee?`\n🚚 Yetkazish${o.km?` (${o.km} km)`:''} — ${o.fee.toLocaleString('ru-RU')}${o.es||o.ax?' ⚠️ taxminiy':''}`:'')+`\n━━━━━━━━\n💰 <b>Jami: ${o.total.toLocaleString('ru-RU')} soʻm</b> (${o.pay})`+(o.ps==='paid'?(o.st===4?'\n⚠️ <b>BEKOR QILINDI, LEKIN TOʻLANGAN: mijozga pulni qaytaring</b>':'\n✅ <b>TOʻLANGAN, mijozdan pul olinmaydi</b>'):o.ps==='back'?'\n↩️ <b>Pul mijozga qaytarilgan</b>':'')+(o.note?`\n💬 ${h(o.note)}`:'')+(o.lat!=null?`\n🗺 <a href="https://yandex.uz/maps/?pt=${o.lng},${o.lat}&amp;z=17&amp;l=map">Yandex</a> · <a href="https://www.google.com/maps?q=${o.lat},${o.lng}">Google</a>${o.ls==='addr'?` (manzil matndan aniqlandi${o.ax?', taxminiy':''})`:''}`:'');
  if(DC.off(o)&&o.ik&&o.ik.st==='ok'&&!o.ik.dc)t+=`\n⚠️ <b>Chegirma kassaga oʻtmadi:</b> kassir ${DC.off(o).toLocaleString('ru-RU')} soʻmni qoʻlda ayirsin`;
  if(o.fee&&o.ik&&o.ik.st==='ok'&&o.ik.sv===0)t+=`\n⚠️ <b>Dostavka xizmati kassaga oʻtmadi:</b> kassir ${o.fee.toLocaleString('ru-RU')} soʻmni qoʻlda qoʻshsin`;
  if(o.ik)t+='\n'+(o.ik.st==='ok'?(o.ik.dv?`🧾 Kassaga tushdi: <b>${h(String(o.ik.sec||'Доставка'))}</b> (kassada «Доставка» → Неподтв.)`:o.ik.tb?`🧾 Kassaga tushdi: <b>${h(String(o.ik.sec||''))}, ${h(String(o.ik.tb))}-stol</b>`:'🧾 Kassaga tushdi: <b>stolsiz buyurtma</b> (kassada ochiq buyurtmalar roʻyxatida)'):o.ik.st==='err'?`⚠️ <b>Kassaga tushmadi:</b> ${h(String(o.ik.err||''))}`:'⏳ Kassaga yuborilmoqda…');
  const L=(o.log||[]).filter(e=>LG[e.k]);
  if(L.length)t+='\n━━━━━━━━\n'+L.map(e=>`${o.pk&&e.k==='dl'?'📦 Mijozga topshirdi':LG[e.k]}: <b>${h(e.by||'')}</b>${RT[e.r]||''} · ${tm(e.t)}`).join('\n');
  return t}
const btn=(t,k,o)=>({text:t,callback_data:`o|${o.id}|${k}`});
// role: 'a' = admin chati, 'c' = kuryerlar chati. Har bosilgandan keyin keyingi tugma chiqadi.
function kb(o,role){
  let r=[];
  if(role==='a'){
    if(o.st===0)r=[[btn('Qabul qilish','acc',o),btn('Bekor qilish','cx',o)]];
    else if(o.st===1&&kst(o)===1)r=[[btn('Tayyorlanmoqda','cook',o)],[btn('Bekor qilish','cx',o)]];
    else if(o.st===1&&kst(o)===2)r=[[btn('Tayyor','rdy',o)],[btn('Bekor qilish','cx',o)]];
    else if(o.pk&&o.st===1)r=[[btn('Mijoz olib ketdi','dl',o)],[btn('Bekor qilish','cx',o)]];
    if(o.ik&&o.ik.st==='err'&&o.st<3)r.push([btn('🔁 Kassaga qayta yuborish','ik',o)]);
  }else{
    if(o.st===1)r=[[o.cr?btn('Yoʻlda','way',o):btn('Qabul qilish','cl',o)]];
    else if(o.st===2)r=[[btn('Yetkazildi','dl',o)]];
  }
  return {inline_keyboard:r}}
async function tgSend(o,role){
  const chat=role==='a'?CH_A:CH_C;
  const r=await tgCall('sendMessage',{chat_id:chat,text:msgText(o),parse_mode:'HTML',disable_web_page_preview:true,reply_markup:kb(o,role)});
  (o.m||(o.m={}))[role]={c:chat,i:r.message_id};
  if(o.lat!=null&&!o.ax)await tgCall('sendLocation',{chat_id:chat,latitude:o.lat,longitude:o.lng}).catch(()=>{});
}
// Yangi buyurtma guruhga tushmasa, bot oʻzi qayta urinadi (order-notify.js)
const ORDN=createOrderNotify({on:tgOn,send:o=>tgSend(o,'a'),save:o=>saveOrder(o),orders:()=>db.orders,after:o=>renderChats(o)});
// Bir buyurtma xabarlari ketma-ket yangilanadi (tartib buzilmasligi uchun)
const rq=new Map();
const queue=(id,fn)=>{const p=(rq.get(id)||Promise.resolve()).then(fn,fn);rq.set(id,p);const d=()=>{if(rq.get(id)===p)rq.delete(id)};p.then(d,d);return p};
const renderChats=o=>queue(o.id,async()=>{
  if(!tgOn())return;
  for(const role of['a','c']){
    const m=o.m&&o.m[role];
    try{
      if(m)await tgCall('editMessageText',{chat_id:m.c,message_id:m.i,text:msgText(o),parse_mode:'HTML',disable_web_page_preview:true,reply_markup:kb(o,role)});
      else if(role==='c'&&CH_C&&!o.pk&&o.st===1&&kst(o)===3)await tgSend(o,'c');
    }catch(e){if(!/not modified/i.test(e.message))console.error(`Telegram (${role}) xabarini yangilash xatosi:`,e.message)}
  }
  await saveOrder(o).catch(()=>{});
});
const PKM={
  rdy:(o,ru)=>ru?`Ваш заказ №${o.id} готов. Заберите его в комнате №1 кафе${o.ps==='paid'?'':', оплата там же'}.\n📍 ${h(cfgFull().address)}`:`Buyurtmangiz #${o.id} tayyor. Uni kafening 1-xonasidan olasiz${o.ps==='paid'?'':', toʻlov ham 1-xonada'}.\n📍 ${h(cfgFull().address)}`,
  dl:(o,ru)=>ru?`Ваш заказ №${o.id} выдан. Приятного аппетита!`:`Buyurtmangiz #${o.id} topshirildi. Yoqimli ishtaha!`};
const DM={
  acc:o=>`Buyurtmangiz #${o.id} qabul qilindi.`,
  cook:o=>`Buyurtmangiz #${o.id} tayyorlanmoqda.`,
  rdy:o=>`Buyurtmangiz #${o.id} tayyor. Kuryer tez orada yoʻlga chiqadi.`,
  cl:o=>`Kuryer <b>${h(String((o.cr||{}).name||'').split(' ')[0])}</b> buyurtmangizni qabul qildi.`,
  way:o=>`Buyurtmangiz #${o.id} yoʻlda.`+(o.cr?` Kuryer: <b>${h(String(o.cr.name).split(' ')[0])}</b>.`:''),
  dl:o=>`Buyurtmangiz #${o.id} yetkazildi. Yoqimli ishtaha!`,
  paid:o=>`Toʻlov qabul qilindi. Buyurtmangiz #${o.id} kafega yuborildi.`,
  back:o=>`Buyurtma #${o.id} uchun toʻlov qaytarildi.`,
  cx:o=>`Buyurtmangiz #${o.id} bekor qilindi.`+(o.ps==='paid'?' Toʻlovni qaytarish boʻyicha kafe siz bilan bogʻlanadi.':'')};
async function notifyUser(o,k){
  if(!o.uid||!E.BOT_TOKEN||!DM[k])return;
  const ru=customerBot.state(o.uid).lang==='ru';
  const states={acc:'принят',cook:'готовится',rdy:'готов',cl:'принят курьером',way:'в пути',dl:'доставлен',cx:'отменён'};
  const x=db.users[o.uid],n=v=>v.toLocaleString('ru-RU');let extra='';
  if(k==='dl'&&o.cbe)extra=ru?`\n\n💰 Кешбэк +${n(o.cbe)} сум. Ваш баланс: <b>${n(CB.balance(x))} сум</b>.`:`\n\n💰 Keshbek +${n(o.cbe)} soʻm. Balansingiz: <b>${n(CB.balance(x))} soʻm</b>.`;
  if(k==='cx'&&o.cbu)extra=ru?`\n\nКешбэк ${n(o.cbu)} сум возвращён на баланс.`:`\n\n${n(o.cbu)} soʻm keshbek balansingizga qaytarildi.`;
  const ruText=k==='paid'?`Оплата получена. Заказ №${o.id} передан в кафе.`:k==='back'?`Оплата заказа №${o.id} возвращена.`:'Ваш заказ №'+o.id+' '+states[k]+'.'+(k==='cx'&&o.ps==='paid'?' Кафе свяжется с вами по возврату оплаты.':'');
  try{await tgCall('sendMessage',{chat_id:o.uid,text:(o.pk&&PKM[k]?PKM[k](o,ru):ru?ruText:DM[k](o))+extra,parse_mode:'HTML',...(WA?{reply_markup:{inline_keyboard:[[{text:ru?'Отследить заказ':'Buyurtmani kuzatish',web_app:{url:WA+'/?open=orders&lang='+(ru?'ru':'uz')}}]]}}:{})})}
  catch(e){/* foydalanuvchi botni ishga tushirmagan boʻlishi mumkin */}
}
const KST={acc:1,way:2,dl:3,cx:4};
// Holatni oʻzgartirish (sinxron tekshiruv + oʻzgartirish: ikki kishi bir vaqtda bossa, faqat biri oʻtadi)
function transition(o,k,by){
  const r=by.r,cur=o.st,bad=msg=>({ok:false,msg});
  if(cur===3)return bad('Buyurtma allaqachon yetkazilgan');
  if(cur===4)return bad('Buyurtma bekor qilingan');
  if(o.tst&&k!=='cx')return bad('Bu sinov buyurtmasi');
  if(payWaiting(o)&&k!=='cx')return bad('Mijoz hali toʻlamagan');
  if(r==='a'||r==='p'){
    if(k==='acc'){if(cur!==0)return bad('Buyurtma allaqachon qabul qilingan')}
    else if(k==='cx'){if(cur>1)return bad('Yoʻlga chiqqan buyurtmani bekor qilib boʻlmaydi')}
    else if(k==='cook'){if(cur!==1)return bad('Avval buyurtmani qabul qiling');if(kst(o)>1)return bad('Allaqachon tayyorlanmoqda')}
    else if(k==='rdy'){if(cur!==1||kst(o)<2)return bad('Avval "Tayyorlanmoqda" tugmasini bosing');if(kst(o)>2)return bad('Allaqachon tayyor')}
    else if(k==='dl'&&o.pk){if(cur!==1||kst(o)<3)return bad('Avval "Tayyor" tugmasini bosing')}
    else return bad('Bu tugma oshxona (operator) chati uchun emas');
  }else{
    const who=o.cr&&o.cr.id!==by.id;
    if(k==='cl'){if(cur!==1||kst(o)<3)return bad('Taom hali tayyor emas');if(o.cr)return bad(o.cr.id===by.id?'Siz allaqachon qabul qilgansiz':`Bu buyurtmani ${o.cr.name} qabul qilgan`)}
    else if(k==='way'){if(cur!==1||kst(o)<3)return bad('Taom hali tayyor emas');if(!o.cr)return bad('Avval "Qabul qilish" tugmasini bosing');if(who)return bad(`Bu buyurtmani ${o.cr.name} qabul qilgan`)}
    else if(k==='dl'){if(cur!==2)return bad('Avval "Yoʻlda" tugmasini bosing');if(who)return bad(`Bu buyurtmani ${o.cr.name} qabul qilgan`)}
    else return bad('Bu tugma kuryerlar uchun emas');
  }
  const t=Date.now();(o.log||(o.log=[])).push({k,t,by:by.name,uid:by.id,r});
  if(k==='cl')o.cr={id:by.id,name:by.name};
  else if(k==='cook'||k==='rdy'){/* st oʻzgarmaydi: oshxona ichki bosqichi */}
  else{
    o.st=KST[k];o.done=o.st>=3?t:null;
    if(k==='dl'&&r==='c'&&!o.cr)o.cr={id:by.id,name:by.name};
    if(o.st===3&&o.uid)userDelivered(o);
  }
  return{ok:true,msg:{acc:'Qabul qilindi',cook:'Tayyorlanmoqda deb belgilandi',rdy:'Tayyor deb belgilandi',cl:'Buyurtma sizda',way:'Yoʻlda deb belgilandi',dl:'Yetkazildi deb belgilandi',cx:'Bekor qilindi'}[k]};
}
// Panel va Telegram bir xil ketma-ketlikdan foydalanadi.
function panelAction(o,k){
  if(['acc','cook','rdy','cx'].includes(k)||(o.pk&&k==='dl'))
    return transition(o,k,{r:'p',id:0,name:'Admin'});
  // Panel kuryer nomidan buyurtmani oʻziga biriktirmaydi.
  if((k==='way'&&!o.pk&&o.st===1&&kst(o)===3)||(k==='dl'&&o.st===2)){
    const t=Date.now();
    (o.log||(o.log=[])).push({k,t,by:'Admin',uid:0,r:'p'});
    o.st=KST[k];o.done=k==='dl'?t:null;
    return {ok:true};
  }
  return {ok:false,msg:'Buyurtma holati oʻzgargan. Roʻyxatni yangilang.'};
}
// Keshbekni hisoblash: yetkazilganda yoziladi, bekor qilinganda ishlatilgani qaytadi (bir marta)
function cashback(o,quiet){
  if(o.st<3||!o.uid)return false;
  if(o.st===3&&o.ps==='back')return false; // puli qaytarilgan buyurtmadan keshbek yozilmaydi
  const r=CB.settle({cfg:cbCfg(db.users[o.uid]),users:db.users,o});
  for(const x of r.changed)saveUser(x);
  if(r.by&&!r.by.bl&&E.BOT_TOKEN&&!quiet){
    const ru=customerBot.state(r.by.id).lang==='ru',n=v=>v.toLocaleString('ru-RU');
    tgCall('sendMessage',{chat_id:r.by.id,text:ru?`🎉 Ваш друг сделал заказ: вам +${n(o.cbr)} сум кешбэка. Баланс: ${n(CB.balance(r.by))} сум.`:`🎉 Doʻstingiz buyurtma berdi: sizga +${n(o.cbr)} soʻm keshbek. Balans: ${n(CB.balance(r.by))} soʻm.`}).catch(()=>{});
  }
  return r.changed.length>0;
}
// Oldingi kunlardan qolgan, taomi tayyor boʻlgan, lekin "Yetkazildi" bosilmagan buyurtmalar
const isLate=o=>(o.st===2||(o.st===1&&kst(o)===3))&&!o.tst&&!payWaiting(o)&&dkey(o.t)<dkey(Date.now());
// Kech yopish: mijozga va taklif qilgan doʻstiga xabar YUBORILMAYDI (taom allaqachon yetib borgan), keshbek yoziladi
async function closeLate(ids){
  const done=[],failed=[];
  for(const id of ids){
    const o=db.orders.find(x=>x.id===id);
    if(!o||!isLate(o))continue;
    const old={st:o.st,done:o.done,log:[...(o.log||[])]},t=Date.now();
    o.log=[...old.log,{k:'dl',t,by:'Admin',uid:0,r:'p',late:1}];o.st=3;o.done=t;
    try{await saveOrder(o)}catch(e){Object.assign(o,old);failed.push(id);console.error('Kech yopish xatosi:',e.message);continue}
    if(o.uid)userDelivered(o);
    if(cashback(o,true))await saveOrder(o).catch(e=>console.error('Buyurtmani yangilash xatosi:',e.message));
    void renderChats(o);
    done.push(id);
  }
  if(KEEP===0&&done.length)await purge().catch(()=>{});
  return {done,failed};
}
async function after(o,k,saved=false){
  if(cashback(o))saved=false;
  if(!saved)await saveOrder(o).catch(e=>console.error('Buyurtmani yangilash xatosi:',e.message));
  await Promise.allSettled([renderChats(o),notifyUser(o,k),k==='cx'&&o.ps==='paid'&&!o.tst?payAlert(`⚠️ Buyurtma #${o.id} bekor qilindi, lekin mijoz ${fmtN(o.total)} soʻmni ${o.pay} orqali toʻlagan. Pulni ${o.pay} kabinetidan qaytaring.`):null]);
  if(KEEP===0&&o.st>=3)await purge().catch(()=>{});
}
// ---- Onlayn toʻlov (Click, Payme) ----
const {createPayments,waiting:payWaiting,NAMES:PAYN}=require('./payments');
const PAY_MIN=1000; // bundan kam summa (masalan, hammasi keshbekdan toʻlangan) onlayn toʻlovga chiqarilmaydi
// Tizim bekor qilgan buyurtma: ishlatilgan keshbek ham balansga qaytadi
async function sysCancel(o,by){
  const t=Date.now();o.st=4;o.done=t;(o.log||(o.log=[])).push({k:'cx',t,by,uid:0,r:'s'});cashback(o);
  await saveOrder(o).catch(e=>console.error('Buyurtmani yangilash xatosi:',e.message));
}
const payAlert=text=>tgOn()?tgCall('sendMessage',{chat_id:CH_A,text}).catch(e=>console.error('Telegram xatosi:',e.message)):null;
// Buyurtmani admin chatiga va kassaga yuborish: naqd boʻlsa darhol, onlayn boʻlsa toʻlovdan keyin
async function dispatchOrder(o){
  try{if(!o.tg)await ORDN.push(o)}catch(e){console.error('Buyurtmani yangilash xatosi:',e.message)}
  if(IK.orders&&!o.ik)await iikoSend(o);
}
// Payme toʻlovi haqida toʻlov guruhiga xabar (Payme kassani guruhga oʻzi ulaguncha)
const PAYG=createPayNotify({conf:()=>E.BOT_TOKEN?cleanGroup((db.paykeys||{}).grp):null,send:b=>tgCall('sendMessage',b),save:saveOrder,orders:()=>db.orders,alert:payAlert});
const PAY=createPayments({env:E,conf:payConf,clickConf,orders:()=>db.orders,save:saveOrder,
  onPaid:async o=>{
    if(o.tst)return void payAlert(`🧪 SINOV: ${o.pay} sinov toʻlovi #${o.id} oʻtdi. Bu haqiqiy buyurtma emas, kassaga yuborilmadi.`);
    const x=o.uid&&db.users[o.uid];if(x){x.n++;saveUser(x)}void notifyUser(o,'paid');void PAYG.push(o);await dispatchOrder(o)},
  onRefund:async o=>{
    // Yoʻlga chiqmagan buyurtma pul qaytarilganda bekor boʻladi
    const cancel=o.st<2;
    if(cancel)await sysCancel(o,'Payme');
    if(o.tst)return void payAlert(`🧪 SINOV: ${o.pay} sinov toʻlovi #${o.id} qaytarildi.`);
    void PAYG.push(o);
    await payAlert(`↩️ Buyurtma #${o.id}: ${fmtN(o.total)} soʻm ${o.pay} orqali mijozga qaytarildi.`+(cancel?' Buyurtma bekor boʻldi, kassada ham bekor qiling.':''));
    await Promise.allSettled([renderChats(o),notifyUser(o,'back')]);
  }});
const payBack=o=>o.uid&&BOT.un?'https://t.me/'+BOT.un:(WA||SITE||'')+'/';
const payLinks=o=>payWaiting(o)?PAY.links(o,{back:payBack(o),lang:o.lg}):undefined;
const payView=o=>({id:o.id,ps:o.ps,st:o.st,total:o.total,pay:o.pay,links:payLinks(o)});
async function payCancel(o,by){
  if(!payWaiting(o)||PAY.live(o))return false;
  await sysCancel(o,by);
  return true;
}
async function payExpire(){for(const o of PAY.expired())await sysCancel(o,'Toʻlov muddati tugadi');
  for(const o of db.orders)if(o.tst&&o.ps==='paid'&&o.st<3&&Date.now()-o.t>3*36e5)await sysCancel(o,'Sinov tugadi')}
// Server buyurtmadan (naqd) yoki toʻlovdan (onlayn) keyin, buyurtma guruhga yoki kassaga yetmasdan oʻchib qolgan boʻlsa — davom ettiramiz
async function payRecover(){
  for(const o of db.orders)if((o.ps==='paid'||!o.ps&&Date.now()-o.t<864e5)&&!o.tst&&o.st<2&&(!o.tg&&tgOn()||IK.orders&&(!o.ik||o.ik.st==='wait'))){
    // Yuborish yarmida uzilgan: kassaga tushgan-tushmagani nomaʼlum, ikki marta yubormaymiz
    if(o.ik&&o.ik.st==='wait'){o.ik={st:'err',t:Date.now(),err:'Server qayta yondi. Kassada tekshiring, tushmagan boʻlsa qayta yuboring'};await saveOrder(o).catch(()=>{});await renderChats(o)}
    await dispatchOrder(o);
  }
}
// ---- Buyurtmani iiko kassasiga ("Доставка" zalidagi stolga) yuborish. IIKO_ORDERS=1 boʻlsa ishlaydi ----
const ikBusy=new Set();
async function iikoSend(o){
  if(!IK.orders||ikBusy.has(o.id))return;ikBusy.add(o.id);
  o.ik={st:'wait',t:Date.now()};await saveOrder(o).catch(()=>{});await renderChats(o);
  try{
    const r=await IK.createOrder(o);
    o.ik={st:'ok',t:Date.now(),sec:r.section,tb:r.table,id:r.orderId,...(r.kind==='delivery'?{dv:1}:{}),...(r.discounted?{dc:1}:{}),...(r.serviced===undefined?{}:{sv:r.serviced?1:0})};
    console.log(`iiko: buyurtma #${o.id} → ${r.kind==='delivery'?'dostavka ('+r.section+')':r.section+', '+r.table+'-stol'}`);
  }catch(e){
    o.ik={st:'err',t:Date.now(),err:cl(e.message,200),...(e.table?{sec:e.section,tb:e.table}:{})};
    console.error(`iiko: buyurtma #${o.id} kassaga tushmadi:`,e.message);
    if(tgOn())tgCall('sendMessage',{chat_id:CH_A,text:`⚠️ Buyurtma #${o.id} iiko kassasiga tushmadi: ${h(o.ik.err)}\nKassada ${IK.mode==='delivery'?'«Доставка» ekranini':'"Доставка" zalini'} tekshiring. Tushmagan boʻlsa, buyurtma xabaridagi "Kassaga qayta yuborish" tugmasini bosing.`,parse_mode:'HTML'}).catch(()=>{});
  }finally{ikBusy.delete(o.id)}
  await saveOrder(o).catch(e=>console.error('Buyurtmani yangilash xatosi:',e.message));
  await renderChats(o);
}
const answer=(id,text,alert)=>tgCall('answerCallbackQuery',{callback_query_id:id,text,show_alert:!!alert}).catch(()=>{});
async function onCb(cq){
  const m=/^o\|(\d+)\|(acc|cx|way|dl|cl|cook|rdy|ik)$/.exec(cq.data||''),chat=cq.message&&cq.message.chat?String(cq.message.chat.id):'';
  const role=chat&&chat===CH_A?'a':chat&&CH_C&&chat===CH_C?'c':null;
  if(!m||!role)return answer(cq.id);
  const o=db.orders.find(x=>x.id===+m[1]);
  if(!o)return answer(cq.id,'Buyurtma topilmadi (arxivdan oʻchirilgan boʻlishi mumkin)',true);
  if(m[2]==='ik'){
    if(role!=='a'||!IK.orders)return answer(cq.id,'Bu tugma ishlamaydi',true);
    if(!o.ik||o.ik.st!=='err'||ikBusy.has(o.id))return answer(cq.id,o.ik&&o.ik.st==='ok'?'Buyurtma allaqachon kassaga tushgan':'Yuborilmoqda, kuting',true);
    await answer(cq.id,'Kassaga qayta yuborilmoqda…',false);
    return void iikoSend(o);
  }
  const res=transition(o,m[2],{id:cq.from.id,name:nm(cq.from),r:role});
  if(!res.ok){await answer(cq.id,res.msg,true);return void renderChats(o)}
  await answer(cq.id,res.msg,false);
  await after(o,m[2]);
}
async function onUpdate(u){
  if(await customerBot.handle(u))return;
  if(u.callback_query)return onCb(u.callback_query);
}
async function poll(){
  let off=0;for(;;){
    try{const r=await tgCall('getUpdates',{offset:off,timeout:25,allowed_updates:['message','callback_query']});for(const u of r){await onUpdate(u);off=u.update_id+1}}
    catch(e){console.error('getUpdates xatosi:',e.message);await new Promise(s=>setTimeout(s,4000))}
  }
}
async function tgStart(){
  if(!E.BOT_TOKEN)return;
  try{
    const me=await tgCall('getMe');BOT.un=me.username||'';
    await tgCall('setMyCommands',{commands:[{command:'start',description:'Boshlash'}]}).catch(()=>{});
    if(WA){
      await tgCall('setWebhook',{url:WA+'/tg/hook',secret_token:TGS,allowed_updates:['message','callback_query'],max_connections:10});BOT.mode='webhook';
      await tgCall('setChatMenuButton',{menu_button:{type:'web_app',text:'Menyu',web_app:{url:WA}}}).catch(e=>console.error('Menyu tugmasini oʻrnatib boʻlmadi:',e.message));
    }else{await tgCall('deleteWebhook',{});BOT.mode='polling';poll()}
    console.log('Telegram bot: @'+BOT.un,'|',BOT.mode==='webhook'?'webhook':'polling (mahalliy)',CH_C?'| kuryerlar chati ulangan':'');
  }catch(e){console.error('Telegram bot ishga tushmadi:',e.message)}
}
// ---- Telegram Mini App foydalanuvchilari ----
// Yozuvlar navbat bilan ketadi: balans eski nusxa bilan almashib qolmasin
const putUser=x=>queue('user:'+x.id,()=>sbPut('user:'+x.id,x));
const saveUser=x=>{if(SB)putUser(x).catch(e=>console.error('Foydalanuvchini saqlash xatosi:',e.message));else try{saveLocal()}catch(e){console.error(e.message)}};
// Mini App berган initData ni Telegram imzosi bilan tekshiradi (soxta ID yuborib boʻlmaydi)
const {keyboardLink,keyboardUser}=require('./keyboard-link');
function tgUser(req){
  if(req.headers['x-tg-init'])return telegramUser(req);
  const id=keyboardUser(req.headers['x-tg-launch'],E.BOT_TOKEN);
  const x=id&&db.users[id];
  return x?{id:x.id,first_name:x.fn,last_name:x.ln,username:x.un,language_code:x.lc}:null;
}
function telegramUser(req){
  const raw=String(req.headers['x-tg-init']||'');if(!raw||raw.length>4096||!E.BOT_TOKEN)return null;
  let p;try{p=new URLSearchParams(raw)}catch{return null}
  const hash=p.get('hash');if(!hash||!/^[a-f0-9]{64}$/.test(hash))return null;p.delete('hash');
  const dcs=[...p.entries()].sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0).map(([k,v])=>k+'='+v).join('\n');
  const key=crypto.createHmac('sha256','WebAppData').update(E.BOT_TOKEN).digest();
  if(!crypto.timingSafeEqual(crypto.createHmac('sha256',key).update(dcs).digest(),Buffer.from(hash,'hex')))return null;
  const ad=+p.get('auth_date');if(!ad||Date.now()/1000-ad>172800)return null;
  try{const u=JSON.parse(p.get('user')||'null');return u&&Number.isSafeInteger(u.id)?u:null}catch{return null}
}
function touchUser(u,noSave){
  const n=Date.now(),id=String(u.id),fn=cl(u.first_name,60),ln=cl(u.last_name,60),un=cl(u.username,40),lc=cl(u.language_code,8);let x=db.users[id],ch=false;
  if(!x){x=db.users[id]={id:u.id,fn,ln,un,lc,t0:n,t1:n,n:0,s:0,ph:'',ad:''};ch=true}
  else if(x.fn!==fn||x.ln!==ln||x.un!==un||n-x.t1>36e5){Object.assign(x,{fn,ln,un,lc,t1:n});ch=true}
  if(ch&&!noSave)saveUser(x);return x}
const cbCfg=x=>{const c=cfgFull();return{...c,cbOn:CB.enabled(c,x)?1:0}};
// Mijozga koʻrinadigan keshbek maʼlumoti
function cbInfo(x){
  const c=cbCfg(x);if(!c.cbOn||!x)return null;
  const dn=x.dn||0;
  return{b:CB.balance(x),pct:CB.pctFor(c,dn),left:Math.max(0,c.cbLim-dn),p1:c.cbPct1,p2:c.cbPct2,ref:c.cbRef,rl:c.cbRefLim,ex:CB.part(80000*(100-(c.firstOn?c.firstPct:0))/100,c.cbRef),lim:c.cbLim,rn:x.rn||0,rs:x.rs||0,first:c.firstOn?c.firstPct:0,link:BOT.un?`https://t.me/${BOT.un}?start=${CB.code(x.id)}`:''};
}
const customerBot=require('./customer-bot').createCustomerBot({
  db,call:tgCall,url:WA,queue,launchUrl:(id,page)=>keyboardLink(WA,page,id,E.BOT_TOKEN),
  customer:async from=>{
    const existing=db.users[from.id];
    const previousTime=existing?.t1;
    const x=touchUser(from,true);
    if(!existing||x.bl||!x.started){
      delete x.bl;x.started=true;
      if(SB)await putUser(x);else saveLocal();
    }else if(x.t1!==previousTime)saveUser(x);
  },
  cashback:{
    on:id=>!!cbCfg(db.users[id]).cbOn,
    bind:(id,payload)=>{if(!cbCfg(db.users[id]).cbOn)return null;const by=CB.bind({users:db.users,orders:db.orders,id,payload});if(by)saveUser(db.users[id]);return by},
    // 20% vaʼdasi faqat chegirma haqiqatan tegadigan mijozga yoziladi (raqami eski mijozniki boʻlsa — yoʻq)
    gift:id=>DC.firstPct({cfg:cfgFull(),uid:id,phone:(db.users[id]||{}).ph,orders:db.orders,users:db.users}),
    info:id=>cbInfo(db.users[id])
  },
  persist:async(id,next)=>{
    if(SB)return sbPut('inbox:'+id,next);
    const previous=db.inboxes[id];
    db.inboxes[id]=next;
    try{saveLocal()}catch(e){db.inboxes[id]=previous;throw e}
  }
});
function userDelivered(o,back){const x=db.users[o.uid];if(x){x.s=Math.max(0,x.s+(back?-o.total:o.total));saveUser(x)}}
const pub=o=>{const g=k=>((o.log||[]).find(e=>e.k===k)||{}).t||0;return{id:o.id,t:o.t,st:o.st,pk:o.pk||0,total:o.total,sub:o.sub!=null?o.sub:o.total,fee:o.fee||0,disc:o.disc||0,dp:o.dp||0,cbu:o.cbu||0,cbe:o.cbe||0,km:o.km||0,items:o.items,addr:o.addr,pay:o.pay,...(o.ps?{ps:o.ps,k:o.k,links:payLinks(o)}:{}),kp:o.st===1?kst(o):0,ts:{acc:g('acc'),cook:g('cook'),rdy:g('rdy'),way:g('way'),dl:g('dl'),cx:g('cx')},cr:o.cr?String(o.cr.name).split(' ')[0]:''}};
// ---- Xabar yuborish: admin botdagi mijozlarga matn / rasm / video yuboradi ----
const {bcButtons,shareUrl}=require('./broadcast-buttons');
const os=require('os'),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const BCDIR=path.join(os.tmpdir(),'marakand-bc'),BC_MAX=48*1048576,BCF=new Map(),bc={job:null};
try{fs.mkdirSync(BCDIR,{recursive:true})}catch(e){}
setInterval(()=>{const n=Date.now();for(const[k,f]of BCF)if(n-f.t>3*36e5){BCF.delete(k);fs.unlink(f.path,()=>{})}},9e5).unref();
const kindOf=(mime,size)=>/^image\/gif$/i.test(mime)?'animation':/^image\/(jpeg|png|webp)$/i.test(mime)?(size<=10*1048576?'photo':'doc'):/^video\/(mp4|quicktime)$/i.test(mime)?'video':'doc';
async function tgForm(method,fields,file){
  const fd=new FormData();for(const[k,v]of Object.entries(fields))fd.append(k,typeof v==='object'?JSON.stringify(v):String(v));
  fd.append(file.field,new Blob([file.buf],{type:file.mime}),file.name);
  const r=await fetch(`${TG}/bot${E.BOT_TOKEN}/${method}`,{method:'POST',body:fd,signal:AbortSignal.timeout(180000)});
  const j=await r.json().catch(()=>({}));if(!j.ok){const e=new Error(j.description||'HTTP '+r.status);e.retry=(j.parameters||{}).retry_after;throw e}return j.result;
}
const BM={photo:['sendPhoto','photo'],video:['sendVideo','video'],animation:['sendAnimation','animation'],doc:['sendDocument','document']};
const fileIdOf=(kind,r)=>kind==='photo'?r.photo[r.photo.length-1].file_id:kind==='video'?r.video.file_id:kind==='animation'?(r.animation||r.document).file_id:r.document.file_id;
// «Doʻstni taklif qilish» tugmasi: har bir mijozga oʻzining taklif havolasi. Keshbek oʻchiq boʻlsa tugma chiqmaydi.
// Mijozsiz (admin guruhidagi sinov) botning oddiy havolasi qoʻyiladi
const bcShare=x=>{const c=x?cbInfo(x):null;return shareUrl(x?c&&c.link:BOT.un&&`https://t.me/${BOT.un}`,c?c.first:cfgFull().firstOn?cfgFull().firstPct:0)};
// Bitta chatga xabar yuboradi. Fayl birinchi marta yuklanadi, keyin Telegram file_id si bilan qayta ishlatiladi
async function bcSendOne(chat,spec,x){
  const kb=bcButtons({menu:spec.menu,wa:WA,share:spec.invite?bcShare(x):''}),mk=kb.length?{inline_keyboard:kb}:null;
  if(!spec.file)return tgCall('sendMessage',{chat_id:chat,text:spec.text,...(mk?{reply_markup:mk}:{})});
  const cap=spec.text&&spec.text.length<=1024?spec.text:'';
  const send=async kind=>{
    const[method,field]=BM[kind],base={chat_id:chat,...(cap?{caption:cap}:{}),...(mk&&(!spec.text||cap)?{reply_markup:mk}:{}),...(kind==='video'?{supports_streaming:true}:{})};
    if(spec.tgid&&spec.kind===kind)return tgCall(method,{...base,[field]:spec.tgid});
    const buf=await fs.promises.readFile(spec.file.path),r=await tgForm(method,base,{field,buf,mime:spec.file.mime,name:spec.file.name});
    spec.tgid=fileIdOf(kind,r);spec.kind=kind;return r;
  };
  try{await send(spec.kind)}catch(e){
    if(spec.kind==='photo'&&/PHOTO_|dimension|too big/i.test(e.message)){spec.tgid='';await send('doc')}else throw e;
  }
  if(spec.text&&!cap)await tgCall('sendMessage',{chat_id:chat,text:spec.text,...(mk?{reply_markup:mk}:{})});
}
async function bcRun(job,spec,recips){
  for(const x of recips){
    if(job.cancel)break;
    for(let tries=0;;){
      try{await bcSendOne(x.id,spec,x);job.ok++;break}
      catch(e){
        if(e.retry&&tries++<2){await sleep((e.retry+1)*1000);continue}
        if(/blocked|deactivated|chat not found|forbidden|initiate conversation/i.test(e.message)){job.bl++;x.bl=Date.now();saveUser(x)}else{job.fail++;job.err=e.message}
        break;
      }
    }
    job.done++;await sleep(60);
  }
  job.state=job.cancel?'cancelled':'done';job.end=Date.now();
  if(spec.file){BCF.delete(spec.file.fid);fs.unlink(spec.file.path,()=>{})}
}
async function bcUpload(req,res){
  const q=new URL(req.url,'http://x').searchParams,name=cl(q.get('name')||'fayl',80).replace(/[^\w.\- ]/g,'_')||'fayl',mime=cl(q.get('mime')||'application/octet-stream',80);
  if((+req.headers['content-length']||0)>BC_MAX)return send(res,413,{error:'Fayl 48 MB dan katta boʻlmasligi kerak'});
  const fid=crypto.randomBytes(12).toString('hex'),fp=path.join(BCDIR,fid);let n=0;
  try{
    await new Promise((ok,no)=>{const ws=fs.createWriteStream(fp);req.on('data',c=>{n+=c.length;if(n>BC_MAX){no(new Error('big'));req.unpipe(ws);ws.destroy();req.resume()}});req.pipe(ws);ws.on('finish',ok);ws.on('error',no);req.on('error',no)});
  }catch(e){fs.unlink(fp,()=>{});return send(res,e.message==='big'?413:500,{error:e.message==='big'?'Fayl 48 MB dan katta boʻlmasligi kerak':'Faylni qabul qilib boʻlmadi'})}
  if(!n){fs.unlink(fp,()=>{});return send(res,400,{error:'Fayl boʻsh'})}
  const kind=kindOf(mime,n);BCF.set(fid,{fid,path:fp,name,mime,kind,size:n,t:Date.now()});
  return send(res,200,{fid,name,kind,size:n});
}
const bcInfo=()=>({audience:Object.values(db.users).filter(x=>!x.bl).length,total:Object.keys(db.users).length,job:bc.job,bot:!!E.BOT_TOKEN,menu:!!WA,admin:!!CH_A});
async function bcStart(b,res){
  if(!E.BOT_TOKEN)return send(res,400,{error:'Telegram bot ulanmagan'});
  if(bc.job&&bc.job.state==='running')return send(res,409,{error:'Hozir boshqa xabar yuborilmoqda. Tugashini kuting'});
  const text=String(b.text||'').trim();if(text.length>4096)return send(res,400,{error:'Matn 4096 belgidan oshmasligi kerak'});
  const f=b.fid?BCF.get(String(b.fid)):null;if(b.fid&&!f)return send(res,400,{error:'Fayl topilmadi, uni qayta tanlang'});
  if(!text&&!f)return send(res,400,{error:'Xabar matnini yozing yoki rasm/video tanlang'});
  const spec={text,file:f,kind:f?f.kind:'',menu:!!b.menu,invite:!!b.invite,tgid:''};
  if(b.test){
    if(!CH_A)return send(res,400,{error:'Admin guruhi (CHAT_ID) ulanmagan'});
    try{await bcSendOne(CH_A,spec)}catch(e){return send(res,200,{ok:false,error:e.message})}
    return send(res,200,{ok:true});
  }
  const recips=Object.values(db.users).filter(x=>!x.bl);
  if(!recips.length)return send(res,400,{error:'Hozircha xabar yuboriladigan mijoz yoʻq. Mijozlar botga /start bosganda yoki Mini App ga kirganda roʻyxatga tushadi'});
  const job={id:Date.now(),t:Date.now(),state:'running',total:recips.length,done:0,ok:0,fail:0,bl:0,err:'',text:text.slice(0,120),kind:f?f.kind:'text'};bc.job=job;
  bcRun(job,spec,recips).catch(e=>{job.state='done';console.error('Xabar yuborish xatosi:',e.message)});
  return send(res,200,{ok:true,job});
}
// ---- auth ----
const sign=x=>crypto.createHmac('sha256',SEC).update(x).digest('hex'),sha=x=>crypto.createHash('sha256').update(x).digest();
const authed=req=>{const m=(req.headers.cookie||'').match(/(?:^|; )s=(\d+)\.([a-f0-9]+)/);if(!m||!SEC)return false;const a=Buffer.from(sign(m[1])),b=Buffer.from(m[2]);return a.length===b.length&&crypto.timingSafeEqual(a,b)&&+m[1]>Date.now()};
const tries=new Map(),ordT=new Map(),postT=new Map(),quoT=new Map();
setInterval(()=>{const n=Date.now();for(const m of[tries,ordT,postT,quoT])for(const[k,v]of m)if(Array.isArray(v)?!v.some(t=>n-t<6e5):n-v.t>6e5)m.delete(k)},6e5).unref();
const rawBody=(req,max=2e5)=>new Promise((r,j)=>{const d=[];let n=0;req.on('data',c=>{n+=c.length;if(n>max){req.destroy();j(new Error('big'))}else d.push(c)});req.on('end',()=>r(Buffer.concat(d).toString('utf8')));req.on('error',j)});
const body=(req,max=2e5)=>new Promise((r,j)=>{let d='';req.on('data',c=>{d+=c;if(d.length>max){req.destroy();j(new Error('big'))}});req.on('end',()=>{try{r(JSON.parse(d||'{}'))}catch{j(new Error('json'))}})});
// Mijoz oʻz buyurtmasining toʻlov holatini faqat maxfiy kalit (o.k) bilan koʻradi
const payOrder=(id,k)=>{const o=PAY.find(id);return o&&o.k&&typeof k==='string'&&crypto.timingSafeEqual(sha(k),sha(o.k))?o:null};
const gz=(res,body,h)=>{if(body.length>1024&&/\bgzip\b/.test((res.req&&res.req.headers['accept-encoding'])||'')){h['content-encoding']='gzip';h.vary='accept-encoding';return zlib.gzipSync(body)}return body};
const send=(res,c,o,hd={})=>{const h={'content-type':'application/json; charset=utf-8','cache-control':'no-store',...hd};const b=gz(res,Buffer.from(JSON.stringify(o)),h);res.writeHead(c,h);res.end(b)};
const sendFile=(res,f,type,hd={})=>fs.readFile(f,(e,d)=>{if(e){res.writeHead(404);return res.end('404')}res.writeHead(200,{'content-type':type,'x-content-type-options':'nosniff',...hd});res.end(d)});
const page=(res,f,extra={},frame=false,req)=>fs.readFile(path.join(PUB,f),'utf8',(e,d)=>{
  if(e){res.writeHead(404);return res.end('404')}
  const n=crypto.randomBytes(16).toString('base64');
  if(f==='index.html')d=d.replace('/*SETTINGS*/','Object.assign(CFG,'+JSON.stringify(cfgPub(req)).replace(/</g,'\\u003c')+');');
  const h={'content-type':'text/html; charset=utf-8','cache-control':'no-cache',...(frame?{}:{'x-frame-options':'DENY'}),'content-security-policy':CSP(n,frame),...extra};
  const b=gz(res,Buffer.from(d.replace(/<script>/g,'<script nonce="'+n+'">')),h);res.writeHead(200,h);res.end(b);
});
const fail=(res,e)=>{console.error('Saqlash xatosi:',e.message);send(res,500,{error:'Saqlab boʻlmadi: '+e.message})};
const server=http.createServer(async(req,res)=>{try{
  {const hh=req.headers.host;if(!E.SITE_URL&&hh&&/^[\w.-]+(:\d+)?$/.test(hh))SITE=(req.headers['x-forwarded-proto']==='https'||!/^(localhost|127\.)/.test(hh)?'https':'http')+'://'+hh}
  const M=req.method==='HEAD'?'GET':req.method,u=req.url.split('?')[0],ip=(req.headers['x-forwarded-for']||req.socket.remoteAddress||'').split(',')[0].trim();
  res.setHeader('x-content-type-options','nosniff');res.setHeader('referrer-policy','strict-origin-when-cross-origin');res.setHeader('permissions-policy','geolocation=(self), camera=(), microphone=(), payment=()');res.setHeader('cross-origin-opener-policy','same-origin');
  if(req.headers['x-forwarded-proto']==='https')res.setHeader('strict-transport-security','max-age=31536000; includeSubDomains');
  if(M==='GET'){
    if(u==='/store-language.js')return sendFile(res,path.join(PUB,'store-language.js'),'text/javascript; charset=utf-8',{'cache-control':'no-cache'});
    if(u==='/healthz')return send(res,200,{ok:1,db:SB?'supabase':'local',revision:E.RENDER_GIT_COMMIT?.slice(0,8)});
    if(u==='/')return page(res,'index.html',{},true,req);
    if(u===AP)return page(res,'admin.html',{'x-robots-tag':'noindex, nofollow','cache-control':'no-store','referrer-policy':'same-origin'});
    if(u==='/logo.png'||u==='/favicon.png')return sendFile(res,path.join(PUB,u),'image/png',{'cache-control':'public, max-age=86400'});
    let m;
    if(m=u.match(/^\/photos\/([\w-]+\.jpg)$/))return sendFile(res,path.join(PUB,'photos',m[1]),'image/jpeg',{'cache-control':'public, max-age=604800'});
    if(!SB&&(m=u.match(/^\/img\/([\w-]+\.jpg)$/)))return sendFile(res,path.join(UP,m[1]),'image/jpeg',{'cache-control':'public, max-age=2592000'});
    if(u==='/api/cfg')return send(res,200,cfgPub(req));
    if(u==='/api/pay/status'){const q=new URL(req.url,'http://x').searchParams,o=payOrder(q.get('id'),q.get('k'));return o?send(res,200,payView(o)):send(res,404,{error:'Buyurtma topilmadi'})}
    if(u==='/api/menu')return send(res,200,menuSrc().filter(x=>x.a).map(pubItem));
    if(u==='/api/cats')return send(res,200,catsSrc());
    if(u==='/api/slides')return send(res,200,db.slides.filter(x=>x.a));
    if(u==='/api/gallery')return send(res,200,db.gallery);
    if(u==='/api/about')return send(res,200,db.about);
    if(u==='/api/my'){
      const tu=tgUser(req);if(!tu)return send(res,401,{error:'Telegram ichida oching'});
      const x=touchUser(tu);
      return send(res,200,{me:{lang:customerBot.state(x.id).lang,id:x.id,fn:x.fn,ln:x.ln,un:x.un,n:x.n,s:x.s,ph:x.ph,ad:x.ad,first:DC.firstPct({cfg:cfgFull(),uid:x.id,phone:x.ph,orders:db.orders,users:db.users}),cb:cbInfo(x)},orders:db.orders.filter(o=>o.uid===x.id).slice(-30).reverse().map(pub)});
    }
    if(u==='/api/admin/iiko-diag'){if(!authed(req))return send(res,401,{error:'Ruxsat yoʻq'});if(!IK.on)return send(res,400,{error:'iiko ulanmagan'});const q=new URL(req.url,'http://x').searchParams.get('orders')||'';const ids=q?q.split(',').map(x=>x.trim()).filter(x=>/^[\w-]{8,64}$/.test(x)):db.orders.slice(-5).map(o=>o.ik&&o.ik.id).filter(Boolean);return send(res,200,await IK.diag(ids))}
    if(u==='/api/admin/bc'){if(!authed(req))return send(res,401,{error:'Ruxsat yoʻq'});return send(res,200,bcInfo())}
    if(u==='/api/admin/stats'){
      if(!authed(req))return send(res,401,{error:'Ruxsat yoʻq'});
      const q=new URL(req.url,'http://x').searchParams,from=q.get('from')||'',to=q.get('to')||'',re=/^\d{4}-\d{2}-\d{2}$/;
      if(!re.test(from)||!re.test(to)||isNaN(Date.parse(from))||isNaN(Date.parse(to)))return send(res,400,{error:'Sana notoʻgʻri'});
      const span=Math.round((Date.parse(to)-Date.parse(from))/864e5)+1;
      if(span<1)return send(res,400,{error:'Boshlanish sanasi tugash sanasidan keyin boʻlmasligi kerak'});
      if(span>366)return send(res,400,{error:'Davr 1 yildan oshmasligi kerak (eng koʻp 366 kun)'});
      const iso=t=>new Date(t).toISOString().slice(0,10);
      return send(res,200,{from,to,span,...statsRange(from,to),prev:statsRange(iso(Date.parse(from)-span*864e5),iso(Date.parse(from)-864e5)).tot});
    }
    if(u==='/api/admin/users'){
      if(!authed(req))return send(res,401,{error:'Ruxsat yoʻq'});
      const users=Object.values(db.users).map(x=>({...x,...customerBot.summary(x.id)}))
        .sort((a,b)=>Number(!!b.unread)-Number(!!a.unread)||Math.max(b.last,b.t1)-Math.max(a.last,a.t1));
      return send(res,200,{total:users.length,users});
    }
    if(u==='/api/admin/data')return authed(req)?send(res,200,{unread:Object.keys(db.inboxes).reduce((total,id)=>total+customerBot.summary(id).unread,0),menu:IK.on?menuSrc().map(admItem):db.menu,cats:catsAll(),iiko:IK.on?IK.status():null,ordering:hours.availability(cfgFull()),settings:cfgFull(),ymap:!!cfgPub().yandexKey,orders:db.orders.slice(-300),slides:db.slides,gallery:db.gallery,about:db.about,cb:CB.totals(db.users),tg:{on:tgOn(),courier:!!CH_C,bot:BOT.un,mode:BOT.mode,app:WA},pay:payAdm(),today:statsRange(dkey(Date.now()),dkey(Date.now())).tot,db:SB?'supabase':'local',keep:KEEP}):send(res,401,{error:'Ruxsat yoʻq'});
    res.writeHead(404,{'content-type':'text/plain; charset=utf-8'});return res.end('404 — sahifa topilmadi');
  }
  if(M!=='POST')return res.writeHead(405).end();
  if(u==='/api/iiko/webhook'){
    const expected=Buffer.from(E.IIKO_WEBHOOK_TOKEN||'');
    if(!expected.length)return send(res,503,{error:'Webhook sozlanmagan'});
    const received=Buffer.from(req.headers.authorization||'');
    if(received.length!==expected.length||!crypto.timingSafeEqual(received,expected))return send(res,401,{error:'Ruxsat yoʻq'});
    let payload;
    try{payload=await body(req,1e6)}catch{return send(res,400,{error:'Xato JSON'})}
    const events=Array.isArray(payload)?payload:[payload];
    if(events.some(e=>!e||typeof e.eventType!=='string'))return send(res,400,{error:'Xato hodisa'});
    if(events.some(e=>e.eventType==='StopListUpdate')){
      if(!IK.on)return send(res,503,{error:'iiko ulanmagan'});
      IK.notifyStops();
    }
    return send(res,200,{ok:1});
  }
  if(u==='/tg/hook'){
    const s=String(req.headers['x-telegram-bot-api-secret-token']||'');
    if(!E.BOT_TOKEN||s.length!==TGS.length||!crypto.timingSafeEqual(Buffer.from(s),Buffer.from(TGS)))return send(res,403,{error:'Ruxsat yoʻq'});
    let up;try{up=await body(req,1e6)}catch{return send(res,400,{error:'Xato soʻrov'})}
    await onUpdate(up);return send(res,200,{ok:1});
  }
  // Click va Payme serverlaridan keladigan soʻrovlar (imzo / kalit payments.js da tekshiriladi)
  if(u==='/api/pay/click'||u==='/api/pay/payme'){
    let t;try{t=await rawBody(req)}catch{return send(res,413,{error:'Soʻrov juda katta'})}
    if(u==='/api/pay/payme')return send(res,200,await PAY.payme(t,req.headers.authorization));
    let f={};try{f=/json/i.test(req.headers['content-type']||'')?JSON.parse(t)||{}:Object.fromEntries(new URLSearchParams(t))}catch{}
    return send(res,200,await PAY.click(f));
  }
  const og=req.headers.origin;if(og){try{if(new URL(og).host!==req.headers.host)return send(res,403,{error:'Ruxsat yoʻq'})}catch{return send(res,403,{error:'Ruxsat yoʻq'})}}
  if(u==='/api/admin/bc/file'){if(!authed(req))return send(res,401,{error:'Ruxsat yoʻq'});return bcUpload(req,res)}
  if(!/^application\/json/i.test(req.headers['content-type']||''))return send(res,415,{error:'Notoʻgʻri soʻrov turi'});
  const pn=Date.now(),pl=(postT.get(ip)||[]).filter(t=>pn-t<6e4);if(pl.length>=120)return send(res,429,{error:'Juda koʻp soʻrov'});pl.push(pn);postT.set(ip,pl);
  let b;try{b=await body(req,(u==='/api/admin/upload'||u==='/api/admin/menu')&&authed(req)?5e6:2e5)}catch(e){return send(res,e.message==='big'?413:400,{error:e.message==='big'?'Soʻrov juda katta (rasm hajmi katta)':'Xato soʻrov'})}
  if(u==='/api/quote'||u==='/api/rev'||u==='/api/suggest'||u==='/api/maplog'){
    const sg=u==='/api/suggest',rv=u==='/api/rev',qk=sg?'s'+ip:rv?'r'+ip:ip,qn=Date.now(),ql=(quoT.get(qk)||[]).filter(t=>qn-t<6e4);if(ql.length>=(sg?90:rv?150:40))return send(res,429,{error:'Juda koʻp soʻrov. Birozdan keyin urinib koʻring'});ql.push(qn);quoT.set(qk,ql);
    if(u==='/api/maplog'){if(b.g)MAPGPS=cl(b.g,200);else if(b.i)MAPINFO=cl(b.i,200);else MAPERR={t:Date.now(),e:cl(b.e,300),csp:cl(b.csp,400)};return send(res,200,{ok:1})}
    if(sg)return send(res,200,{list:await suggest(b.q,cfgFull())});
    if(u==='/api/rev'){const p=ptOf(b);if(!p)return send(res,400,{error:'Koordinata notoʻgʻri'});return send(res,200,{addr:stFix(await Promise.race([revgeo(p.lat,p.lng,cfgFull()).catch(()=>''),new Promise(r=>setTimeout(()=>r(''),9000))]))})}
    try{return send(res,200,await quote(b))}catch(e){return send(res,400,{error:e.message})}
  }
  if(u==='/api/pay/cancel'){
    const o=payOrder(b.id,b.k);if(!o)return send(res,404,{error:'Buyurtma topilmadi'});
    if(payWaiting(o)&&!await payCancel(o,'Mijoz'))return send(res,409,{error:'Toʻlov jarayonda. Bir necha daqiqadan keyin urinib koʻring'});
    return send(res,200,payView(o));
  }
  if(u==='/api/order'){
    const online=b.pay==='click'||b.pay==='payme'?b.pay:'';
    if(online&&!payMethods(req).includes(online))return send(res,409,{error:'Bu toʻlov turi hozir ishlamayapti. Boshqasini tanlang'});
    const rejectClosed=()=>{
      const ordering=hours.availability(cfgFull());
      if(!ordering.closed)return false;
      send(res,409,{error:ordering.message,ordering});
      return true;
    };
    if(rejectClosed())return;
    if(b.hp)return send(res,200,{id:0});
    const now=Date.now(),L=(ordT.get(ip)||[]).filter(t=>now-t<6e5);
    if(L.length>=6)return send(res,429,{error:'Juda koʻp buyurtma. Birozdan keyin urinib koʻring'});
    const items=[],gone=[];let total=0;
    for(const it of Array.isArray(b.items)?b.items.slice(0,40):[]){const m=menuSrc().find(x=>String(x.id)===String(it.id)&&x.a),q=Math.floor(+it.q);if(m&&m.stop){gone.push(m.n);continue}if(m&&q>=1&&q<=50){items.push({...(IK.on?{id:String(m.id),...(m.sz?{sz:m.sz}:{})}:{}),n:m.n,q,p:m.p});total+=m.p*q}}
    if(gone.length)return send(res,400,{error:'Hozir tugagan: '+gone.join(', ')+'. Ularni savatdan olib tashlang'});
    const pk=b.pk?1:0;if(pk&&!cfgFull().pkOn)return send(res,400,{error:'Olib ketish hozir ishlamaydi. Yetkazib berishni tanlang'});
    const name=cl(b.name,60),addr=pk?'Olib ketish · '+cfgFull().address:stFix(cl(b.addr,260))||'Xaritada belgilangan nuqta',pd=String(b.phone||'').replace(/\D/g,''),nd=pd.startsWith('998')?pd.slice(3):pd.replace(/^0+/,''),phone=nd.length===9?`+998 ${nd.slice(0,2)} ${nd.slice(2,5)} ${nd.slice(5,7)} ${nd.slice(7)}`:'';
    if(!items.length)return send(res,400,{error:'Savat boʻsh yoki taomlar mavjud emas'});
    if(!name)return send(res,400,{error:'Ismingizni kiriting'});
    if(!phone)return send(res,400,{error:'Telefon raqamini toʻliq kiriting: +998 XX XXX XX XX'});
    const la=b.lat==null||b.lat===''?NaN:+b.lat,lo=b.lng==null||b.lng===''?NaN:+b.lng,geo=!pk&&Number.isFinite(la)&&Number.isFinite(lo)&&Math.abs(la)<=90&&Math.abs(lo)<=180;
    if(!geo&&!pk)return send(res,400,{error:'Yetkazish manzilini xaritadan tanlang'});
    const cf=cfgFull(),me=minErr(total,cf);if(me)return send(res,400,{error:me});
    let dq={fee:0,km:0};if(cf.delOn&&!pk){try{dq=await quote(b)}catch(e){return send(res,400,{error:e.message})}}
    if(rejectClosed())return; // Yetkazish hisoblanayotganda kafe yopilishi mumkin.
    const sub=total,fee=dq.fee||0,gp=dq.lat!=null?{lat:dq.lat,lng:dq.lng}:geo?{lat:+la.toFixed(6),lng:+lo.toFixed(6)}:null;
    const tu=tgUser(req);
    if(req.headers['x-tg-launch']&&!tu)return send(res,401,{error:'Botda /start ni bosib menyuni yangilang.'});
    // Chegirma shu yerda (await'siz) hisoblanadi: bir vaqtda ikki buyurtma kelsa ham faqat bittasiga beriladi
    const dp=DC.firstPct({cfg:cfgFull(),uid:tu&&tu.id,phone,orders:db.orders,users:db.users}),disc=DC.amount(sub,dp);
    // Keshbek ham shu yerda tekshiriladi: mijoz koʻrgan summa balansga mos kelmasa, buyurtma olinmaydi
    const want=Math.max(0,Math.floor(+b.cbu)||0),cbu=want?(tu&&CB.enabled(cf,db.users[tu.id])?CB.usable(db.users[tu.id],sub-disc):0):0;
    if(want!==cbu&&want)return send(res,409,{error:'Keshbek balansi oʻzgargan. Yangi summani tekshirib, qayta bosing.',nocb:1});
    if(+b.dp>0&&!dp)return send(res,409,{error:'Birinchi buyurtma chegirmasi bu raqamga qoʻllanmaydi. Yangi summani tekshirib, qayta bosing.',nofirst:1});
    const all=sub-disc-cbu+fee;
    if(online&&all<PAY_MIN)return send(res,409,{error:'Bu summa uchun onlayn toʻlov ishlamaydi. Naqd toʻlovni tanlang'});
    const o={id:++db.lastId,t:now,name,phone,addr,note:cl(b.note,300),pay:online?PAYN[online]:'Naqd',...(online?{ps:'wait',k:crypto.randomBytes(16).toString('hex'),lg:b.lang==='ru'?'ru':'uz',...(online==='payme'&&PAY.test?{tst:1}:{})}:{}),items,sub,fee,km:dq.km||0,...(disc?{disc,dp}:{}),...(cbu?{cbu}:{}),total:all,...(pk?{pk}:{}),st:0,tg:null,log:[{k:'new',t:now}],m:{},...(tu?{uid:tu.id}:{}),...(gp?{lat:gp.lat,lng:gp.lng}:{}),...(dq.src?{ls:dq.src}:{}),...(dq.src==='addr'&&dq.apx?{ax:1}:{}),...(dq.est?{es:1}:{})};
    L.push(now);ordT.set(ip,L);db.orders.push(o);
    if(tu){const x=touchUser(tu,true);if(!online)x.n++;CB.spend(x,o);x.ph=phone;if(!pk)x.ad=addr;x.t1=now;saveUser(x)}
    if(SB)sbPut('meta',{lastId:db.lastId}).catch(()=>{});
    if(online){
      // Saqlanmagan buyurtma uchun pul olib boʻlmaydi
      try{await saveOrder(o)}catch(e){o.st=4;cashback(o);db.orders=db.orders.filter(x=>x!==o);return fail(res,e)}
      return send(res,200,{...payView(o),k:o.k,sub:o.sub,fee:o.fee,disc:o.disc||0,dp:o.dp||0,cbu:o.cbu||0,km:o.km});
    }
    await saveOrder(o).catch(e=>console.error('Buyurtmani saqlash xatosi:',e.message));
    send(res,200,{id:o.id,total:o.total,sub:o.sub,fee:o.fee,disc:o.disc||0,dp:o.dp||0,cbu:o.cbu||0,km:o.km});
    void dispatchOrder(o);
    return;
  }
  if(u==='/api/login'){
    const t=tries.get(ip)||{n:0,t:Date.now()};if(Date.now()-t.t>6e4){t.n=0;t.t=Date.now()}
    if(t.n>=5)return send(res,429,{error:'Biroz kuting'});t.n++;tries.set(ip,t);
    if(!PASS||!crypto.timingSafeEqual(sha(String(b.password||'')),sha(PASS)))return send(res,401,{error:'Parol notoʻgʻri'});
    const x=String(Date.now()+6048e5),sec=req.headers['x-forwarded-proto']==='https'?'; Secure':'';
    return send(res,200,{ok:1},{'set-cookie':`s=${x}.${sign(x)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=604800${sec}`});
  }
  if(!authed(req))return send(res,401,{error:'Ruxsat yoʻq'});
  if(u==='/api/admin/chat'||u==='/api/admin/chat/send'){
    if(!Number.isSafeInteger(b.id)||!db.users[b.id])return send(res,404,{error:'Mijoz topilmadi'});
    if(u.endsWith('/send')){
      if(!E.BOT_TOKEN)return send(res,503,{error:'Bot ulanmagan'});
      if(typeof b.text!=='string'||!b.text.trim()||b.text.length>4096||!/^[-a-z0-9]{16,80}$/i.test(b.key||''))return send(res,400,{error:'Xabar 1–4096 belgidan iborat boʻlishi kerak'});
      try{await customerBot.sendTo(b.id,b.text.trim(),'admin:'+b.key)}catch(e){return send(res,502,{error:e.message})}
    }
    return send(res,200,await customerBot.conversation(b.id,true));
  }
  if(u==='/api/admin/logout')return send(res,200,{ok:1},{'set-cookie':'s=; Path=/; HttpOnly; Max-Age=0'});
  if(u==='/api/admin/status'){
    const o=db.orders.find(x=>x.id===b.id);
    if(!o)return send(res,404,{error:'Buyurtma topilmadi'});
    if(b.version!==(o.log||[]).length)return send(res,409,{error:'Holat oʻzgargan. Qayta tekshiring.'});
    const previous={st:o.st,done:o.done,log:[...(o.log||[])]};
    const result=panelAction(o,b.action);
    if(!result.ok)return send(res,409,{error:result.msg});
    try{await saveOrder(o)}catch(e){
      if(o.log.length===previous.log.length+1)Object.assign(o,previous);
      return fail(res,e);
    }
    if(b.action==='dl'&&o.uid&&!o.pk)userDelivered(o); // olib ketishda transition() ning oʻzi hisoblagan
    await after(o,b.action,true);
    return send(res,200,{ok:1});
  }
  if(u==='/api/admin/close-late'){
    const ids=Array.isArray(b.ids)?[...new Set(b.ids.map(Number).filter(Number.isSafeInteger))].slice(0,300):[];
    if(!ids.length)return send(res,400,{error:'Buyurtma tanlanmagan'});
    const x=await closeLate(ids);
    return send(res,200,{ok:!x.failed.length,...x});
  }
  if(u==='/api/admin/resend'){const o=db.orders.find(x=>x.id===b.id);if(!o)return send(res,404,{error:'Buyurtma topilmadi'});return send(res,200,{ok:await ORDN.push(o)})}
  if(u==='/api/admin/order-reset'){
    // Tartib iiko dagidek boʻladi. iiko ga hech narsa yozilmaydi.
    if(!IK.on)return send(res,400,{error:'iiko ulanmagan'});
    db.ord={ids:[],cats:[]};
    try{await saveK('ord')}catch(e){return fail(res,e)}
    return send(res,200,{ok:1,menu:menuSrc().map(admItem),cats:catsAll()});
  }
  if(u==='/api/admin/order'&&IK.on&&Array.isArray(b.ids)&&Array.isArray(b.cats)){
    const clean=(a,n,l)=>[...new Set(a.slice(0,n).filter(x=>typeof x==='string'&&x.length>0&&x.length<=l))];
    db.ord={ids:clean(b.ids,2000,80),cats:clean(b.cats,200,60)};
    try{await saveK('ord')}catch(e){return fail(res,e)}
    return send(res,200,{ok:1,menu:menuSrc().map(admItem),cats:catsAll()});
  }
  if(u==='/api/admin/iiko-sync'){if(!IK.on)return send(res,400,{error:'iiko ulanmagan'});return send(res,200,{ok:1,iiko:await IK.refresh()})}
  if(u==='/api/admin/menu'&&IK.on)return send(res,409,{error:'Menyu iiko dan olinadi. Bu yerda faqat tartibni oʻzgartirish mumkin'});
  if(u==='/api/admin/menu'&&Array.isArray(b.menu)){
    const items=b.menu.slice(0,300).map(cleanMenu).filter(m=>m.n&&m.p>0),cats=cleanCats(b.cats);
    for(const m of items)if(!cats.includes(m.c))cats.push(m.c); // kategoriyasi roʻyxatda yoʻq taom yoʻqolmasin
    db.menu=items;db.cats=cats.slice(0,30);
    try{await saveK('menu');await saveK('cats')}catch(e){return fail(res,e)}gc();return send(res,200,{ok:1,menu:db.menu,cats:db.cats});
  }
  if(u==='/api/admin/bc/send')return bcStart(b,res);
  if(u==='/api/admin/bc/cancel'){if(bc.job&&bc.job.state==='running')bc.job.cancel=true;return send(res,200,{ok:1})}
  // Payme: boʻsh qoldirilgan kalit oʻzgarmaydi
  if(u==='/api/admin/pay/keys'){
    const old=cleanPay(db.paykeys),bad=e=>send(res,400,{error:e}),t=x=>String(x??'').trim();
    if(!/^[a-f0-9]{24}$/i.test(t(b.id)))return bad('Kassa ID 24 ta belgidan iborat boʻladi (0-9, a-f). Tekshirib qayta kiriting');
    if(t(b.field)&&!/^[\w-]{1,40}$/.test(t(b.field)))return bad('Rekvizit nomi notoʻgʻri');
    for(const k of['tk','k'])if(t(b[k])&&!keyIn(b[k]))return bad('Kalit notoʻgʻri koʻchirilgan: ichida boʻsh joy yoki begona belgi bor');
    const next=cleanPay({id:t(b.id),field:t(b.field)||'order_id',tk:t(b.tk)||old.tk,k:t(b.k)||old.k,live:b.live,click:old.click,grp:old.grp});
    if(!next.live&&!next.tk)return bad('Sinov rejimi uchun TEST KEY ni kiriting');
    if(next.live&&!next.k)return bad('Ishchi rejim uchun ishchi KEY ni kiriting');
    if(next.live&&next.k===next.tk)return bad('Ishchi KEY va TEST KEY bir xil boʻlmasligi kerak');
    db.paykeys=next;
    try{await saveK('paykeys')}catch(e){db.paykeys=old;return fail(res,e)}
    PAY.reload();
    return send(res,200,{ok:1,pay:payAdm()});
  }
  // Click kabinetidagi «Протестировать» uchun 5 ta toʻlanmagan buyurtma: kassa, oshxona va statistikaga tushmaydi
  if(u==='/api/admin/pay/click-test'){
    if(!PAY.clickTest)return send(res,409,{error:'Avval Click kalitlarini saqlang. «Mijozlarga koʻrsatish» belgilanmagan boʻlsin'});
    const t=Date.now(),made=[];
    try{for(let i=0;i<5;i++){
      const o={id:++db.lastId,t,name:'SINOV',phone:'-',addr:'Click sinovi',note:'',pay:'Click',ps:'wait',k:crypto.randomBytes(16).toString('hex'),lg:'uz',tst:1,items:[],sub:5000,fee:0,km:0,total:5000,st:0,tg:null,log:[{k:'new',t}],m:{}};
      db.orders.push(o);made.push(o);await saveOrder(o);
    }}catch(e){db.orders=db.orders.filter(x=>x!==made.at(-1));return fail(res,e)}
    if(SB)sbPut('meta',{lastId:db.lastId}).catch(()=>{});
    return send(res,200,{ok:1,ids:made.map(o=>o.id),sum:5000});
  }
  // Click: boʻsh qoldirilgan maxfiy kalit oʻzgarmaydi, Payme kalitlariga tegilmaydi
  if(u==='/api/admin/pay/click-keys'){
    const old=cleanPay(db.paykeys),bad=e=>send(res,400,{error:e}),t=x=>String(x??'').trim();
    if(!clickId(b.s))return bad('SERVICE ID faqat raqamlardan iborat boʻladi');
    if(!clickId(b.m))return bad('MERCHANT ID faqat raqamlardan iborat boʻladi');
    if(t(b.k)&&!keyIn(b.k))return bad('SECRET KEY notoʻgʻri koʻchirilgan: ichida boʻsh joy yoki begona belgi bor');
    const click=cleanClick({s:b.s,m:b.m,k:t(b.k)||old.click.k,live:b.live});
    if(!click.k)return bad('SECRET KEY ni kiriting');
    db.paykeys={...old,click};
    try{await saveK('paykeys')}catch(e){db.paykeys=old;return fail(res,e)}
    PAY.reload();
    return send(res,200,{ok:1,pay:payAdm()});
  }
  // Payme toʻlovlari guruhi: yoqishdan oldin guruhga sinov xabari yuboriladi, bormasa saqlanmaydi
  if(u==='/api/admin/pay/group'){
    const old=cleanPay(db.paykeys),raw=String(b.c??'').trim(),c=groupId(raw),on=!!b.on;
    if((raw||on)&&!c)return send(res,400,{error:'Guruh ID si notoʻgʻri. Masalan: -1001234567890'});
    if(on){
      if(!E.BOT_TOKEN)return send(res,409,{error:'BOT_TOKEN berilmagan'});
      try{await tgCall('sendMessage',{chat_id:c,text:'🔔 Bot orqali Payme toʻlovlari haqidagi xabarlar shu guruhga ulandi.'})}
      catch(e){return send(res,409,{error:'Guruhga xabar bormadi: '+e.message+'. Avval botni guruhga qoʻshing'})}
    }
    const keep=old.grp.on&&old.grp.c===c;
    db.paykeys={...cleanPay(db.paykeys),grp:{c,on:on?1:0,t:keep?old.grp.t:Date.now()}};
    try{await saveK('paykeys')}catch(e){db.paykeys=old;return fail(res,e)}
    return send(res,200,{ok:1,pay:payAdm()});
  }
  if(u==='/api/admin/pay/test'){
    if(!PAY.on.payme||!PAY.test)return send(res,409,{error:'Avval TEST KEY bilan sinov rejimini saqlang'});
    const t=Date.now(),o={id:++db.lastId,t,name:'SINOV',phone:'-',addr:'Payme sinovi',note:'',pay:'Payme',ps:'wait',k:crypto.randomBytes(16).toString('hex'),lg:'uz',tst:1,items:[],sub:5000,fee:0,km:0,total:5000,st:0,tg:null,log:[{k:'new',t}],m:{}};
    db.orders.push(o);
    if(SB)sbPut('meta',{lastId:db.lastId}).catch(()=>{});
    try{await saveOrder(o)}catch(e){db.orders=db.orders.filter(x=>x!==o);return fail(res,e)}
    return send(res,200,{ok:1,id:o.id,sum:o.total,tiyin:o.total*100,field:db.paykeys.field||'order_id',link:PAY.links(o).payme});
  }
  if(u==='/api/admin/settings'&&b.settings&&typeof b.settings==='object'){
    const next={...cfgFull(),...b.settings};
    if(+next.svcOn&&!uuidIn(next.svcId))return send(res,400,{error:'Yetkazish xizmatini avtomatik qoʻshish uchun iiko dagi xizmat ID sini toʻgʻri kiriting'});
    const sb=ST.parse(next.strFix).bad;if(sb.length)return send(res,400,{error:'Koʻcha nomi qatori notoʻgʻri: «'+cl(sb[0],80)+'». Bunday yozing: Shinam: Chorvador = Tadbirkor'});
    if(!hours.valid(next))return send(res,400,{error:'Ochilish va yopilish vaqtlarini HH:MM formatida, bir-biridan farqli kiriting.'});
    const prev=db.settings;
    db.settings=cleanSettings(next);
    try{await saveK('settings')}catch(e){db.settings=prev;return fail(res,e)}
    return send(res,200,{ok:1,settings:cfgFull(),ordering:hours.availability(cfgFull()),ymap:!!cfgPub().yandexKey})
  }
  if(u==='/api/admin/slides'&&Array.isArray(b.slides)){db.slides=b.slides.slice(0,20).map(cleanSlide).filter(s=>s.h);try{await saveK('slides')}catch(e){return fail(res,e)}gc();return send(res,200,{ok:1,slides:db.slides})}
  if(u==='/api/admin/about'&&b.about&&typeof b.about==='object'){db.about=cleanAbout(b.about);try{await saveK('about')}catch(e){return fail(res,e)}gc();return send(res,200,{ok:1,about:db.about})}
  if(u==='/api/admin/gallery'&&Array.isArray(b.gallery)){db.gallery=b.gallery.slice(0,60).map(cleanGal).filter(g=>g.img);try{await saveK('gallery')}catch(e){return fail(res,e)}gc();return send(res,200,{ok:1,gallery:db.gallery})}
  if(u==='/api/admin/upload'){
    const m=/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(b.data||'');if(!m)return send(res,400,{error:'Rasm formati notoʻgʻri (JPG boʻlishi kerak)'});
    const buf=Buffer.from(m[1],'base64');if(buf.length>4e6)return send(res,413,{error:'Rasm juda katta'});
    if(!(buf[0]===0xff&&buf[1]===0xd8&&buf[2]===0xff))return send(res,400,{error:'Bu rasm fayli emas'});
    const f=crypto.randomBytes(8).toString('hex')+'.jpg';
    try{if(SB)return send(res,200,{url:await sbUpload(f,buf)});fs.writeFileSync(path.join(UP,f),buf);return send(res,200,{url:'/img/'+f})}catch(e){return fail(res,e)}
  }
  if(u==='/api/admin/ytest'){
    const c=cfgFull(),gk=yKey(c),jk=c.yandexKey||cl(E.YANDEX_MAPS_KEY,80).replace(/[^\w-]/g,'');
    const chk=async url=>{try{const r=await fetch(url,{signal:AbortSignal.timeout(7000),headers:{'user-agent':UA,...yh(url)}}),t=await r.text();return{ok:r.ok,status:r.status,msg:r.ok?'':t.slice(0,160)}}catch(e){return{ok:false,status:0,msg:e.message}}};
    const no={ok:false,status:0,msg:'Kalit kiritilmagan'};
    return send(res,200,{geo:gk?await chk(YGEO+'?'+new URLSearchParams({apikey:gk,geocode:'Poytug',format:'json',results:'1'})):no,js:jk?await chk('https://api-maps.yandex.ru/v3/?'+new URLSearchParams({apikey:jk,lang:'ru_RU'})):no,map:MAPERR,rev:await revgeo(c.lat,c.lng,c,1).catch(()=>''),revsrc:LREV,revlog:RLOG,yerr:YST.e,build:BUILD,info:MAPINFO,gps:MAPGPS});
  }
  if(u==='/api/admin/quote'){try{return send(res,200,await quote(b,true))}catch(e){return send(res,400,{error:e.message})}}
  if(u==='/api/admin/telegram-test'){
    if(!tgOn())return send(res,200,{ok:false,error:'BOT_TOKEN yoki CHAT_ID berilmagan. .env faylini tekshiring.'});
    try{
      const me=await tgCall('getMe'),chats=[];
      await tgCall('sendMessage',{chat_id:CH_A,text:'✅ Marakand: test xabar. Admin chati ulangan.'});chats.push('Admin chati: ishlayapti');
      if(CH_C){try{await tgCall('sendMessage',{chat_id:CH_C,text:'✅ Marakand: test xabar. Kuryerlar chati ulangan.'});chats.push('Kuryerlar chati: ishlayapti')}catch(e){chats.push('Kuryerlar chati: xato ('+e.message+')')}}
      return send(res,200,{ok:true,bot:'@'+me.username,chats});
    }catch(e){return send(res,200,{ok:false,error:e.message})}
  }
  send(res,404,{error:'Topilmadi'});
}catch(e){console.error(e);try{send(res,500,{error:'Server xatosi'})}catch{}}});
async function boot(){
  if(SB){
    let rows;
    try{rows=await sbAll()}catch(e){console.error('Supabase bilan ulanib boʻlmadi: '+e.message+'\nAgar "kv" jadvali yoʻq boʻlsa, supabase.sql ni Supabase SQL Editor da ishga tushiring.');process.exit(1)}
    const g=k=>{const r=rows.find(x=>x.key===k);return r&&Array.isArray(r.value)?r.value:null};
    for(const k of['menu','slides','gallery']){const v=g(k);if(v)db[k]=v;else await saveK(k).catch(e=>console.error('Boshlangʻich maʼlumotni yozib boʻlmadi:',e.message))}
    {const r=rows.find(x=>x.key==='about');if(r&&r.value&&typeof r.value==='object'&&!Array.isArray(r.value))db.about=cleanAbout(r.value);else await saveK('about').catch(e=>console.error('Boshlangʻich maʼlumotni yozib boʻlmadi:',e.message))}
    {const r=rows.find(x=>x.key==='ord');if(r&&r.value&&typeof r.value==='object')db.ord={ids:Array.isArray(r.value.ids)?r.value.ids:[],cats:Array.isArray(r.value.cats)?r.value.cats:[]}}
    {const v=g('cats');if(v)db.cats=cleanCats(v);else{db.cats=cleanCats(db.menu.map(m=>m.c));await saveK('cats').catch(e=>console.error('Boshlangʻich maʼlumotni yozib boʻlmadi:',e.message))}}
    {const r=rows.find(x=>x.key==='settings');if(r&&r.value&&typeof r.value==='object'&&!Array.isArray(r.value))db.settings=cleanSettings(r.value)}
    {const r=rows.find(x=>x.key==='paykeys');if(r)db.paykeys=cleanPay(r.value)}
    for(const r of rows)if(/^inbox:\d+$/.test(r.key))db.inboxes[r.key.slice(6)]=r.value;
    for(const r of rows)if(String(r.key).startsWith('user:')&&r.value&&r.value.id)db.users[r.value.id]=r.value;
    {const r=rows.find(x=>x.key==='stats');if(r&&r.value&&typeof r.value==='object'&&!Array.isArray(r.value))db.stats=r.value}
    db.orders=rows.filter(x=>String(x.key).startsWith('order:')).map(x=>x.value).sort((a,b)=>a.id-b.id);
    const mt=rows.find(x=>x.key==='meta');db.lastId=Math.max(1000,(mt&&mt.value&&+mt.value.lastId)||0);
    await sbFetch(`${SB.u}/storage/v1/bucket`,{method:'POST',headers:sbh({'content-type':'application/json'}),body:JSON.stringify({id:SB.b,name:SB.b,public:true})},1).catch(()=>{});
    setInterval(()=>sbFetch(`${SB.u}/rest/v1/kv?select=key&limit=1`,{headers:sbh()}).catch(e=>console.error('Supabase keep-alive:',e.message)),6*36e5);
  }else{try{const d=JSON.parse(fs.readFileSync(DB,'utf8'));for(const k of['menu','slides','gallery'])if(Array.isArray(d[k]))db[k]=d[k];if(d.ord&&typeof d.ord==='object')db.ord={ids:Array.isArray(d.ord.ids)?d.ord.ids:[],cats:Array.isArray(d.ord.cats)?d.ord.cats:[]};if(d.about&&typeof d.about==='object')db.about=cleanAbout(d.about);db.cats=cleanCats(Array.isArray(d.cats)?d.cats:db.menu.map(m=>m.c));if(d.settings&&typeof d.settings==='object')db.settings=cleanSettings(d.settings);db.paykeys=cleanPay(d.paykeys);if(d.inboxes)db.inboxes=d.inboxes;if(d.users&&typeof d.users==='object'&&!Array.isArray(d.users))db.users=d.users;if(d.stats&&typeof d.stats==='object'&&!Array.isArray(d.stats))db.stats=d.stats;if(Array.isArray(d.orders))db.orders=d.orders;db.lastId=Math.max(1000,+d.lastId||0)}catch{}gc()}
  for(const m of db.menu)if(!db.cats.includes(m.c))db.cats.push(m.c);
  db.lastId=Math.max(db.lastId,...db.orders.map(o=>+o.id||0),1000);db.orders.forEach(o=>{if(o.st>=3&&!o.done)o.done=Date.now()});
  await purge();setInterval(()=>purge().catch(()=>{}),36e5).unref();
  // Render bepul rejasi 15 daqiqa soʻrovsiz qolsa uxlab qoladi: har 10 daqiqada oʻz manzilimizga soʻrov yuboramiz
  if(/^https:\/\//.test(E.RENDER_EXTERNAL_URL||''))setInterval(()=>fetch(E.RENDER_EXTERNAL_URL.replace(/\/+$/,'')+'/healthz',{signal:AbortSignal.timeout(15000)}).catch(()=>{}),10*6e4).unref();
  // Supabase bepul loyihasi 1 hafta harakatsiz qolsa pauza boʻladi: kuniga ikki marta yengil soʻrov yuboramiz
  if(SB)setInterval(()=>sbFetch(`${SB.u}/rest/v1/kv?select=key&limit=1`,{headers:sbh()},1).catch(()=>{}),12*36e5).unref();
  PAY.reload();
  await payExpire();setInterval(()=>payExpire().catch(e=>console.error('Toʻlov muddati:',e.message)),6e4).unref();
  setInterval(()=>ORDN.retry().catch(e=>console.error('Buyurtmani guruhga qayta yuborish:',e.message)),2000).unref();
  setInterval(()=>PAYG.retry().catch(e=>console.error('Payme guruhi:',e.message)),6e4).unref();
  void payRecover().catch(e=>console.error('Toʻlangan buyurtmani davom ettirish xatosi:',e.message));
  IK.start().catch(e=>console.error('iiko ishga tushmadi:',e.message));
  server.listen(PORT,()=>{console.log('Marakand: http://localhost:'+PORT,'| admin:',AP,'| maʼlumot:',SB?'Supabase':'mahalliy fayl');if(!PASS)console.warn('DIQQAT: ADMIN_PASSWORD berilmagan, admin kirish ishlamaydi');else if(PASS.length<10)console.warn('DIQQAT: ADMIN_PASSWORD juda qisqa (kamida 10 belgi boʻlsin)');if(IK.on)console.log('iiko: yoqilgan (menyu va stop-list iiko dan olinadi)');else console.warn('Eslatma: IIKO_* berilmagan, menyu admin paneldagi maʼlumotdan olinadi');if(!E.SECRET)console.warn('DIQQAT: SECRET berilmagan. Server qayta yonganda admin qayta kirishi kerak boʻladi');if(!tgOn())console.warn('Eslatma: BOT_TOKEN/CHAT_ID yoʻq, buyurtmalar Telegramga yuborilmaydi');else{if(!CH_C)console.warn('Eslatma: COURIER_CHAT_ID yoʻq, kuryerlar chati ishlatilmaydi');if(!WA)console.warn('Eslatma: PUBLIC_URL (https) yoʻq: bot polling rejimida ishlaydi va Mini App tugmasi oʻrnatilmaydi. Mahalliy sinov uchun alohida test bot tokenidan foydalaning, chunki polling ishlayotgan serverning webhookini oʻchiradi')}tgStart()});
}
boot();
