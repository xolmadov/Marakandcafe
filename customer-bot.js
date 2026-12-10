const labels = {
  uz: ['🍽 Menyu', '🧾 Buyurtmalarim', '🌐 Tilni oʻzgartirish', '💬 Fikr-mulohaza'],
  ru: ['🍽 Меню', '🧾 Мои заказы', '🌐 Сменить язык', '💬 Обратная связь']
};
const statuses = {
  uz: ['Yangi','Qabul qilindi','Yoʻlda','Yetkazildi','Bekor qilindi'],
  ru: ['Новый','Принят','В пути','Доставлен','Отменён']
};
function createCustomerBot({db, call, url, queue, persist, customer, stage}) {
  function state(id) {
    return db.inboxes[id] || {lang:'uz', read:0, messages:[]};
  }
  async function save(id,next) {
    await persist(id,next);
    db.inboxes[id]=next;
  }
  function keyboard(lang) {
    const [menu,orders,language,feedback]=labels[lang];
    return {resize_keyboard:true,is_persistent:true,keyboard:[
      [{text:menu,style:'primary'},{text:orders}],
      [{text:feedback},{text:language}]
    ]};
  }
  function orders(id,page,lang) {
    const ru=lang==='ru';
    const list=db.orders.filter(o=>o.uid===id).slice().reverse();
    const last=Math.max(0,Math.ceil(list.length/5)-1);
    page=Math.min(page,last);
    const parts=[labels[lang][1]];
    for(const o of list.slice(page*5,page*5+5)){
      let status=statuses[lang][o.st];
      if(o.st===1 && stage(o)>1) status=stage(o)===2?(ru?'Готовится':'Tayyorlanmoqda'):(ru?'Готов':'Tayyor');
      parts.push('#'+o.id+' · '+status+'\n'+o.items.slice(0,3).map(i=>i.n+' × '+i.q).join(', ').slice(0,200)+'\n'+Number(o.total).toLocaleString('ru-RU')+(ru?' сум':' soʻm'));
    }
    if(!list.length)parts.push(ru?'У вас пока нет заказов.':'Hozircha buyurtmangiz yoʻq.');
    const nav=[];
    if(page>0)nav.push({text:'‹',callback_data:'history|'+(page-1)});
    if(page<last)nav.push({text:'›',callback_data:'history|'+(page+1)});
    const rows=nav.length?[nav]:[];
    if(url)rows.push([{text:ru?'Открыть историю':'Tarixni ochish',web_app:{url:url+'/?open=orders'}}]);
    return {text:parts.join('\n\n'),reply_markup:{inline_keyboard:rows}};
  }
  async function handle(update) {
    const cb=update.callback_query,m=cb?cb.message:update.message;
    const from=cb?cb.from:m?.from;
    if(!from||m?.chat?.type!=='private'||m.chat.id!==from.id)return false;
    if(cb&&!/^(?:lang\|(uz|ru)|history\|\d{1,8})$/.test(cb.data||''))return false;
    const id=from.id;
    await queue('customer:'+id,async()=>{
      await customer(from);
      let s=state(id),lang=s.lang;
      const say=(text,markup=keyboard(lang))=>call('sendMessage',{chat_id:id,text,reply_markup:markup});
      if(cb){
        await call('answerCallbackQuery',{callback_query_id:cb.id}).catch(()=>{});
        const [kind,value]=cb.data.split('|');
        if(kind==='history'){
          try{await call('editMessageText',{chat_id:id,message_id:m.message_id,...orders(id,+value,lang)})}
          catch(e){if(!String(e.message).includes('not modified'))throw e}
        }else{
          lang=value;
          await save(id,{...s,lang});
          if(url)await call('setChatMenuButton',{chat_id:id,menu_button:{type:'web_app',text:lang==='ru'?'Меню':'Menyu',web_app:{url}}}).catch(()=>{});
          await say(lang==='ru'?'Выбран русский язык.':'Oʻzbek tili tanlandi.');
        }
        return;
      }
      const ru=lang==='ru',text=m.text?.trim()||'';
      const [menu,history,language,feedback]=[0,1,2,3].map(index=>Object.values(labels).some(row=>row[index]===text));
      if(/^\/start(?:@\w+)?(?:\s|$)/.test(text)){
        return say(ru?'Добро пожаловать в Marakand Cafe! Выберите раздел.':'Marakand Cafe’ga xush kelibsiz! Kerakli boʻlimni tanlang.');
      }
      if(menu){
        if(!url)return say(ru?'Меню временно недоступно.':'Menyu vaqtincha ochilmayapti.');
        return say(ru?'Меню Marakand Cafe':'Marakand Cafe menyusi',{inline_keyboard:[[{text:ru?'Открыть меню':'Menyuni ochish',style:'primary',web_app:{url}}]]});
      }
      if(history)return call('sendMessage',{chat_id:id,...orders(id,0,lang)});
      if(language)return say('Tilni tanlang / Выберите язык',{inline_keyboard:[[{text:'🇺🇿 Oʻzbekcha',callback_data:'lang|uz'},{text:'🇷🇺 Русский',callback_data:'lang|ru'}]]});
      if(feedback)return say(ru?'Напишите сообщение администратору кафе. Ответ придёт в этот чат.':'Kafe administratoriga xabaringizni yozing. Javob shu chatga keladi.');
      if(!text)return say(ru?'Отправьте сообщение текстом.':'Xabaringizni matn shaklida yuboring.');
      if(text.startsWith('/'))return say(ru?'Выберите раздел в меню.':'Menyudan boʻlimni tanlang.');
      if(s.messages.some(item=>item.key==='tg:'+m.message_id))return;
      const message={key:'tg:'+m.message_id,out:false,text,time:Date.now()};
      await save(id,{...s,messages:[...s.messages,message]});
      await say(ru?'Сообщение передано администратору.':'Xabaringiz administratorga yetkazildi.');
    });
    return true;
  }
  function summary(id){
    const s=state(id),last=s.messages.at(-1);
    return {unread:s.messages.slice(s.read).filter(item=>!item.out).length,preview:last?.text.slice(0,100)||'',last:last?.time||0};
  }
  async function conversation(id,read){
    return queue('customer:'+id,async()=>{
      const s=state(id);
      if(read&&s.read<s.messages.length)await save(id,{...s,read:s.messages.length});
      return {messages:s.messages,unread:summary(id).unread};
    });
  }
  async function sendTo(id,text,key){
    return queue('customer:'+id,async()=>{
      const s=state(id),prior=s.messages.find(m=>m.key===key);
      if(prior?.status==='sent')return;
      if(prior&&prior.status!=='failed')throw Error('Oldingi urinish tasdiqlanmadi. Suhbatdagi holatni tekshiring.');
      const message={key,out:true,text,time:Date.now(),status:'pending'};
      const messages=prior?s.messages.map(item=>item===prior?message:item):[...s.messages,message];
      await save(id,{...s,messages});
      try{await call('sendMessage',{chat_id:id,text,reply_markup:keyboard(s.lang)})}
      catch(e){
        const status=e.telegramRejected?'failed':'unknown';
        await save(id,{...s,messages:messages.map(item=>item===message?{...message,status}:item)});
        throw Error(status==='failed'?'Telegram xabarni qabul qilmadi. Mijoz botni ishga tushirganini tekshiring.':'Telegramdan javob kelmadi. Yetkazish holati nomaʼlum.');
      }
      await save(id,{...s,messages:messages.map(item=>item===message?{...message,status:'sent'}:item)});
    });
  }
  return {handle,summary,conversation,sendTo,state};
}
module.exports={createCustomerBot};
