'use strict';
// Payme orqali toʻlangan buyurtma haqida toʻlov guruhiga xabar (koʻrinishi PaymeBusinessNotifier nikidek).
// Payme yangi kassani guruhga oʻzi ulagach, paneldan oʻchiriladi: aks holda har toʻlov ikki marta yoziladi.
// o.pg = {c: guruh, i: xabar raqami, b: qaytarilgani ham yozilgan} — xabar bir marta ketishi uchun buyurtmada saqlanadi.
const NAME = 'Marakand dostavka bot';
const DAY = 86400000;

// Guruh ID si. Telegram oynasida minussiz koʻrinadi (1234567890), bot uchun oldiga -100 qoʻshiladi
function groupId(x) {
  const s = String(x ?? '').trim();
  if (/^-\d{5,16}$/.test(s)) return s;
  if (/^100\d{10}$/.test(s)) return '-' + s;
  return /^\d{9,10}$/.test(s) ? '-100' + s : '';
}
const cleanGroup = x => { x = x && typeof x === 'object' ? x : {}; const c = groupId(x.c); return { c, on: x.on && c ? 1 : 0, t: Math.floor(+x.t) || 0 }; };
const sum = n => (+n || 0).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/\s/g, ' ');
const when = t => {
  const d = new Date(t), z = { timeZone: 'Asia/Tashkent' };
  return d.toLocaleTimeString('ru-RU', { ...z, hour: '2-digit', minute: '2-digit', second: '2-digit' }) + ' ' + d.toLocaleDateString('ru-RU', { ...z, day: '2-digit', month: '2-digit', year: 'numeric' });
};
const phone = p => { const d = String(p || '').replace(/\D/g, ''); return d.length >= 9 ? '+998*****' + d.slice(-4) : ''; };
// Toʻlangan (yoki toʻlovdan keyin qaytarilgan) Payme tranzaksiyasi
const paidTx = o => (o.pt || []).filter(t => t.s === 'payme' && (t.st === 2 || t.st === -2)).at(-1);

function payText(o, back = false) {
  const t = paidTx(o) || {}, ph = phone(o.phone);
  return [`📍 ${NAME}`, `🧾 ${o.id}`, ph && `📱 ${ph}`, `🇺🇿 ${sum(o.total)} сум`, `🕓 ${when(back ? t.xt : t.pt)}`, t.id && `🆔 ${t.id}`, back ? '↩️ Отменён, деньги возвращены' : '✅ Успешно оплачен'].filter(Boolean).join('\n');
}

// conf() — {c, on, t}; send(body) — Telegram sendMessage; alert(text) — admin guruhiga ogohlantirish
function createPayNotify({ conf, send, save, orders, alert = () => {}, now = Date.now, log = console }) {
  const busy = new Set(), fails = new Map();
  const due = o => {
    const g = conf(), t = paidTx(o);
    if (!g || !g.on || !t || o.tst) return '';
    if (o.ps === 'back') return o.pg && !o.pg.b && now() - t.xt < DAY ? 'back' : '';
    // Xabar yoqilishidan oldingi toʻlovlar yozilmaydi
    return o.ps === 'paid' && !o.pg && t.pt >= g.t && now() - t.pt < DAY ? 'paid' : '';
  };
  async function push(o) {
    const kind = due(o);
    if (!kind || busy.has(o.id)) return false;
    busy.add(o.id);
    const key = o.id + kind;
    try {
      const chat = kind === 'back' ? o.pg.c : conf().c;
      const r = await send({ chat_id: chat, text: payText(o, kind === 'back'), ...(kind === 'back' ? { reply_parameters: { message_id: o.pg.i, allow_sending_without_reply: true } } : {}) });
      if (kind === 'back') o.pg.b = 1; else o.pg = { c: chat, i: r.message_id };
      fails.delete(key);
      await save(o).catch(e => log.error('Buyurtmani yangilash xatosi:', e.message));
      return true;
    } catch (e) {
      const n = ((fails.get(key) || {}).n || 0) + 1;
      fails.set(key, { n, at: now() + Math.max((e.retry || 0) * 1000, Math.min(2 ** (n - 1), 30) * 60000) });
      log.error(`Payme guruhiga xabar ketmadi #${o.id}:`, e.message);
      if (n === 2) alert(`⚠️ Payme guruhiga toʻlov xabari yuborilmayapti (buyurtma #${o.id}): ${e.message}\nBot guruhda borligini tekshiring. Bot oʻzi qayta urinib turadi.`);
      return false;
    } finally { busy.delete(o.id); }
  }
  // Ketmay qolgan xabarlar: har daqiqada chaqiriladi, xatodan keyin oraliq uzayib boradi
  async function retry() {
    for (const o of orders()) {
      const kind = due(o);
      if (!kind) continue;
      const f = fails.get(o.id + kind);
      if (!f || now() >= f.at) await push(o);
    }
  }
  return { push, retry };
}
module.exports = { createPayNotify, payText, groupId, cleanGroup };
