'use strict';
// iiko Cloud API integratsiyasi: menyu (kategoriya, taom, narx) va stop-listni iiko'dan oladi va keshlaydi.
// Maxfiy kalitlar FAQAT environment o'zgaruvchilaridan o'qiladi (IIKO_APP_ID, IIKO_CLIENT_SECRET, IIKO_API_KEY).
// Bu bosqichda faqat o'qish: buyurtma iiko'ga yuborilmaydi.
module.exports = function createIiko({ env: E, persist, log = console }) {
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

  // ---------- Menyu ----------
  const bySort = (a, b) => (a.order ?? 1e9) - (b.order ?? 1e9);
  function build(nom) {
    const sk = { group: 0, product: 0, noPrice: 0, noCategory: 0 };
    const cat = new Map();
    for (const g of [...(nom.groups || [])].sort(bySort)) {
      if (g.isDeleted || g.isIncludedInMenu === false || g.isGroupModifier === true || !g.name) { sk.group++; continue; }
      cat.set(g.id, { name: String(g.name).trim().slice(0, 30), items: [] });
    }
    const hosts = new Set();
    for (const p of [...(nom.products || [])].sort(bySort)) {
      if (p.isDeleted || !['Dish', 'Goods'].includes(p.type) || !p.name) { sk.product++; continue; }
      const sp = (p.sizePrices || []).find(x => x && x.price && x.price.isIncludedInMenu !== false && +x.price.currentPrice > 0);
      if (!sp) { sk.noPrice++; continue; }
      const c = cat.get(p.parentGroup);
      if (!c) { sk.noCategory++; continue; }
      const img = (p.imageLinks || []).find(u => /^https:\/\/[\w.-]+(:\d+)?\//i.test(u || '')) || '';
      if (img) hosts.add(new URL(img).origin);
      c.items.push({
        id: String(p.id), n: String(p.name).trim().slice(0, 60), c: c.name,
        p: Math.round(+sp.price.currentPrice), d: String(p.description || '').trim().slice(0, 300),
        a: 1, img, sz: sp.sizeId || '',
      });
    }
    const cats = [], base = [];
    for (const c of cat.values()) if (c.items.length) { if (!cats.includes(c.name)) cats.push(c.name); base.push(...c.items); }
    return { base, cats, sk, hosts };
  }

  function stopped(x) {
    const s = S.stops.get(x.id);
    return !!s && (s.has('') || s.has(x.sz));
  }
  function apply() { S.menu = S.base.map(x => ({ ...x, stop: stopped(x) ? 1 : 0 })); }

  async function syncMenu(force) {
    const org = await ensureOrg();
    const inc = !force && S.revision != null && S.base.length;
    let nom = await call('/api/1/nomenclature', { organizationId: org, ...(inc ? { startRevision: S.revision } : {}) });
    if (inc && !(nom.products && nom.products.length)) {
      if (nom.revision === S.revision) { S.menuAt = Date.now(); return false; } // oʻzgarmagan
      nom = await call('/api/1/nomenclature', { organizationId: org }); // revision oʻzgargan, lekin toʻliq maʼlumot kelmadi
    }
    const r = build(nom);
    if (!r.base.length && S.base.length) throw new Error('iiko menyusi boʻsh keldi, eski keshdan foydalaniladi');
    S.base = r.base; S.cats = r.cats; S.skipped = r.sk; S.imgHosts = r.hosts;
    S.revision = nom.revision ?? null; S.menuAt = Date.now();
    apply();
    if (persist && persist.save) persist.save({ revision: S.revision, orgId: S.orgId, base: S.base, cats: S.cats, at: S.menuAt }).catch(e => log.error('iiko keshni saqlash xatosi:', short(e.message)));
    log.log(`iiko menyu: ${S.base.length} taom, ${S.cats.length} kategoriya, revision ${S.revision}`);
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

  // ---------- Rejalashtirish ----------
  const busy = { m: false, s: false };
  const fail = (what, e) => {
    const msg = `${what}: ${short(e.message)}`;
    if (msg !== S.err) log.error('iiko xatosi —', msg);
    S.err = msg; S.errAt = Date.now();
  };
  async function runMenu(force) {
    if (busy.m) return; busy.m = true;
    try { await syncMenu(force); await syncTerminals().catch(() => {}); if (S.err.startsWith('menyu')) S.err = ''; } catch (e) { fail('menyu', e); } finally { busy.m = false; }
  }
  async function runStops() {
    if (busy.s) return; busy.s = true;
    try { await syncStops(); if (S.err.startsWith('stop-list')) S.err = ''; } catch (e) { fail('stop-list', e); } finally { busy.s = false; }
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
    on, ready: S.base.length > 0, org: S.orgName || S.orgId, revision: S.revision,
    items: S.base.length, cats: S.cats.length, stopped: S.menu.filter(x => x.stop).length,
    menuAt: S.menuAt, stopAt: S.stopAt, err: S.err, errAt: S.errAt, skipped: S.skipped, terminals: S.terminals.length,
  });

  return {
    on, start, refresh, status,
    menu: () => S.menu,
    cats: () => S.cats,
    find: id => S.menu.find(x => x.id === String(id)),
    imgOrigins: () => [...S.imgHosts],
  };
};
