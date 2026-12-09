const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Tashkent', hourCycle: 'h23', hour: '2-digit', minute: '2-digit'
});
const defaults = { scheduled: 0, paused: 0, opens: '07:00', closes: '23:00' };

function valid(s) {
  return [s.opens, s.closes].every(t => typeof t === 'string' && time.test(t)) && s.opens !== s.closes;
}

function availability(s, now = new Date()) {
  if (s.paused) return {closed:true, message:'Buyurtma qabul qilish vaqtincha toʻxtatildi. Iltimos, keyinroq urinib koʻring.'};
  if (!s.scheduled) return {closed:false};
  const t = clock.format(now);
  const open = s.opens < s.closes ? t >= s.opens && t < s.closes : t >= s.opens || t < s.closes;
  if (open) return {closed:false};
  const day = t < s.opens ? 'Bugun' : 'Ertaga';
  return {closed:true, message:day+' soat '+s.opens+' dan buyurtma qabul qilamiz. Ish vaqti '+s.opens+' – '+s.closes+' (Toshkent vaqti).'};
}
module.exports = { defaults, valid, availability };
