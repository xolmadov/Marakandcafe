const test=require('node:test'),a=require('node:assert');
const {bcButtons,shareUrl}=require('./broadcast-buttons');
test('faqat menyu: avvalgidek bitta tugma',()=>a.deepEqual(bcButtons({menu:true,wa:'https://x',share:''}),[[{text:'Menyuni ochish',web_app:{url:'https://x'}}]]));
test('taklif tugmasi menyu ostida, shaxsiy havola bilan',()=>{
  const s=shareUrl('https://t.me/bot?start=d1a',20),k=bcButtons({menu:true,wa:'https://x',share:s});
  a.equal(k.length,2);a.equal(new URL(k[1][0].url).searchParams.get('url'),'https://t.me/bot?start=d1a');
  a.match(new URL(s).searchParams.get('text'),/20% chegirma/)});
test('havola boʻlmasa tugma yoʻq',()=>{a.equal(shareUrl('',20),'');a.deepEqual(bcButtons({menu:false,wa:'https://x',share:''}),[])});
