const test=require('node:test');
const assert=require('node:assert/strict');
const {keyboardLink,keyboardUser}=require('./keyboard-link');
const {createCustomerBot}=require('./customer-bot');
function fixture(first_name){
  const replies=[],id=5,db={inboxes:{}};
  const bot=createCustomerBot({db,url:'https://example.org',launchUrl:(id,page)=>keyboardLink('https://example.org',page,id,'test'),customer:async()=>{},persist:async()=>{},queue:(key,action)=>action(),call:async(method,payload)=>replies.push({method,...payload})});
  const chat={type:'private',id},from={id,first_name};
  const callback=data=>bot.handle({callback_query:{from,data,message:{chat,message_id:3}}});
  const msg=(text,message_id=1)=>bot.handle({message:{chat,from,text,message_id}});
  return {replies,db,id,callback,msg};
}
test('Orders button launches the authenticated Mini App directly in either language',async()=>{
  const {replies,callback,msg}=fixture();
  await msg('/start');
  const rows=()=>replies.at(-1).reply_markup.keyboard;
  assert.deepEqual(rows().flat().map(b=>b.text),['Menyuni ochish','Til','Buyurtmalarim','Fikr-mulohaza']);
  assert.equal(replies.at(-1).reply_markup.one_time_keyboard,false);
  const orders=new URL(rows()[2][0].web_app.url);
  assert.equal(orders.searchParams.get('open'),'orders');
  assert.equal(orders.searchParams.get('lang'),'uz');
  const token=new URLSearchParams(orders.hash.slice(1)).get('launch');
  assert.equal(keyboardUser(token,'test'),5);
  assert.equal(keyboardUser(token.replace(/^5/, '6'),'test'),null);
  assert.equal(keyboardUser(token,'test',Date.now()+31*86400000),null);
  await msg('Til');
  assert.equal(replies.at(-1).reply_markup.inline_keyboard[0].length,2);
  await callback('lang|ru');
  assert.equal(rows()[2][0].text,'Мои заказы');
  assert.equal(new URL(rows()[2][0].web_app.url).searchParams.get('lang'),'ru');
  await msg('Обратная связь');
  assert.equal(replies.at(-1).text,'Напишите ваш отзыв.');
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

test('Start greets the Telegram user in a single quote in the selected language',async()=>{
  const name='HMT <&> 🌿', {replies,msg,callback}=fixture(name);
  await msg('/start');
  assert.equal(replies.length,1);
  const welcome=replies[0];
  assert.equal(welcome.text,'Assalomu alaykum, '+name+'! Marakand Cafe botiga xush kelibsiz!');
  assert.deepEqual(welcome.entities,[{type:'blockquote',offset:0,length:welcome.text.length}]);
  assert.ok(welcome.reply_markup.keyboard);
  await callback('lang|ru');
  await msg('/start');
  assert.equal(replies.at(-1).text,'Здравствуйте, '+name+'! Добро пожаловать в бот Marakand Cafe!');
});
