'use strict';
// Onlayn toʻlov: Click (SHOP-API: Prepare/Complete) va Payme (Merchant API, JSON-RPC).
// Kalitlar faqat muhit oʻzgaruvchilaridan olinadi. Tranzaksiyalar buyurtmaning oʻzida (o.pt) saqlanadi.
// o.ps: 'wait' — toʻlov kutilmoqda, 'paid' — toʻlangan, 'back' — pul qaytarilgan. Naqd buyurtmada o.ps yoʻq.
// Tranzaksiya holati (st) Payme dagidek: 1 yaratilgan, 2 toʻlangan, -1 toʻlovgacha bekor, -2 toʻlovdan keyin bekor.
const crypto = require('crypto');
const NAMES = { click: 'Click', payme: 'Payme' };
const TX_LIFE = 43200000; // Payme qoidasi: 12 soat
const ORDER_LIFE = 30 * 60000; // toʻlanmagan buyurtma 30 daqiqadan keyin bekor boʻladi
const TEST_LIFE = 3 * 3600000; // sinov buyurtmasi (o.tst) 3 soat turadi
const TX_GRACE = 10 * 60000; // mijoz ayni paytda toʻlayotgan boʻlsa, yana kutamiz

const same = (a, b) => {
  const x = crypto.createHash('sha256').update(String(a)).digest(), y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
};
const md5 = s => crypto.createHash('md5').update(s).digest('hex');
const waiting = o => o.ps === 'wait' && o.st === 0;
// Oshxona va kassa uchun toʻlov matni
const payText = o => (o.ps === 'paid' ? `TO'LANGAN (${o.pay}): ${o.total} so'm${o.fee ? `, yetkazish ${o.fee} so'm shu ichida` : ''}. Mijozdan pul olinmaydi`
  : `To'lov: ${o.pay || 'Naqd'}`);

