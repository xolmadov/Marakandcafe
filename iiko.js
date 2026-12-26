'use strict';
// iiko Cloud API integratsiyasi: menyu (kategoriya, taom, narx) va stop-listni iiko'dan oladi va keshlaydi.
// Maxfiy kalitlar FAQAT environment o'zgaruvchilaridan o'qiladi (IIKO_APP_ID, IIKO_CLIENT_SECRET, IIKO_API_KEY).
// Buyurtma iiko kassasiga faqat IIKO_ORDERS=1 boʻlsa yuboriladi ("Доставка" zalidagi stolga).
const { payText } = require('./payments');
module.exports = function createIiko({ env: E, persist, log = console, service = () => null }) {
  const BASE = (E.IIKO_BASE_URL || 'https://api-ru.iiko.services').replace(/\/+$/, '');
  const APP_ID = (E.IIKO_APP_ID || '').trim();
  const SECRET = (E.IIKO_CLIENT_SECRET || '').trim();
  const KEY = (E.IIKO_API_KEY || '').trim();
  const on = !!(APP_ID && SECRET && KEY);

  const MENU_MS = Math.max(5, +E.IIKO_MENU_MIN || 20) * 60e3; // menyu: 15–30 daqiqa
  const STOP_MS = Math.max(30, +E.IIKO_STOP_SEC || 90) * 1e3; // stop-list: 1–2 daqiqa
  const TOKEN_MS = 55 * 60e3; // token 1 soat amal qiladi
  const short = s => String(s == null ? '' : s).slice(0, 200);

  const S = {
    orgId: (E.IIKO_ORG_ID || '').trim(), orgName: '',
    revision: null, base: [], cats: [], menu: [],
    stops: new Map(), terminals: [], termAt: 0,
    menuAt: 0, stopAt: 0, err: '', errAt: 0, skipped: {}, imgHosts: new Set(), loaded: false,
  };

  // ---------- HTTP ----------
  async function post(path, body, token, ms = 60000) {
    const r = await fetch(BASE + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
      body: JSON.stringify(body || {}),
      signal: AbortSignal.timeout(ms),
    });
    const t = await r.text();
    let j = null;
    try { j = JSON.parse(t); } catch { /* javob JSON emas */ }
    if (!r.ok) {
      const d = j && (j.errorDescription || j.description || j.error);
      const e = new Error(`iiko ${path} HTTP ${r.status}` + (d ? ': ' + short(d) : '') + (j && j.correlationId ? ` (correlationId ${j.correlationId})` : ''));
      e.status = r.status;
      throw e;
    }
    return j || {};
  }

  // ---------- Token (xotirada, ~55 daqiqa) ----------
  let tok = '', tokAt = 0, tokP = null;
  async function newToken() {
    try {
      const j = await post('/api/v2/access_token', { appId: APP_ID, clientSecret: SECRET, apiKey: KEY }, '', 30000);
      if (!j.token) throw new Error('iiko token javobida "token" yoʻq');
      return j.token;
    } catch (e) {
      // Ba'zi akkauntlarda faqat eski usul ishlaydi: apiLogin (= API kalit)
      if (e.status === 404 || e.status === 405) {
        const j = await post('/api/1/access_token', { apiLogin: KEY }, '', 30000);
        if (!j.token) throw new Error('iiko token javobida "token" yoʻq');
        return j.token;
      }
      throw e;
    }
  }
  async function token(force) {
    if (!force && tok && Date.now() - tokAt < TOKEN_MS) return tok;
    if (!tokP) tokP = newToken().then(t => { tok = t; tokAt = Date.now(); return t; }).finally(() => { tokP = null; });
    return tokP;
  }
  // 401 bo'lsa yangi token olib, so'rovni 1 marta takrorlaydi
  async function call(path, body, ms) {
    try {
      return await post(path, body, await token(false), ms);
    } catch (e) {
      if (e.status !== 401) throw e;
      return post(path, body, await token(true), ms);
    }
  }

  // ---------- Tashkilot va terminal guruhlar ----------
  async function ensureOrg() {
    if (S.orgId) return S.orgId;
    const j = await call('/api/1/organizations', {});
    const o = (j.organizations || [])[0];
    if (!o) throw new Error('iiko: organizations boʻsh. Kalit kafega ulanmagan (iikoWeb → Cloud API → Подключенные точки)');
    S.orgId = o.id; S.orgName = o.name || '';
    return S.orgId;
  }
  async function syncTerminals() {
    if (Date.now() - S.termAt < 24 * 36e5) return;
    const j = await call('/api/1/terminal_groups', { organizationIds: [await ensureOrg()] });
    S.terminals = [].concat(...(j.terminalGroups || []).map(x => (x.items || []).map(t => ({ id: t.id, name: t.name || '' }))));
    S.termAt = Date.now();
  }

  // ---------- Menyu (iiko tashqi menyusi: /api/2/menu + /api/menu/v3/by_id) ----------
  // Eski /api/1/nomenclature iiko tomonidan oʻchirilgan (410 METHOD_DISCONTINUED).
  const priceOf = (sz, org) => {
    const all = (sz.prices || []).filter(Boolean);
    const mine = all.filter(p => !p.organizationId || !org || p.organizationId === org);
    return (mine.length ? mine : all).map(p => +(p.price ?? p.currentPrice)).find(v => v > 0) || 0;
  };
  const pickSize = (it, org) => {
    const l = (it.itemSizes || []).filter(x => x && !x.isHidden && priceOf(x, org) > 0);
    return l.find(x => x.isDefault) || l[0] || null;
  };
  // Yangi model: { products[], productCategories[], itemsGroups[], modifiers[] } — maydonlar tolerant oʻqiladi
  const findPrices = (o, d = 0, out = []) => {
    if (!o || typeof o !== 'object' || d > 5) return out;
    if (Array.isArray(o)) { o.forEach(x => findPrices(x, d + 1, out)); return out; }
    if (typeof (o.price ?? o.currentPrice) === 'number') out.push(o);
    for (const k of Object.keys(o)) if (o[k] && typeof o[k] === 'object') findPrices(o[k], d + 1, out);
    return out;
  };
  const findImg = (o, d = 0) => {
    if (!o || typeof o !== 'object' || d > 3) return '';
    for (const k of Object.keys(o)) {
      const v = o[k];
      if (/image|photo|picture/i.test(k)) {
        const u = Array.isArray(v) ? v.find(x => typeof x === 'string' && /^https:\/\/[\w.-]+(:\d+)?\//i.test(x)) : v;
        if (typeof u === 'string' && /^https:\/\/[\w.-]+(:\d+)?\//i.test(u)) return u;
      }
      if (v && typeof v === 'object') { const r = findImg(v, d + 1); if (r) return r; }
    }
    return '';
  };
  const idOf = x => String(x && typeof x === 'object' ? (x.id || x.productId || x.itemId || '') : x || '');
  function build(resps, org) {
    const sk = { group: 0, hidden: 0, noPrice: 0, dup: 0, noCategory: 0 };
    const cat = new Map(), seen = new Set(), hosts = new Set();
    // iiko tashqi menyu (haqiqiy javob): itemsGroups[].items[] = { productId, name, sizePrices:[{price,isDefault,sku,...}], menuItemId }
    const walkGroups = r => {
      for (const g of r.itemsGroups || []) {
        const name = String(g.name || '').trim().slice(0, 30);
        for (const it of g.items || []) {
          const id = String(it.productId || it.id || '');
          if (!id || !it.name) continue;
          if (seen.has(id)) { sk.dup++; continue; }
          if (it.isHidden) { sk.hidden++; continue; }
          const sp = (it.sizePrices || []).filter(x => x && +x.price > 0);
          const pick = sp.find(x => x.isDefault) || sp[0];
          if (!pick) { sk.noPrice++; continue; }
          if (!name) { sk.noCategory++; continue; }
          seen.add(id);
          const img = findImg(it);
          if (img) hosts.add(new URL(img).origin);
          if (!cat.has(name)) cat.set(name, []);
          cat.get(name).push({ id, n: String(it.name).trim().slice(0, 60), c: name, p: Math.round(+pick.price), d: String(it.description || '').trim().slice(0, 300), a: 1, img, sz: '', pids: [id] });
        }
      }
    };
    const walkProducts = r => {
      const catName = new Map((r.productCategories || []).map(c => [String(c.id), String(c.name || '').trim()]));
      const grp = new Map(); // productId -> guruh nomi
      for (const g of r.itemsGroups || []) {
        const gn = String(g.name || '').trim();
        for (const k of ['items', 'itemIds', 'itemsIds', 'products', 'productIds', 'itemsId']) if (Array.isArray(g[k])) for (const x of g[k]) if (idOf(x)) grp.set(idOf(x), gn);
      }
      for (const p of r.products || []) {
        const id = idOf(p);
        if (!id || !p.name || /modifier/i.test(String(p.type || ''))) continue;
        if (seen.has(id)) { sk.dup++; continue; }
        if (p.isHidden || p.isDeleted || p.hidden) { sk.hidden++; continue; }
        const all = findPrices(p), mine = all.filter(x => !x.organizationId || !org || x.organizationId === org);
        const price = (mine.length ? mine : all).map(x => +(x.price ?? x.currentPrice)).find(v => v > 0) || 0;
        if (!price) { sk.noPrice++; continue; }
        const cn = grp.get(id) || catName.get(String(p.productCategoryId || p.categoryId || p.itemsGroupId || p.groupId || '')) || String(p.categoryName || p.groupName || '').trim();
        if (!cn) { sk.noCategory++; continue; }
        seen.add(id);
        const name = cn.slice(0, 30), img = findImg(p);
        if (img) hosts.add(new URL(img).origin);
        const sz = ((p.sizes || p.itemSizes || [])[0] || {});
        if (!cat.has(name)) cat.set(name, []);
        cat.get(name).push({ id, n: String(p.name).trim().slice(0, 60), c: name, p: Math.round(price), d: String(p.description || '').trim().slice(0, 300), a: 1, img, sz: '', pids: [...new Set([id, p.productId && String(p.productId), sz.sku && String(sz.sku)].filter(Boolean))] });
      }
    };
    for (const r of resps) {
      const pid = new Map(); // SKU -> productId (stop-list productId bilan ishlaydi)
      for (const p of r.products || []) if (p && p.sku && (p.id || p.productId)) pid.set(String(p.sku), String(p.id || p.productId));
      const walk = groups => {
        for (const g of groups || []) {
          if (!g || g.isHidden) { sk.group++; continue; }
          const name = String(g.name || '').trim().slice(0, 30);
          for (const it of g.items || []) {
            const id = String(it.id || it.itemId || '');
            if (!id || !it.name) continue;
            if (seen.has(id)) { sk.dup++; continue; }
            if (it.isHidden) { sk.hidden++; continue; }
            const sz = pickSize(it, org);
            if (!sz) { sk.noPrice++; continue; }
            if (!name) { sk.group++; continue; }
            seen.add(id);
            const img = [sz.buttonImageUrl, it.buttonImageUrl, ...(it.itemSizes || []).map(x => x && x.buttonImageUrl)].find(u => /^https:\/\/[\w.-]+(:\d+)?\//i.test(u || '')) || '';
            if (img) hosts.add(new URL(img).origin);
            const pids = [...new Set([id, ...(it.itemSizes || []).map(x => x && x.sku && pid.get(String(x.sku))).filter(Boolean)])];
            if (!cat.has(name)) cat.set(name, []);
            cat.get(name).push({
              id, n: String(it.name).trim().slice(0, 60), c: name, p: Math.round(priceOf(sz, org)),
              d: String(it.description || '').trim().slice(0, 300), a: 1, img, sz: sz.sizeId || '', pids,
            });
          }
          walk(g.itemGroups);
        }
      };
      if (r.itemGroups || r.itemCategories) walk(r.itemGroups || r.itemCategories);
      else if ((r.itemsGroups || []).some(g => Array.isArray(g.items) && g.items.some(x => x && typeof x === 'object'))) walkGroups(r);
      else if (Array.isArray(r.products)) walkProducts(r);
    }
    const cats = [], base = [];
    for (const [name, items] of cat) if (items.length) { cats.push(name); base.push(...items); }
    return { base, cats, sk, hosts };
  }

  function stopped(x) {
    return (x.pids || [x.id]).some(pid => {
      const st = S.stops.get(pid);
      return !!st && (st.has('') || !x.sz || st.has(x.sz));
    });
  }
  function apply() { S.menu = S.base.map(x => ({ ...x, stop: stopped(x) ? 1 : 0 })); }

  async function syncMenu() {
    const org = await ensureOrg();
    const fixed = (E.IIKO_EXTERNAL_MENU_ID || '').trim();
    const list = fixed ? [{ id: fixed }] : ((await call('/api/2/menu', {})).externalMenus || []);
    if (!list.length) throw new Error('iiko: tashqi menyu (External menu) topilmadi. iikoWeb da tashqi menyu yaratib, Marakand kafesiga ulang');
    const pc = (E.IIKO_PRICE_CATEGORY_ID || '').trim(), resps = [];
    for (const m of list) {
      // v3 soʻrov shakli aniq hujjatlanmagan: 400 boʻlsa, boshqa variantlarni (organizationId / raqamli id) sinaymiz
      const ids = /^\d+$/.test(String(m.id)) ? [m.id, +m.id] : [m.id];
      const orgs = [{ organizationId: org }, { organizationIds: [org] }]; // v3 organizationId talab qiladi (iiko javobi bilan tasdiqlangan)
      let r = null;
      const errs = [];
      outer: for (const id of ids) for (const o of orgs) {
        try { r = await call('/api/menu/v3/by_id', { externalMenuId: id, ...o, ...(pc ? { priceCategoryId: pc } : {}) }); break outer; }
        catch (e) {
          if (e.status !== 400) throw e;
          // har urinishning xatosi alohida koʻrinsin (faqat oxirgisi emas)
          errs.push(`[${typeof id === 'number' ? 'id:son' : 'id:matn'}, ${Object.keys(o)[0]}] ${e.message.replace(/^iiko \/api\/menu\/v3\/by_id HTTP 400:?\s*/, '').replace(/\s*\(correlationId.*$/, '').slice(0, 130)}`);
        }
      }
      if (!r) { const e = new Error('iiko /api/menu/v3/by_id HTTP 400 — ' + errs.join(' | ')); e.status = 400; throw e; }
      resps.push(r);
    }
    const r = build(resps, org);
    if (!r.base.length) {
      const x = resps[0] || {}, sm = o => JSON.stringify(o === undefined ? null : o).slice(0, 450);
      throw new Error(`iiko menyusida taom topilmadi (kalitlar: ${Object.keys(x).join(',')}; products: ${(x.products || []).length}; tashlandi: ${JSON.stringify(r.sk)}; product[0]: ${sm((x.products || [])[0])}; itemsGroups[0]: ${sm((x.itemsGroups || [])[0])}; productCategories[0]: ${sm((x.productCategories || [])[0])})`);
    }
    S.base = r.base; S.cats = r.cats; S.skipped = r.sk; S.imgHosts = r.hosts; S.menus = list.length;
    S.menuAt = Date.now();
    apply();
    if (persist && persist.save) persist.save({ orgId: S.orgId, base: S.base, cats: S.cats, at: S.menuAt }).catch(e => log.error('iiko keshni saqlash xatosi:', short(e.message)));
    log.log(`iiko menyu: ${S.base.length} taom, ${S.cats.length} kategoriya, ${list.length} ta tashqi menyu`);
    return true;
  }

  // ---------- Stop-list ----------
  async function syncStops() {
    const j = await call('/api/1/stop_lists', { organizationIds: [await ensureOrg()] }, 30000);
    const m = new Map();
    for (const org of j.terminalGroupStopLists || [])
      for (const tg of org.items || [])
        for (const it of tg.items || []) {
          if (!((+it.balance || 0) <= 0) || !it.productId) continue;
          if (!m.has(it.productId)) m.set(it.productId, new Set());
          m.get(it.productId).add(it.sizeId || '');
        }
    S.stops = m; S.stopAt = Date.now(); apply();
  }

  // ---------- Buyurtmani kassaga (stolga) yuborish ----------
  // IIKO_ORDERS=1 boʻlsa yoqiladi. Buyurtma "Доставка" zalidagi stolga ochiladi, oshxonaga oʻzi ketmaydi:
  // kassir koʻrib tasdiqlaydi (iikoWeb da "Автоматическая сервисная печать заказов на стол" oʻchiq turishi kerak).
  const ORDERS = on && /^(1|true|yes)$/i.test(String(E.IIKO_ORDERS || '').trim());
  const SECTION = (E.IIKO_TABLE_SECTION || 'Доставка').trim().toLowerCase();
  const T = { tg: '', tables: [], name: '', at: 0 };
  async function terminalGroup() {
    const fixed = (E.IIKO_TERMINAL_GROUP_ID || '').trim();
    if (fixed) return fixed;
    S.termAt = 0; await syncTerminals();
    if (!S.terminals.length) throw new Error('iiko: terminal guruh topilmadi (kassa Cloud API ga ulanmagan boʻlishi mumkin)');
    return S.terminals[0].id;
  }
  async function deliveryTables(force) {
    if (!force && T.tables.length && Date.now() - T.at < 36e5) return T;
    const tg = await terminalGroup();
    const j = await call('/api/1/reserve/available_restaurant_sections', { terminalGroupIds: [tg], returnSchema: false }, 30000);
    const secs = j.restaurantSections || [];
    const sec = secs.find(s => String(s.name || '').trim().toLowerCase() === SECTION);
    if (!sec) throw new Error(`iiko: "${E.IIKO_TABLE_SECTION || 'Доставка'}" zali topilmadi. Mavjud zallar: ${secs.map(s => s.name).join(', ').slice(0, 300) || 'yoʻq'} (terminal guruh ${tg}; javob: ${JSON.stringify(j).slice(0, 200)})`);
    const tables = (sec.tables || []).filter(t => t && t.id && !t.isDeleted).sort((a, b) => (+a.number || 0) - (+b.number || 0));
    if (!tables.length) throw new Error(`iiko: "${sec.name}" zalida stol yoʻq`);
    Object.assign(T, { tg, tables, name: String(sec.name).trim(), at: Date.now() });
    return T;
  }
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  // iiko buyruq natijasini kutadi: Success / Error (eng koʻpi ~60 soniya)
  async function waitCommand(correlationId) {
    for (let i = 0; i < 20; i++) {
      await sleep(3000);
      const j = await call('/api/1/commands/status', { organizationId: await ensureOrg(), correlationId }, 30000).catch(e => ({ state: 'InProgress', _e: e }));
      if (j.state === 'Success') return { ok: true };
      if (j.state === 'Error') {
        const x = j.exception || {};
        return { ok: false, rejected: true, err: short(x.message || x.description || x.code || JSON.stringify(x)) || 'iiko Error' };
      }
    }
    return { ok: false, err: 'iiko javobini kutish vaqti tugadi (kassa oflayn boʻlishi mumkin)' };
  }
  // o: { id, name, phone, addr, note, fee, total, items:[{ id, sz, n, q, p }] }
  async function createTableOrder(o) {
    if (!ORDERS) throw new Error('IIKO_ORDERS yoqilmagan');
    const org = await ensureOrg();
    // Stollar iiko Cloud dan kelmasa (zallar roʻyxati boʻsh), buyurtma stolsiz ochiladi: kassada umumiy buyurtmalar roʻyxatida chiqadi
    let t, table = null;
    try { t = await deliveryTables(false); table = t.tables[Math.abs(+o.id || 0) % t.tables.length]; }
    catch (e) {
      if (/^(0|false|no)$/i.test(String(E.IIKO_NO_TABLE_FALLBACK || '').trim())) throw e;
      log.error('iiko: stol topilmadi, buyurtma stolsiz yuboriladi —', short(e.message));
      t = { tg: await terminalGroup(), name: 'stolsiz', tables: [] };
    }
    const tbl = table ? { tableIds: [table.id] } : {};
    const info = [`Dostavka bot #${o.id}`, o.name, o.phone, o.addr, o.note && 'Izoh: ' + o.note, o.disc > 0 && `CHEGIRMA ${o.dp}%: ${o.disc} soʻmni qoʻlda ayiring`, o.cbu > 0 && `KESHBEK: ${o.cbu} soʻmni qoʻlda ayiring`, o.fee ? `Yetkazish: ${o.fee} soʻm` : '', o.ps === 'paid' ? payText(o) : `Jami: ${o.total} soʻm (${o.pay || 'Naqd'})`].filter(Boolean).join(' | ').slice(0, 480);
    const items = (o.items || []).filter(i => i.id && i.q > 0).map((i, k) => ({
      type: 'Product', productId: String(i.id), amount: +i.q, price: +i.p,
      ...(i.sz ? { productSizeId: i.sz } : {}),
      ...(k === 0 ? { comment: info } : {}),
    }));
    if (!items.length) throw new Error('Buyurtmada iiko taomi yoʻq');
    const phone = String(o.phone || '').replace(/[^\d+]/g, '');
    const full = {
      externalNumber: String(o.id), ...tbl, items,
      ...(phone ? { phone } : {}),
      ...(o.name ? { customer: { name: String(o.name).slice(0, 60), type: 'one-time' } } : {}),
      externalData: [{ key: 'dostavka', value: info, isPublic: true }],
    };
    const send = order => call('/api/1/order/create', { organizationId: org, terminalGroupId: t.tg, order }, 60000);
    let j;
    try { j = await send(full); }
    catch (e) {
      if (e.status !== 400) throw e;
      // Ixtiyoriy maydonlar sabab 400 boʻlsa, minimal shakl bilan qayta urinamiz (maʼlumot taom izohida qoladi)
      log.error('iiko order/create 400, minimal shakl bilan qayta:', short(e.message));
      j = await send({ externalNumber: String(o.id), ...tbl, items });
    }
    const res = { table: table ? (table.number || table.name || '') : '', section: t.name, orderId: (j.orderInfo || {}).id || '', correlationId: j.correlationId || '' };
    const ci = j.orderInfo && j.orderInfo.creationStatus;
    if (ci === 'Error') { const x = j.orderInfo.errorInfo || {}; throw Object.assign(new Error(short(x.message || x.description || 'iiko Error')), res); }
    if (ci !== 'Success' && res.correlationId) {
      const w = await waitCommand(res.correlationId);
      if (!w.ok) throw Object.assign(new Error(w.err), res);
    }
    return res;
  }

  // ---------- Chegirma turi (iikoOffice'da yaratiladi) ----------
  // Nomida "bot" soʻzi bor, "erkin summa" (FlexibleSum) turi ishlatiladi: bot aniq summani yuboradi.
  // Foizli tur ishlatilmaydi — kassir keyin qoʻshadigan DOSTAVKA XIZMAT ham arzonlashib ketardi.
  const DISC_ID = (E.IIKO_DISCOUNT_ID || '').trim();
  const D = { id: '', name: '', at: 0, err: '' };
  const discMatch = i => (DISC_ID ? i.id === DISC_ID : /(^|[^a-zа-яё])(bot|бот)([^a-zа-яё]|$)/i.test(i.name || ''));
  async function syncDiscount() {
    const seen = [], errs = [];
    let x = null;
    try {
      const j = await call('/api/1/discounts', { organizationIds: [await ensureOrg()] }, 30000);
      const all = [].concat(...(j.discounts || []).map(o => o.items || [])).filter(i => i && i.id && !i.isDeleted);
      seen.push(...all.map(i => `${i.name} (${i.mode})`));
      x = all.find(i => discMatch(i) && i.mode === 'FlexibleSum');
    } catch (e) { errs.push(short(e.message)); }
    // Eski maʼlumotnoma boʻsh qaytsa — yangisi. Unda "mode" yoʻq: tur mos kelmasa, iiko buyurtmada rad etadi va u chegirmasiz ketadi
    if (!x && !seen.length) {
      try {
        const j = await call('/api/nomenclature/v1/discount-type/list', { limit: 1000, offset: 0 }, 30000);
        const all = (j.items || []).filter(i => i && i.id && !i.isDeleted);
        seen.push(...all.map(i => i.name + (i.activated === false ? ' (oʻchiq)' : '')));
        x = all.find(i => discMatch(i) && i.activated !== false);
      } catch (e) { errs.push(short(e.message)); }
    }
    if (x) Object.assign(D, { id: x.id, name: x.name || x.id, at: Date.now(), err: '' });
    // Vaqtinchalik tarmoq xatosi avval topilgan turni oʻchirib yubormasin
    else if (errs.length && D.id) D.at = Date.now();
    else Object.assign(D, { id: '', name: '', at: Date.now(), err: [seen.length || !errs.length ? `Mos chegirma turi topilmadi. iiko'da bor: ${seen.join(', ').slice(0, 300) || 'yoʻq'}` : '', ...errs].filter(Boolean).join(' | ') });
    return D.id;
  }

  // ---------- Dostavka buyurtmasi (/api/1/deliveries/create) ----------
  // IIKO_ORDER_MODE=delivery boʻlsa buyurtma stolga emas, kassadagi "Доставка" ekraniga
  // tasdiqlanmagan (Неподтв.) dostavka sifatida tushadi. Boʻlmasa eski usul (stol) ishlaydi.
  // Standart: "Самовывоз". "Доставка курьером" faqat IIKO_DELIVERY_SERVICE=courier boʻlsa yoqiladi —
  // iiko kuryer dostavkasida koʻcha maʼlumotnomasidan koʻcha talab qiladi, u hali sozlanmagan
  // (koʻchasiz buyurtmada kassada "ГОТОВИТЬ" tugmasi oʻchiq qoladi).
  const MODE = /^delivery$/i.test(String(E.IIKO_ORDER_MODE || '').trim()) ? 'delivery' : 'table';
  const PICKUP = !/^(courier|kuryer|delivery)$/i.test(String(E.IIKO_DELIVERY_SERVICE || '').trim());
  function orderItems(o) {
    const items = (o.items || []).filter(i => i.id && i.q > 0).map(i => ({
      type: 'Product', productId: String(i.id), amount: +i.q, price: +i.p,
      ...(i.sz ? { productSizeId: i.sz } : {}),
    }));
    if (!items.length) throw new Error('Buyurtmada iiko taomi yoʻq');
    return items;
  }
  // Kassa printerlari Oʻzbekcha ʻ/ʼ belgilarini "?" qilib chiqaradi — oddiy apostrofga almashtiramiz.
  const printable = s => String(s == null ? '' : s).replace(/[\u02BB\u02BC\u2018\u2019\u0060\u00B4]/g, "'");
  // Yetkazish xizmati (iiko'dagi DOSTAVKA XIZMAT) buyurtmaga miqdor bilan qoʻshiladi: 7500 soʻm = 1,5 × 5000.
  // service() — paneldagi sozlama {on, id, price}. Qoʻshish shart emas boʻlsa null, summani aniq chiqarib boʻlmasa {item: null}
  function serviceItem(o) {
    const s = service(), fee = +o.fee || 0;
    if (!s || !s.on || !s.id || !(+s.price > 0) || o.pk || fee <= 0) return null;
    const amount = Math.round(fee / s.price * 1000) / 1000;
    const exact = amount > 0 && amount < 1000 && Math.abs(amount * s.price - fee) < 0.5;
    return { item: exact ? { type: 'Product', productId: String(s.id), amount, price: +s.price } : null };
  }
  // Yetkazish haqi va jami summa izohga yozilmaydi (summa buyurtma ichida va "Итого к оплате" da koʻrinadi).
  // serviced: true — xizmatni bot qoʻshdi, false — qoʻsha olmadi, undefined — avtomatik qoʻshish oʻchiq yoki kerak emas
  const orderInfo = (o, applied, serviced) => printable([`Dostavka bot #${o.id}`, serviced === true && "Dostavka xizmati QO'SHILGAN, qayta qo'shilmasin", serviced === false && `DIQQAT: dostavka xizmati ${o.fee} so'mni qo'lda qo'shing`, o.pk && "OLIB KETISH 1-xonadan, dostavka xizmati qo'shilmasin", o.ps === 'paid' && payText(o), o.disc > 0 && (applied ? `Birinchi buyurtma: chegirma ${o.dp}% berildi` : `DIQQAT: ${o.dp}% chegirma, ${o.disc} so'mni qo'lda ayiring`), o.cbu > 0 && (applied ? `Keshbek ${o.cbu} so'm ayirildi` : `DIQQAT: keshbek ${o.cbu} so'mni qo'lda ayiring`), o.name, o.phone, !o.pk && o.addr, o.note && 'Izoh: ' + o.note, o.ps !== 'paid' && payText(o)].filter(Boolean).join(' | '));
  async function createDeliveryOrder(o) {
    if (!ORDERS) throw new Error('IIKO_ORDERS yoqilmagan');
    const org = await ensureOrg();
    const tg = await terminalGroup();
    const items = orderItems(o);
    // Chegirma va keshbek kassaga bitta summa boʻlib boradi
    const cut = (+o.disc || 0) + (+o.cbu || 0);
    const discId = cut > 0 ? (D.id || await syncDiscount()) : '';
    // iiko telefonni +998901234567 koʻrinishida kutadi
    const phone = String(o.phone || '').replace(/[^\d+]/g, '');
    if (!/^\+?\d{8,40}$/.test(phone)) throw new Error('Dostavka uchun mijoz telefoni kerak');
    const pickup = PICKUP || !!o.pk;
    const service = pickup ? 'DeliveryByClient' : 'DeliveryByCourier';
    const base = {
      externalNumber: String(o.id).slice(0, 50),
      phone: phone.startsWith('+') ? phone : '+' + phone,
      orderServiceType: service,
      // Dostavkada iiko anonim (one-time) mijozni qabul qilmaydi: mijoz telefon boʻyicha bazada topiladi yoki yaratiladi
      customer: { name: String(o.name || 'Mijoz').slice(0, 60), type: 'regular', gender: 'NotSpecified' },
      items,
    };
    const coords = o.lat != null && o.lng != null ? { coordinates: { latitude: +o.lat, longitude: +o.lng } } : {};
    const note = String(o.addr || '').slice(0, 500);
    // Kuryer uchun manzil: avval koordinata + izoh, iiko rad etsa — matnli (legacy) manzil bilan qayta
    const points = pickup ? [null] : [
      { ...coords, comment: note },
      { ...coords, comment: note, address: { type: 'legacy', street: { name: (note || 'Manzil izohda').slice(0, 60), city: '' }, house: '-' } },
    ];
    const send = order => call('/api/1/deliveries/create', { organizationId: org, terminalGroupId: tg, order }, 60000);
    const svc = serviceItem(o);
    const attempt = async (withDisc, withSvc) => {
      const serviced = svc ? withSvc : undefined;
      const body = { ...base, ...(withSvc ? { items: [...items, svc.item] } : {}), comment: orderInfo(o, withDisc, serviced).slice(0, 480), ...(withDisc ? { discountsInfo: { discounts: [{ type: 'RMS', discountTypeId: discId, sum: cut }] } } : {}) };
      let j, last;
      for (const p of points) {
        try { j = await send(p ? { ...body, deliveryPoint: p } : body); break; }
        catch (e) {
          last = e;
          if (e.status !== 400) throw e;
          log.error('iiko deliveries/create 400, boshqa manzil shakli bilan qayta:', short(e.message));
        }
      }
      if (!j) throw last;
      const res = { kind: 'delivery', service, section: pickup ? 'Самовывоз' : 'Доставка', table: '', discounted: withDisc, ...(svc ? { serviced } : {}), orderId: (j.orderInfo || {}).id || '', correlationId: j.correlationId || '' };
      const ci = j.orderInfo && j.orderInfo.creationStatus;
      if (ci === 'Error') { const x = j.orderInfo.errorInfo || {}; throw Object.assign(new Error(short(x.message || x.description || 'iiko Error')), res, { rejected: true }); }
      if (ci !== 'Success' && res.correlationId) {
        const w = await waitCommand(res.correlationId);
        if (!w.ok) throw Object.assign(new Error(w.err), res, { rejected: w.rejected });
      }
      return res;
    };
    // Xizmat yoki chegirma rad etilsa, buyurtma ularsiz ketadi va kassirga izohda qoʻlda qilish yoziladi
    const d = !!discId, x = !!(svc && svc.item);
    const plans = [[d, x], ...(x ? [[d, false]] : []), ...(d ? [[false, x]] : []), ...(d && x ? [[false, false]] : [])];
    for (let i = 0; ; i++) {
      const [withDisc, withSvc] = plans[i];
      try {
        return await attempt(withDisc, withSvc);
      } catch (e) {
        // Faqat iiko aniq rad etganda qayta yuboramiz (vaqt tugagan boʻlsa — yoʻq, aks holda buyurtma ikkita boʻlib qoladi)
        if (i === plans.length - 1 || (e.status !== 400 && !e.rejected)) throw e;
        log.error(`iiko buyurtmani qabul qilmadi (chegirma: ${withDisc ? 'bor' : 'yoʻq'}, xizmat: ${withSvc ? 'bor' : 'yoʻq'}), boshqacha yuboriladi:`, short(e.message));
        // Xizmatsiz ham oʻtmagan boʻlsa, sabab chegirmada: keyingi buyurtmada tur qaytadan qidiriladi
        if (withDisc && !withSvc) { D.id = ''; D.err = short(e.message); }
      }
    }
  }
  const createOrder = o => (MODE === 'delivery' ? createDeliveryOrder(o) : createTableOrder(o));

  // Admin uchun tekshiruv: terminal guruhlar va zallar boʻyicha iiko ning xom javoblari (kalitlarsiz)
  async function diag(orderIds) {
    const out = {}, cut = o => JSON.parse(JSON.stringify(o == null ? null : o, (k, v) => (k === 'schema' ? '[schema]' : v)));
    const tryIt = async (name, fn) => { try { out[name] = cut(await fn()); } catch (e) { out[name] = { error: String(e.message).slice(0, 400) }; } };
    let org = '';
    await tryIt('organization', async () => { org = await ensureOrg(); return { id: org, name: S.orgName }; });
    await tryIt('terminal_groups', () => call('/api/1/terminal_groups', { organizationIds: [org], includeDisabled: true }));
    const tgs = [].concat(...((out.terminal_groups || {}).terminalGroups || []).map(x => (x.items || []).map(t => t.id)));
    await tryIt('sections', () => call('/api/1/reserve/available_restaurant_sections', { terminalGroupIds: tgs, returnSchema: false }, 30000));
    await tryIt('sections_schema', () => call('/api/1/reserve/available_restaurant_sections', { terminalGroupIds: tgs, returnSchema: true }, 30000));
    await tryIt('reserve_orgs', () => call('/api/1/reserve/available_organizations', { organizationIds: [org] }, 30000));
    await tryIt('reserve_terminals', () => call('/api/1/reserve/available_terminal_groups', { organizationIds: [org] }, 30000));
    if (orderIds && orderIds.length) await tryIt('orders', () => call('/api/1/order/by_id', { organizationIds: [org], orderIds: orderIds.slice(0, 10) }, 30000));
    return out;
  }

  // ---------- Rejalashtirish ----------
  const busy = { m: false, s: false };
  const fail = (what, e) => {
    const msg = `${what}: ${String(e.message).slice(0, 1800)}`;
    if (msg !== S.err) log.error('iiko xatosi —', msg);
    S.err = msg; S.errAt = Date.now();
  };
  async function runMenu(force) {
    if (busy.m) return; busy.m = true;
    try { await syncMenu(force); await syncTerminals().catch(() => {}); await syncDiscount(); if (S.err.startsWith('menyu')) S.err = ''; } catch (e) { fail('menyu', e); } finally { busy.m = false; }
  }
  let stopsPending = false;
  function notifyStops() {
    stopsPending = true;
    void runStops();
  }
  async function runStops() {
    if (busy.s) return; busy.s = true;
    try {
      do {
        stopsPending = false;
        try {
          await syncStops();
          if (S.err.startsWith('stop-list')) S.err = '';
        } catch (e) { fail('stop-list', e); }
      } while (stopsPending);
    } finally { busy.s = false; }
  }
  async function start() {
    if (!on) return;
    if (persist && persist.load) {
      try {
        const c = await persist.load();
        if (c && Array.isArray(c.base) && c.base.length) {
          S.base = c.base; S.cats = c.cats || []; S.revision = c.revision ?? null; S.menuAt = c.at || 0;
          if (!S.orgId && c.orgId) S.orgId = c.orgId;
          apply(); log.log(`iiko: keshdan ${S.base.length} taom yuklandi`);
        }
      } catch (e) { log.error('iiko keshni oʻqish xatosi:', short(e.message)); }
    }
    S.loaded = true;
    // Birinchi marta toʻliq yuklab olamiz (kesh eski boʻlishi mumkin), keyin revision orqali
    runMenu(true).then(runStops).then(() => {
      setInterval(() => runMenu(false), MENU_MS).unref();
      setInterval(runStops, STOP_MS).unref();
    });
  }
  async function refresh() { await runMenu(true); await runStops(); return status(); }

  const status = () => ({
    on, orders: ORDERS, mode: MODE, pickup: PICKUP, ready: S.base.length > 0, org: S.orgName || S.orgId, revision: S.revision,
    items: S.base.length, cats: S.cats.length, stopped: S.menu.filter(x => x.stop).length,
    menuAt: S.menuAt, stopAt: S.stopAt, err: S.err, errAt: S.errAt, skipped: S.skipped, terminals: S.terminals.length,
    discount: D.name, discountErr: D.err,
  });

  return {
    on, orders: ORDERS, mode: MODE, start, refresh, status, notifyStops, createOrder, createTableOrder, createDeliveryOrder, deliveryTables, diag,
    menu: () => S.menu,
    cats: () => S.cats,
    find: id => S.menu.find(x => x.id === String(id)),
    imgOrigins: () => [...S.imgHosts],
  };
};
