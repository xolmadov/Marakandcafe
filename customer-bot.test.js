const test=require('node:test');
const assert=require('node:assert/strict');
const {createCustomerBot}=require('./customer-bot');
test('History belongs to the sender and pagination follows the selected language',async()=>{
  const replies=[],id=5;
  const db={inboxes:{},orders:Array.from({length:7},(_,i)=>({id:100+i,uid:i===6?9:id,st:1,total:8000,items:[{n:'Osh',q:1}]}))};
  const bot=createCustomerBot({db,url:'https://example.org',customer:async()=>{},persist:async()=>{},queue:(key,action)=>action(),stage:()=>2,call:async(method,payload)=>replies.push(payload)});
  const chat={type:'private',id},from={id};
  const callback=data=>bot.handle({callback_query:{from,data,message:{chat,message_id:3}}});
  await callback('lang|ru');
  await bot.handle({message:{chat,from,text:'🧾 Мои заказы'}});
  assert.match(replies.at(-1).text,/#105 · Готовится/);
  assert.doesNotMatch(replies.at(-1).text,/#106|#100/);
  await callback('history|1');
  assert.match(replies.at(-1).text,/#100/);
  assert.doesNotMatch(replies.at(-1).text,/#101/);
  await callback('lang|uz');
  assert.equal(db.inboxes[id].lang,'uz');
});
