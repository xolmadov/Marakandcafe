const labels = {
  uz: ['🍽 Menyu', '🧾 Buyurtmalarim', '🌐 Tilni oʻzgartirish', '💬 Fikr-mulohaza'],
  ru: ['🍽 Меню', '🧾 Мои заказы', '🌐 Сменить язык', '💬 Обратная связь']
};
const feedbackDuration = 2 * 60 * 60 * 1000;
function createCustomerBot({db, call, url, queue, persist, customer, launchUrl, cashback}) {
  function state(id) {
    return db.inboxes[id] || {lang:'uz', read:0, messages:[]};
  }
  async function save(id,next) {
    await persist(id,next);
    db.inboxes[id]=next;
  }
  function keyboard(lang,id) {
    const ru=lang==='ru';
    function appButton(text,page){
      if(!url)return {text};
      const link=new URL(launchUrl(id,page));
      link.searchParams.set('lang',lang);
      return {text,web_app:{url:link.href}};
    }
    return {resize_keyboard:true,one_time_keyboard:false,keyboard:[
      [appButton(ru?'Открыть меню':'Menyuni ochish','menu')],
      [{text:ru?'Язык':'Til'}],
      [appButton(ru?'Мои заказы':'Buyurtmalarim','orders')],
      [{text:ru?'Обратная связь':'Fikr-mulohaza'}],
      ...(cashback?.on(id)?[[{text:ru?'💰 Кешбэк и друзья':'💰 Keshbek va doʻstlar'}]]:[])
    ]};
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
      const say=(text,markup=keyboard(lang,id))=>call('sendMessage',{chat_id:id,text,reply_markup:markup});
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
          if(url)await call('setChatMenuButton',{chat_id:id,menu_button:{type:'web_app',text:lang==='ru'?'Меню':'Menyu',web_app:{url:url+'/?lang='+lang}}}).catch(()=>{});
        }
        await call('editMessageReplyMarkup',{chat_id:id,message_id:m.message_id,reply_markup:{inline_keyboard:[]}}).catch(()=>{});
        return say(kind==='lang'?(lang==='ru'?'Выбран русский язык.':'Oʻzbek tili tanlandi.'):'Marakand Cafe');
      }
      const [menu,history,language,feedback]=[0,1,2,3].map(index=>Object.values(labels).some(row=>row[index]===text));
      const n=v=>v.toLocaleString('ru-RU');
      if(/^\/start(?:@\w+)?(?:\s|$)/.test(text)){
        const by=cashback?.bind(id,text.split(/\s+/)[1]),gift=cashback?.info(id)?.first;
        const name=from.first_name?.trim()||from.username?.trim();
        const hello=ru?'Здравствуйте':'Assalomu alaykum';
        const welcome=ru?'Добро пожаловать в бот Marakand Cafe!':'Marakand Cafe botiga xush kelibsiz!';
        const greeting=hello+(name?', '+name:'')+'! '+welcome;
        return call('sendMessage',{chat_id:id,text:greeting,
          entities:[{type:'blockquote',offset:0,length:greeting.length}],
          reply_markup:keyboard(lang,id)}).then(async sent=>{
            if(by)await say(ru?`Вас пригласил(а) ${by.fn||'друг'}. ${gift?`На первый заказ у вас скидка ${gift}%. `:''}С каждого заказа копится кешбэк.`:`Sizni ${by.fn||'doʻstingiz'} taklif qildi. ${gift?`Birinchi buyurtmangizga ${gift}% chegirma bor. `:''}Har bir buyurtmadan keshbek yigʻiladi.`);
            return sent;
          });
      }
      if(['💰 Keshbek va doʻstlar','💰 Кешбэк и друзья'].includes(text)){
        const c=cashback?.info(id);
        if(!c)return say(ru?'Кешбэк сейчас не действует.':'Keshbek hozir ishlamayapti.');
        const share=ru?`Заказывай из Marakand в Telegram${c.first?`: на первый заказ скидка ${c.first}%`:', с каждого заказа копится кешбэк'}`:`Marakand taomlariga shu botdan buyurtma bering${c.first?`: birinchi buyurtmangizga ${c.first}% chegirma`:', har bir buyurtmadan keshbek yigʻiladi'}`;
        return say(ru
          ?`💰 Ваш баланс: ${n(c.b)} сум\n\nС первых ${c.lim} заказов возвращаем ${c.p1}%, дальше ${c.p2}%. Накопленное можно потратить при заказе.\n\n👥 Пригласите друга: ${c.rl===1?'с его первого заказа':`с каждого из его первых ${c.rl} заказов`} вам ${c.ref}% (если он закажет на 80 000 сум, вам ${n(c.ex)} сум).\nДрузей с заказом: ${c.rn}, получено от них: ${n(c.rs)} сум\n\nВаша ссылка:\n${c.link}`
          :`💰 Balansingiz: ${n(c.b)} soʻm\n\nDastlabki ${c.lim} ta buyurtmadan ${c.p1}%, keyingilaridan ${c.p2}% qaytadi. Yigʻilgan keshbekni buyurtma berishda ishlatasiz.\n\n👥 Doʻstingizni taklif qiling: ${c.rl===1?'uning birinchi buyurtmasidan':`uning dastlabki ${c.rl} ta buyurtmasining har biridan`} sizga ${c.ref}% (80 000 soʻmlik buyurtma qilsa, ${n(c.ex)} soʻm).\nBuyurtma bergan doʻstlar: ${c.rn}, ulardan yigʻildi: ${n(c.rs)} soʻm\n\nHavolangiz:\n${c.link}`,
          c.link?{inline_keyboard:[[{text:ru?'Отправить другу':'Doʻstga yuborish',url:'https://t.me/share/url?url='+encodeURIComponent(c.link)+'&text='+encodeURIComponent(share)}]]}:undefined);
      }
      if(menu||history||['Menyuni ochish','Открыть меню','Buyurtmalarim','Мои заказы'].includes(text)){
        return say('Marakand Cafe');
      }
      if(language||text==='Til'||text==='Язык')return chooseLanguage();
      if(feedback||text==='Fikr-mulohaza'||text==='Обратная связь')return openFeedback();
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
      try{await call('sendMessage',{chat_id:id,text,reply_markup:keyboard(s.lang,id)})}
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
