const labels = {
  uz: ['🍽 Menyu', '🧾 Buyurtmalarim', '🌐 Tilni oʻzgartirish', '💬 Fikr-mulohaza'],
  ru: ['🍽 Меню', '🧾 Мои заказы', '🌐 Сменить язык', '💬 Обратная связь']
};
const feedbackDuration = 2 * 60 * 60 * 1000;
function createCustomerBot({db, call, url, queue, persist, customer, stage}) {
  function state(id) {
    return db.inboxes[id] || {lang:'uz', read:0, messages:[]};
  }
  async function save(id,next) {
    await persist(id,next);
    db.inboxes[id]=next;
  }
  function keyboard(lang) {
    const ru=lang==='ru';
    const rows=[];
    if(url){
      rows.push([{text:ru?'Открыть меню':'Menyuni ochish',web_app:{url}}]);
      rows.push([{text:ru?'Мои заказы':'Buyurtmalarim',web_app:{url:url+'/?open=orders'}}]);
    }
    rows.push([{text:ru?'Обратная связь':'Fikr-mulohaza',callback_data:'feedback'},
      {text:ru?'Язык':'Til',callback_data:'language'}]);
    return {inline_keyboard:rows};
  }
  async function handle(update) {
    const cb=update.callback_query,m=cb?cb.message:update.message;
    const from=cb?cb.from:m?.from;
    if(!from||m?.chat?.type!=='private'||m.chat.id!==from.id)return false;
    if(cb&&!/^(?:lang\|(uz|ru)|history\|\d{1,8}|feedback|language)$/.test(cb.data||''))return false;
    const id=from.id;
    await queue('customer:'+id,async()=>{
      await customer(from);
      let s=state(id),lang=s.lang;
      const say=(text,markup=keyboard(lang))=>call('sendMessage',{chat_id:id,text,reply_markup:markup});
      const ru=lang==='ru',text=m.text?.trim()||'';
      const chooseLanguage=()=>say('Til / Язык',{inline_keyboard:[[{text:'Oʻzbekcha',callback_data:'lang|uz'},{text:'Русский',callback_data:'lang|ru'}]]});
      async function openFeedback(){
        const opened=Date.now();
        await save(id,{...s,feedbackFrom:opened,feedbackUntil:opened+feedbackDuration});
        return say(ru?'Напишите ваш отзыв.':'Fikringizni yozing.');
      }
      if(cb){
        await call('answerCallbackQuery',{callback_query_id:cb.id}).catch(()=>{});
        if(cb.data==='feedback')return openFeedback();
        if(cb.data==='language')return chooseLanguage();
        const [kind,value]=cb.data.split('|');
        if(kind==='lang'){
          lang=value;
          await save(id,{...s,lang});
          if(url)await call('setChatMenuButton',{chat_id:id,menu_button:{type:'web_app',text:lang==='ru'?'Меню':'Menyu',web_app:{url}}}).catch(()=>{});
        }
        return call('editMessageText',{chat_id:id,message_id:m.message_id,text:'Marakand Cafe',reply_markup:keyboard(lang)})
          .catch(e=>{if(!String(e.message).includes('not modified'))throw e});
      }
      const [menu,history,language,feedback]=[0,1,2,3].map(index=>Object.values(labels).some(row=>row[index]===text));
      if(/^\/start(?:@\w+)?(?:\s|$)/.test(text)||menu||history){
        if(!s.inlineMenu){
          await say(ru?'Добро пожаловать!':'Xush kelibsiz!',{remove_keyboard:true});
          await save(id,{...s,inlineMenu:true});
        }
        return say('Marakand Cafe');
      }
      if(language)return chooseLanguage();
      if(feedback)return openFeedback();
      const sentAt=m.date?m.date*1000:Date.now();
      if(!s.feedbackUntil||Date.now()>=s.feedbackUntil||sentAt<Math.floor(s.feedbackFrom/1000)*1000||sentAt>=s.feedbackUntil)
        return say(ru?'Для сообщения нажмите «Обратная связь».':'Yozish uchun «Fikr-mulohaza»ni bosing.');
      if(!text)return say(ru?'Отправьте сообщение текстом.':'Xabaringizni matn shaklida yuboring.');
      if(text.startsWith('/'))return say(ru?'Выберите раздел в меню.':'Menyudan boʻlimni tanlang.');
      if(s.messages.some(item=>item.key==='tg:'+m.message_id))return;
      const message={key:'tg:'+m.message_id,out:false,text,time:Date.now()};
      await save(id,{...s,messages:[...s.messages,message]});
      await say(ru?'Получено.':'Qabul qilindi.');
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