// conf() — admin paneldan kiritilgan Payme sozlamasi {merchant, key, field, test} yoki null (unda env ishlatiladi)
// clickConf() — paneldan kiritilgan Click sozlamasi {service, merchant, key, test} yoki null (unda env ishlatiladi)
function createPayments({ env, orders, save, onPaid, onRefund, conf = () => null, clickConf = () => null, now = Date.now, log = console }) {
  const v = k => String(env[k] || '').trim();
  const clickCfg = () => clickConf() || { service: v('CLICK_SERVICE_ID'), merchant: v('CLICK_MERCHANT_ID'), key: v('CLICK_SECRET_KEY') };
  const envUrl = (v('PAYME_CHECKOUT_URL') || 'https://checkout.paycom.uz').replace(/\/+$/, '');
  const payCfg = () => {
    const c = conf();
    if (c) return { merchant: c.merchant, key: c.key, field: c.field || 'order_id', test: !!c.test, url: c.test ? 'https://test.paycom.uz' : 'https://checkout.paycom.uz' };
    return { merchant: v('PAYME_MERCHANT_ID'), key: v('PAYME_KEY'), field: v('PAYME_ACCOUNT_FIELD') || 'order_id', url: envUrl, test: /\/\/test\./.test(envUrl) };
  };
  let P, C, on, methods;
  function reload() {
    P = payCfg(); C = clickCfg();
    on = { click: !!(C.service && C.merchant && C.key), payme: !!(P.merchant && P.key) };
    methods = Object.keys(on).filter(k => on[k]);
  }
  reload();
  // Sinov buyurtmasi faqat sinov kaliti bilan, haqiqiy buyurtma faqat ishchi kalit bilan toʻlanadi
  const fits = o => !!o.tst === P.test;
  const recent = []; // oxirgi Payme soʻrovlari (panelda koʻrsatish uchun, xotirada)
  const recentClick = []; // oxirgi Click soʻrovlari (imzo va kalit yozilmaydi)

  const find = id => (/^\d{1,12}$/.test(String(id ?? '')) ? orders().find(o => o.id === +id && o.ps) : undefined);
  const findTx = (s, test) => { for (const o of orders()) for (const t of o.pt || []) if (t.s === s && test(t)) return { o, t }; return null; };
  const live = o => (o.pt || []).some(t => t.s === 'payme' && t.st === 1 && now() - t.ct < TX_LIFE);

  // Oʻzgarishni saqlaydi. Saqlanmasa — eski holatga qaytaradi: toʻlov tizimiga "boʻldi" deb yolgʻon javob ketmasin.
  async function commit(o, change) {
    const before = { ps: o.ps, pay: o.pay, pt: JSON.parse(JSON.stringify(o.pt || [])), log: [...(o.log || [])] };
    change();
    try { await save(o); } catch (e) { Object.assign(o, before); throw e; }
  }
  const later = (fn, o) => Promise.resolve().then(() => fn(o)).catch(e => log.error(`Toʻlovdan keyingi xato #${o.id}:`, e.message));
  const markPaid = (o, t) => {
    t.st = 2; t.pt = now(); o.ps = 'paid'; o.pay = NAMES[t.s];
    (o.log || (o.log = [])).push({ k: 'paid', t: t.pt, by: NAMES[t.s], uid: 0, r: 's' });
  };
  const addTx = (o, t) => { (o.pt || (o.pt = [])).push({ ...t, n: o.id * 100 + o.pt.length + 1, ct: now(), pt: 0, xt: 0, st: 1 }); return o.pt.at(-1); };

  // ---------- Mijoz uchun havolalar ----------
  function links(o, { back = '', lang = 'uz' } = {}) {
    const r = {};
    if (on.click && !o.tst) r.click = 'https://my.click.uz/services/pay?' + new URLSearchParams({ service_id: C.service, merchant_id: C.merchant, amount: o.total.toFixed(2), transaction_param: String(o.id), ...(back ? { return_url: back } : {}) });
    if (on.payme && fits(o)) r.payme = P.url + '/' + Buffer.from([`m=${P.merchant}`, `ac.${P.field}=${o.id}`, `a=${o.total * 100}`, `l=${lang === 'ru' ? 'ru' : 'uz'}`, ...(back ? [`c=${back}`] : [])].join(';')).toString('base64');
    return r;
  }

  // ---------- Click ----------
  const ck = (b, error, error_note, x) => ({ click_trans_id: /^\d{1,15}$/.test(b.click_trans_id) ? +b.click_trans_id : b.click_trans_id, merchant_trans_id: b.merchant_trans_id, ...x, error, error_note });
  async function click(raw) {
    const r = await runClick(raw), a = String(raw.action ?? '');
    recentClick.unshift({ t: now(), m: a === '0' ? 'Prepare' : a === '1' ? 'Complete' : '?', acc: String(raw.merchant_trans_id ?? '').slice(0, 40), code: r.error });
    recentClick.length = Math.min(recentClick.length, 12);
    return r;
  }
  async function runClick(raw) {
    const b = {};
    for (const k of ['click_trans_id', 'service_id', 'click_paydoc_id', 'merchant_trans_id', 'merchant_prepare_id', 'amount', 'action', 'error', 'sign_time', 'sign_string']) b[k] = String(raw[k] ?? '');
    if (!on.click || !b.click_trans_id || !b.merchant_trans_id || !b.amount || !b.sign_string) return ck(b, -8, 'Error in request from click');
    const done = b.action === '1';
    const sign = md5(b.click_trans_id + b.service_id + C.key + b.merchant_trans_id + (done ? b.merchant_prepare_id : '') + b.amount + b.action + b.sign_time);
    if (b.service_id !== C.service || !same(sign, b.sign_string.toLowerCase())) return ck(b, -1, 'SIGN CHECK FAILED!');
    if (!done && b.action !== '0') return ck(b, -3, 'Action not found');
    const o = find(b.merchant_trans_id);
    // Sinov buyurtmasi faqat Click mijozlarga ochilmagan paytda toʻlanadi (kabinetdagi «Протестировать» uchun)
    if (!o || (o.tst && !(C.test && o.pay === NAMES.click))) return ck(b, -5, 'User does not exist');
    const bad = Math.abs(Number(b.amount) - o.total) < 0.01 ? null : ck(b, -2, 'Incorrect parameter amount');
    const cancelled = ck(b, -9, 'Transaction cancelled');
    try {
      if (!done) {
        if (bad) return bad;
        if (o.ps === 'paid') return ck(b, -4, 'Already paid');
        if (!waiting(o)) return cancelled;
        let t = (o.pt || []).find(x => x.s === 'click' && x.id === b.click_trans_id);
        if (t && t.st < 0) return cancelled;
        if (!t) await commit(o, () => { t = addTx(o, { s: 'click', id: b.click_trans_id, doc: b.click_paydoc_id }); });
        return ck(b, 0, 'Success', { merchant_prepare_id: t.n });
      }
      const t = (o.pt || []).find(x => x.s === 'click' && x.id === b.click_trans_id && String(x.n) === b.merchant_prepare_id);
      if (!t) return ck(b, -6, 'Transaction does not exist');
      if (t.st === 2) return ck(b, -4, 'Already paid');
      if (t.st < 0) return cancelled;
      // Click xato yuborgan yoki buyurtma endi toʻlanmaydi (bekor boʻlgan / boshqa usulda toʻlangan)
      if (+b.error < 0 || !waiting(o)) { await commit(o, () => { const x = o.pt.find(y => y.n === t.n); x.st = -1; x.xt = now(); }); return cancelled; }
      if (bad) return bad;
      await commit(o, () => markPaid(o, t));
      later(onPaid, o);
      return ck(b, 0, 'Success', { merchant_confirm_id: t.n });
    } catch (e) {
      log.error(`Click: buyurtma #${o.id} saqlanmadi:`, e.message);
      return ck(b, -7, 'Failed to update user');
    }
  }

  // ---------- Payme ----------
  const err = (code, uz, ru, en, data) => Object.assign(new Error(en), { rpc: { code, message: { uz, ru, en }, ...(data ? { data } : {}) } });
  const E = {
    auth: () => err(-32504, 'Ruxsat yoʻq', 'Недостаточно привилегий', 'Insufficient privileges'),
    bad: () => err(-32600, 'Notoʻgʻri soʻrov', 'Неверный запрос', 'Invalid request'),
    amount: () => err(-31001, 'Summa notoʻgʻri', 'Неверная сумма', 'Invalid amount'),
    no: () => err(-31008, 'Amalni bajarib boʻlmaydi', 'Невозможно выполнить операцию', 'Unable to perform operation'),
    tx: () => err(-31003, 'Tranzaksiya topilmadi', 'Транзакция не найдена', 'Transaction not found'),
    order: () => err(-31050, 'Buyurtma topilmadi', 'Заказ не найден', 'Order not found', P.field),
    closed: () => err(-31051, 'Buyurtma toʻlangan yoki bekor qilingan', 'Заказ уже оплачен или отменён', 'Order is already paid or cancelled', P.field),
    busy: () => err(-31052, 'Bu buyurtma uchun toʻlov boshlangan', 'По этому заказу уже идёт оплата', 'Another payment for this order is in progress', P.field),
  };
  const payable = p => {
    const o = find((p.account || {})[P.field]);
    if (!o || !fits(o)) throw E.order();
    if (!waiting(o)) throw E.closed();
    if (p.amount !== o.total * 100) throw E.amount();
    if (live(o)) throw E.busy();
    return o;
  };
  const byId = id => { const r = typeof id === 'string' && id ? findTx('payme', t => t.id === id) : null; if (!r || !fits(r.o)) throw E.tx(); return r; };
  const view = t => ({ create_time: t.ct, perform_time: t.pt, cancel_time: t.xt, transaction: String(t.n), state: t.st, reason: t.rs ?? null });
  const cancelTx = (o, t, reason) => commit(o, () => {
    const paid = t.st === 2;
    t.st = paid ? -2 : -1; t.xt = now(); t.rs = reason;
    if (paid) { o.ps = 'back'; (o.log || (o.log = [])).push({ k: 'back', t: t.xt, by: NAMES.payme, uid: 0, r: 's' }); }
  });
  const M = {
    CheckPerformTransaction(p) { payable(p); return { allow: true }; },
    async CreateTransaction(p) {
      if (typeof p.id !== 'string' || !p.id || !Number.isFinite(p.time)) throw E.bad();
      const old = findTx('payme', t => t.id === p.id);
      if (old) {
        if (!fits(old.o)) throw E.no();
        if (old.t.st !== 1) throw E.no();
        if (now() - old.t.ct > TX_LIFE) { await cancelTx(old.o, old.t, 4); throw E.no(); }
        return { create_time: old.t.ct, transaction: String(old.t.n), state: 1 };
      }
      const o = payable(p);
      let t;
      await commit(o, () => { t = addTx(o, { s: 'payme', id: p.id, tm: p.time, am: p.amount }); });
      return { create_time: t.ct, transaction: String(t.n), state: 1 };
    },
    async PerformTransaction(p) {
      const { o, t } = byId(p.id);
      if (t.st === 1) {
        if (now() - t.ct > TX_LIFE) { await cancelTx(o, t, 4); throw E.no(); }
        if (!waiting(o)) throw E.no();
        await commit(o, () => markPaid(o, t));
        later(onPaid, o);
      } else if (t.st !== 2) throw E.no();
      return { transaction: String(t.n), perform_time: t.pt, state: 2 };
    },
    async CancelTransaction(p) {
      const { o, t } = byId(p.id);
      if (t.st > 0) {
        const paid = t.st === 2;
        await cancelTx(o, t, p.reason);
        if (paid) later(onRefund, o);
      }
      return { transaction: String(t.n), cancel_time: t.xt, state: t.st };
    },
    CheckTransaction(p) { return view(byId(p.id).t); },
    GetStatement(p) {
      if (!Number.isFinite(p.from) || !Number.isFinite(p.to)) throw E.bad();
      const r = [];
      for (const o of orders()) if (fits(o)) for (const t of o.pt || []) if (t.s === 'payme' && t.tm >= p.from && t.tm <= p.to) r.push({ id: t.id, time: t.tm, amount: t.am, account: { [P.field]: String(o.id) }, ...view(t) });
      return { transactions: r.sort((a, b) => a.time - b.time) };
    },
  };
  // text — soʻrov matni (xom), auth — Authorization sarlavhasi. Javob doim HTTP 200 bilan ketadi.
  let chain = Promise.resolve();
  function payme(text, auth) {
    // Navbat bilan: bitta buyurtmaga bir vaqtda ikki tranzaksiya ochilmasin
    const r = chain.then(() => run(text, auth)).then(x => { note(text, x); return x; });
    chain = r.catch(() => {});
    return r;
  }
  function note(text, res) {
    let b = {};
    try { b = JSON.parse(text) || {}; } catch {}
    const acc = b.params && b.params.account;
    recent.unshift({ t: now(), m: String(b.method || '?').slice(0, 40), acc: acc ? JSON.stringify(acc).slice(0, 80) : '', code: res.error ? res.error.code : 0 });
    recent.length = Math.min(recent.length, 12);
  }
  async function run(text, auth) {
    let id = null;
    try {
      const m = /^Basic\s+([A-Za-z0-9+/=]+)$/i.exec(auth || '');
      if (!on.payme || !m || !same(Buffer.from(m[1], 'base64').toString(), 'Paycom:' + P.key)) throw E.auth();
      let b;
      try { b = JSON.parse(text); } catch { throw err(-32700, 'JSON xato', 'Ошибка JSON', 'Parse error'); }
      if (!b || typeof b !== 'object' || typeof b.method !== 'string') throw E.bad();
      id = b.id ?? null;
      if (!Object.hasOwn(M, b.method)) throw err(-32601, 'Metod topilmadi', 'Метод не найден', 'Method not found', b.method);
      return { jsonrpc: '2.0', id, result: await M[b.method](b.params && typeof b.params === 'object' ? b.params : {}) };
    } catch (e) {
      if (!e.rpc) log.error('Payme xatosi:', e.message);
      return { jsonrpc: '2.0', id, error: e.rpc || err(-32400, 'Tizim xatosi', 'Системная ошибка', 'System error').rpc };
    }
  }

  // Muddati oʻtgan, toʻlanmagan buyurtmalar
  const expired = () => orders().filter(o => waiting(o) && now() - o.t > (o.tst ? TEST_LIFE : ORDER_LIFE) && !(o.pt || []).some(t => t.st === 1 && now() - t.ct < TX_GRACE));
  return { get on() { return on; }, get methods() { return methods; }, get test() { return P.test; }, get clickTest() { return on.click && !!C.test; }, recent, recentClick, reload, links, click, payme, expired, live, find };
}
module.exports = { createPayments, waiting, payText, NAMES };
