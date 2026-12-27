'use strict';
// Yangi buyurtmani admin guruhiga yuborish. Birinchi urinish oʻtmasa, guruhga tushguncha bot oʻzi qayta urinadi.
// o.tg — guruhga tushdimi (true/false), o.tgf = {n: xato urinishlar, e: oxirgi xato, t: birinchi xato vaqti, ok: tushgan vaqti}
const DAY = 86400000;
const WAIT = [2000, 5000, 15000, 30000]; // keyingilari har daqiqada

// fetch xatosining asl sababi e.cause ichida boʻladi ("fetch failed" oʻzi hech narsa demaydi)
const reason = e => [e.message, e.cause && (e.cause.code || e.cause.message)].filter(Boolean).join(': ').slice(0, 160);

// send(o) — xabarni yuboradi (xato boʻlsa throw); after(o) — kechikib tushgandan keyin (xabarni yangilash)
function createOrderNotify({ on, send, save, orders, after = () => {}, now = Date.now, log = console }) {
  const busy = new Map(), next = new Map();
  // Yopilgan, toʻlanmagan, sinov va bir kundan eski buyurtmalar guruhga qayta yuborilmaydi
  const due = o => o.tg === false && o.st < 3 && !o.tst && o.ps !== 'wait' && o.ps !== 'back' && now() - o.t < DAY;

  async function attempt(o) {
    const late = !!o.tgf;
    try {
      await send(o);
      o.tg = true; next.delete(o.id);
      if (o.tgf) { o.tgf.ok = now(); log.log(`Telegram: buyurtma #${o.id} guruhga ${o.tgf.n + 1}-urinishda tushdi`); }
    } catch (e) {
      const f = o.tgf && !o.tgf.ok ? o.tgf : (o.tgf = { n: 0, t: now() });
      f.n++; f.e = reason(e); o.tg = false;
      next.set(o.id, now() + Math.max((+e.retry || 0) * 1000, WAIT[f.n - 1] || 60000));
      log.error(`Telegram xatosi: buyurtma #${o.id} guruhga ketmadi (${f.n}-urinish):`, f.e);
    }
    await save(o).catch(e => log.error('Buyurtmani yangilash xatosi:', e.message));
    if (o.tg && late) await after(o);
    return o.tg;
  }
  // Bir buyurtma bir vaqtda ikki marta yuborilmaydi: ketayotgan boʻlsa, oʻshaning natijasi kutiladi
  function push(o) {
    if (!on()) { o.tg = false; return Promise.resolve(false); }
    if (busy.has(o.id)) return busy.get(o.id);
    const p = attempt(o).finally(() => busy.delete(o.id));
    busy.set(o.id, p);
    return p;
  }
  // Har bir necha soniyada chaqiriladi; server qayta yonganda ham qolganlar shu yerdan davom etadi
  async function retry() {
    if (!on()) return;
    await Promise.all(orders().filter(o => due(o) && !busy.has(o.id) && now() >= (next.get(o.id) || 0)).map(push));
    for (const id of next.keys()) { const o = orders().find(x => x.id === id); if (!o || !due(o)) next.delete(id); }
  }
  return { push, retry };
}
module.exports = { createOrderNotify, reason };
