'use strict';
// Aksiya: Telegram botdan BIRINCHI buyurtmaga foizli chegirma (faqat taomlar summasidan, yetkazishdan emas).
// Bekor qilingan buyurtma "birinchi buyurtma" hisoblanmaydi: mijoz chegirmadan keyin foydalana oladi.
const digits = p => String(p || '').replace(/\D/g, '');

// Mijozga tegishli chegirma foizi (0 = chegirma yoʻq)
function firstPct({ cfg, uid, phone, orders, users }) {
  const pct = cfg.firstOn ? Math.round(+cfg.firstPct || 0) : 0;
  if (pct <= 0 || !uid) return 0;
  const ph = digits(phone);
  // x.s — yetkazilgan buyurtmalar summasi: eski buyurtmalar bazadan oʻchgandan keyin ham saqlanadi
  for (const x of Object.values(users)) {
    if (x.s > 0 && (String(x.id) === String(uid) || (ph && digits(x.ph) === ph))) return 0;
  }
  for (const o of orders) {
    if (o.st !== 4 && (String(o.uid) === String(uid) || (ph && digits(o.phone) === ph))) return 0;
  }
  return pct;
}
const amount = (sub, pct) => Math.round(sub * pct / 100);
// Kassada ayiriladigan jami summa: chegirma + ishlatilgan keshbek
const off = o => (o.disc || 0) + (o.cbu || 0);
// Mijoz toʻlaydigan taomlar summasi (yetkazishsiz)
const net = o => (o.sub != null ? o.sub - off(o) : o.total);
module.exports = { firstPct, amount, net, off };
