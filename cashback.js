'use strict';
// Keshbek: yetkazilgan buyurtmadan foiz yigʻiladi, keyingi buyurtmada taomlar summasidan ayiriladi.
//   dastlabki cbLim ta buyurtma — cbPct1 %, undan keyingilari — cbPct2 %.
// Doʻst taklifi: havola orqali kelgan doʻstning dastlabki cbRefLim ta buyurtmasidan taklif qilganga cbRef %.
// Foiz mijoz haqiqatda toʻlagan taomlar summasidan olinadi (chegirma, ishlatilgan keshbek va yetkazish kirmaydi).
// Mijoz (db.users): cb — balans, dn — yetkazilgan buyurtmalar, ref — kim taklif qilgan, rn — kelgan doʻstlar, rs — doʻstlardan yigʻilgan
// Buyurtma: cbu — ishlatilgan, cbe — mijozga yozilgan, cbr — taklif qilganga yozilgan, cbd/cbx — hisoblandi/qaytarildi belgisi
const { net } = require('./discount');
const STEP = 100; // keshbek 100 soʻmgacha yaxlitlanadi: balansda ishlatib boʻlmaydigan tiyin qolmaydi
const digits = p => String(p || '').replace(/\D/g, '');
const balance = x => Math.max(0, Math.floor((x && +x.cb) || 0));
const part = (sum, pct) => Math.max(0, Math.round(sum * (+pct || 0) / 100 / STEP) * STEP);

const pctFor = (cfg, delivered) => (delivered < cfg.cbLim ? cfg.cbPct1 : cfg.cbPct2);
const usable = (x, payable) => Math.max(0, Math.floor(Math.min(balance(x), payable) / STEP) * STEP);

const code = id => 'd' + Number(id).toString(36);
function parse(c) {
  const m = /^d([0-9a-z]{1,11})$/.exec(String(c || '').toLowerCase());
  const id = m ? parseInt(m[1], 36) : 0;
  return Number.isSafeInteger(id) && id > 0 ? id : 0;
}

// Taklifni bogʻlash: faqat hali buyurtma bermagan mijoz, bir marta, oʻzini oʻzi emas
function bind({ users, orders = [], id, payload }) {
  const x = users[id], by = users[parse(payload)];
  if (!x || !by || String(by.id) === String(id) || x.ref || x.s > 0) return null;
  if (orders.some(o => o.st !== 4 && String(o.uid) === String(id))) return null; // bekor qilingani hisob emas
  if (String(by.ref || '') === String(id)) return null; // ikki kishi bir-birini taklif qila olmaydi
  x.ref = by.id;
  return by;
}

// Buyurtma berilganda: ishlatilgan summa balansdan darrov yechiladi
function spend(x, o) { if (o.cbu > 0) x.cb = balance(x) - o.cbu; }

// Yetkazilganda yoki bekor qilinganda. Ikki marta chaqirilsa ham bir marta hisoblaydi. Oʻzgargan mijozlarni qaytaradi.
function settle({ cfg, users, o }) {
  const x = users[o.uid], out = { changed: [], by: null };
  if (!x) return out;
  if (o.st === 4) {
    if (o.cbu > 0 && !o.cbx) { o.cbx = 1; x.cb = balance(x) + o.cbu; out.changed.push(x); }
    return out;
  }
  if (o.st !== 3 || o.cbd || !cfg.cbOn) return out;
  o.cbd = 1;
  const paid = net(o), before = x.dn || 0;
  o.cbe = part(paid, pctFor(cfg, before));
  x.cb = balance(x) + o.cbe; x.dn = before + 1; out.changed.push(x);
  const by = x.ref && users[x.ref], ph = digits(o.phone);
  // Doʻst telefoni taklif qilganniki yoki boshqa eski mijozniki boʻlsa, bu yangi mijoz emas
  const known = ph && Object.values(users).some(u => u !== x && digits(u.ph) === ph && (u === by || u.s > 0));
  if (by && !known && before < cfg.cbRefLim) {
    const r = part(paid, cfg.cbRef);
    if (r > 0) {
      o.cbr = r; by.cb = balance(by) + r; by.rs = (by.rs || 0) + r;
      if (!x.rc) { x.rc = 1; by.rn = (by.rn || 0) + 1; }
      out.changed.push(by); out.by = by;
    }
  }
  return out;
}

const totals = users => Object.values(users).reduce((a, x) => {
  a.sum += balance(x); if (balance(x)) a.n++; if (x.ref) a.invited++; if (x.rc) a.friends++; return a;
}, { sum: 0, n: 0, invited: 0, friends: 0 });

// Sinov roʻyxati (Telegram ID yoki @username): keshbek hammaga oʻchiq boʻlsa ham shu akkauntlarda ishlaydi
function enabled(cfg, x) {
  if (cfg.cbOn) return true;
  if (!x) return false;
  const list = String(cfg.cbTest || '').toLowerCase().split(/[\s,;]+/).map(v => v.replace(/^@/, '')).filter(Boolean);
  return list.includes(String(x.id)) || (!!x.un && list.includes(String(x.un).toLowerCase()));
}

module.exports = { enabled, balance, pctFor, usable, code, parse, bind, spend, settle, totals, part };
