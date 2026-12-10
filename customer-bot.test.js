const test=require('node:test');
const assert=require('node:assert/strict');
const {createCustomerBot}=require('./customer-bot');
function fixture(){
  const replies=[],id=5,db={inboxes:{}};
  const bot=createCustomerBot({db,url:'https://example.org',customer:async()=>{},persist:async()=>{},queue:(key,action)=>action(),call:async(method,payload)=>replies.push({method,...payload})});
  const chat={type:'private',id},from={id};
  const callback=data=>bot.handle({callback_query:{from,data,message:{chat,message_id:3}}});
  const msg=(text,message_id=1)=>bot.handle({message:{chat,from,text,message_id}});
  return {replies,db,id,callback,msg};
}
test('Orders button launches the authenticated Mini App directly in either language',async()=>{
  const {replies,callback,msg}=fixture();
  await msg('/start');
  const rows=()=>replies.at(-1).reply_markup.inline_keyboard;
  assert.deepEqual(rows()[1][0],{text:'Buyurtmalarim',web_app:{url:'https://example.org/?open=orders'}});
  await callback('lang|ru');
  assert.equal(rows()[1][0].text,'Мои заказы');
  assert.equal(replies.at(-1).method,'editMessageText');
});
test('Feedback requires an explicit opening and expires exactly two hours after the tap',async t=>{
  const {db,id,callback,msg,replies}=fixture();
  const start=1893456000000;
  t.mock.method(Date,'now',()=>start);
  await msg('before');assert.equal(db.inboxes[id],undefined);
  await callback('feedback');assert.equal(replies.at(-1).text,'Fikringizni yozing.');
  Date.now.mock.mockImplementation(()=>start+7200000-1);
  await msg('inside',2);
  Date.now.mock.mockImplementation(()=>start+7200000);
  await msg('outside',3);
  assert.deepEqual(db.inboxes[id].messages.map(m=>m.text),['inside']);
  await callback('feedback');await msg('new feedback',4);
  assert.equal(db.inboxes[id].messages.length,2);
});
