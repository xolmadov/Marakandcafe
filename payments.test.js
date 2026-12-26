'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createPayments } = require('./payments');

const env = { CLICK_SERVICE_ID: '11', CLICK_MERCHANT_ID: '22', CLICK_SECRET_KEY: 'ck', PAYME_MERCHANT_ID: 'pm', PAYME_KEY: 'pk' };
const md5 = s => crypto.createHash('md5').update(s).digest('hex');
const basic = k => 'Basic ' + Buffer.from('Paycom:' + k).toString('base64');
function clickReq(x, key = 'ck') {
  const b = { click_trans_id: '900', service_id: '11', click_paydoc_id: '5', merchant_trans_id: '1001', amount: '35000.00', action: '0', error: '0', error_note: '', sign_time: '2026-12-18 03:00:00', ...x };
  b.sign_string = md5(b.click_trans_id + b.service_id + key + b.merchant_trans_id + (b.action === '1' ? b.merchant_prepare_id : '') + b.amount + b.action + b.sign_time);
  return b;
}
function setup(over = {}) {
  const s = { t: 1e12, paid: [], back: [], saveFails: false };
  s.o = { id: 1001, t: s.t, st: 0, ps: 'wait', pay: 'Click', total: 35000, fee: 5000, log: [], k: 'x', ...over };
  s.p = createPayments({ env, orders: () => [s.o], now: () => s.t, log: { error() {} }, save: async () => { if (s.saveFails) throw new Error('db'); }, onPaid: async o => { s.paid.push(o.id); }, onRefund: async o => { s.back.push(o.id); } });
  s.rpc = (method, params, key = 'pk') => s.p.payme(JSON.stringify({ id: 1, method, params }), basic(key));
  return s;
}
const acc = { account: { order_id: '1001' }, amount: 3500000 };

test('Click: prepare va complete buyurtmani bir marta toʻlangan qiladi', async () => {
  const s = setup(), a = await s.p.click(clickReq());
  assert.equal(a.error, 0);
  const c = clickReq({ action: '1', merchant_prepare_id: String(a.merchant_prepare_id) });
  assert.equal((await s.p.click(c)).error, 0);
  assert.equal((await s.p.click(c)).error, -4);
  assert.equal((await s.p.click(clickReq({ click_trans_id: '901' }))).error, -4);
  assert.deepEqual([s.o.ps, s.o.pay, s.paid.length], ['paid', 'Click', 1]);
});
test('Click: soxta imzo, summa, buyurtma va prepare id rad etiladi', async () => {
  const s = setup();
  assert.equal((await s.p.click(clickReq({}, 'boshqa'))).error, -1);
  assert.equal((await s.p.click({ ...clickReq(), amount: '1' })).error, -1);
  assert.equal((await s.p.click(clickReq({ amount: '100' }))).error, -2);
  assert.equal((await s.p.click(clickReq({ merchant_trans_id: '7' }))).error, -5);
  assert.equal((await s.p.click(clickReq({ action: '5' }))).error, -3);
  assert.equal((await s.p.click({})).error, -8);
  assert.equal((await s.p.click(clickReq({ action: '1', merchant_prepare_id: '1' }))).error, -6);
  assert.equal(s.o.ps, 'wait');
});
test('Click: xato yoki bekor boʻlgan buyurtmada complete -9 qaytaradi', async () => {
  const s = setup(), a = await s.p.click(clickReq());
  const c = x => clickReq({ action: '1', merchant_prepare_id: String(a.merchant_prepare_id), ...x });
  assert.equal((await s.p.click(c({ error: '-5017' }))).error, -9);
  assert.equal((await s.p.click(c())).error, -9);
  const s2 = setup(), a2 = await s2.p.click(clickReq());
  s2.o.st = 4;
  assert.equal((await s2.p.click(clickReq({ action: '1', merchant_prepare_id: String(a2.merchant_prepare_id) }))).error, -9);
  assert.equal(s.paid.length + s2.paid.length, 0);
});
test('Baza saqlamasa toʻlov tasdiqlanmaydi, qayta urinish oʻtadi', async () => {
  const s = setup(), a = await s.p.click(clickReq());
  const c = clickReq({ action: '1', merchant_prepare_id: String(a.merchant_prepare_id) });
  s.saveFails = true;
  assert.equal((await s.p.click(c)).error, -7);
  assert.equal(s.o.ps, 'wait');
  s.saveFails = false;
  assert.equal((await s.p.click(c)).error, 0);
});
test('Payme: sinov muhiti 1-ssenariy (tekshirish, yaratish, bekor qilish)', async () => {
  const s = setup();
  assert.equal((await s.rpc('CheckPerformTransaction', acc, 'xato')).error.code, -32504);
  assert.equal((await s.p.payme('{}', undefined)).error.code, -32504);
  assert.equal((await s.rpc('CheckPerformTransaction', { ...acc, amount: 1 })).error.code, -31001);
  const no = (await s.rpc('CreateTransaction', { id: 'a', time: 5, amount: 3500000, account: { order_id: '5' } })).error;
  assert.equal(no.code, -31050); assert.equal(no.data, 'order_id'); assert.ok(no.message.uz);
  assert.deepEqual((await s.rpc('CheckPerformTransaction', acc)).result, { allow: true });
  const one = (await s.rpc('CreateTransaction', { id: 'a', time: 5, ...acc })).result;
  assert.equal(one.state, 1);
  assert.deepEqual((await s.rpc('CreateTransaction', { id: 'a', time: 5, ...acc })).result, one);
  assert.equal((await s.rpc('CreateTransaction', { id: 'b', time: 6, ...acc })).error.code, -31052);
  assert.equal((await s.rpc('CheckPerformTransaction', acc)).error.code, -31052);
  const x = (await s.rpc('CancelTransaction', { id: 'a', reason: 3 })).result;
  assert.equal(x.state, -1);
  assert.deepEqual((await s.rpc('CheckPerformTransaction', acc)).result, { allow: true });
  assert.deepEqual((await s.rpc('CancelTransaction', { id: 'a', reason: 3 })).result, x);
  const ch = (await s.rpc('CheckTransaction', { id: 'a' })).result;
  assert.deepEqual([ch.state, ch.reason, ch.perform_time], [-1, 3, 0]);
  assert.equal((await s.rpc('PerformTransaction', { id: 'a' })).error.code, -31008);
  assert.equal((await s.rpc('CheckTransaction', { id: 'yoʻq' })).error.code, -31003);
  assert.equal((await s.rpc('toString', {})).error.code, -32601);
  assert.equal(s.back.length, 0);
});
test('Payme: sinov muhiti 2-ssenariy (toʻlash va pulni qaytarish)', async () => {
  const s = setup();
  await s.rpc('CreateTransaction', { id: 'a', time: 5, ...acc });
  const done = (await s.rpc('PerformTransaction', { id: 'a' })).result;
  assert.equal(done.state, 2);
  s.t += 1000;
  assert.deepEqual((await s.rpc('PerformTransaction', { id: 'a' })).result, done);
  assert.deepEqual([s.o.ps, s.o.pay, s.paid.length], ['paid', 'Payme', 1]);
  assert.equal((await s.rpc('CreateTransaction', { id: 'c', time: 9, ...acc })).error.code, -31051);
  const st = (await s.rpc('GetStatement', { from: 5, to: 5 })).result.transactions;
  assert.equal(st.length, 1); assert.equal(st[0].amount, 3500000); assert.equal(st[0].account.order_id, '1001');
  assert.equal((await s.rpc('GetStatement', { from: 6, to: 9 })).result.transactions.length, 0);
  assert.equal((await s.rpc('CancelTransaction', { id: 'a', reason: 5 })).result.state, -2);
  await s.rpc('CancelTransaction', { id: 'a', reason: 5 });
  assert.deepEqual([s.o.ps, s.back.length], ['back', 1]);
});
test('Payme: bir vaqtda kelgan ikki tranzaksiyadan bittasi ochiladi, 12 soatdan keyin bekor', async () => {
  const s = setup();
  const r = await Promise.all(['a', 'b'].map(id => s.rpc('CreateTransaction', { id, time: 5, ...acc })));
  assert.deepEqual(r.map(x => (x.error ? x.error.code : x.result.state)), [1, -31052]);
  s.t += 43200001;
  assert.equal((await s.rpc('PerformTransaction', { id: 'a' })).error.code, -31008);
  const c = (await s.rpc('CheckTransaction', { id: 'a' })).result;
  assert.deepEqual([c.state, c.reason], [-1, 4]);
});
test('Ikki tizimda birga toʻlansa, faqat birinchisi oʻtadi', async () => {
  const s = setup(), a = await s.p.click(clickReq());
  await s.rpc('CreateTransaction', { id: 'a', time: 5, ...acc });
  await s.rpc('PerformTransaction', { id: 'a' });
  assert.equal((await s.p.click(clickReq({ action: '1', merchant_prepare_id: String(a.merchant_prepare_id) }))).error, -9);
  assert.equal(s.paid.length, 1);
});
test('Muddat: 30 daqiqa, toʻlov ketayotgan boʻlsa kutiladi', async () => {
  const s = setup();
  s.t += 29 * 60000; assert.equal(s.p.expired().length, 0);
  await s.rpc('CreateTransaction', { id: 'a', time: 5, ...acc });
  s.t += 5 * 60000; assert.equal(s.p.expired().length, 0);
  s.t += 10 * 60000; assert.equal(s.p.expired().length, 1);
});
test('Havolalar summa va buyurtma raqamini oladi; naqd buyurtma toʻlovga ochilmaydi', async () => {
  const s = setup(), l = s.p.links(s.o, { back: 'https://t.me/bot', lang: 'ru' });
  const c = new URL(l.click).searchParams;
  assert.deepEqual([c.get('amount'), c.get('transaction_param'), c.get('service_id')], ['35000.00', '1001', '11']);
  assert.equal(Buffer.from(l.payme.split('/').at(-1), 'base64').toString(), 'm=pm;ac.order_id=1001;a=3500000;l=ru;c=https://t.me/bot');
  const cash = setup({ ps: undefined });
  assert.equal((await cash.p.click(clickReq())).error, -5);
});

// ---------- Butun server: buyurtma → toʻlov → admin chati ----------
test('Server: toʻlanmagan buyurtma oshxonaga bormaydi, toʻlangach bir marta boradi', async t => {
  const sent = [], tg = http.createServer((q, r) => { let d = ''; q.on('data', c => { d += c; }); q.on('end', () => { const m = q.url.split('/').at(-1); if (m === 'sendMessage') sent.push(JSON.parse(d)); setTimeout(() => r.end(JSON.stringify({ ok: true, result: m === 'getUpdates' ? [] : { message_id: sent.length, username: 'testbot' } })), m === 'getUpdates' ? 500 : 0); }); });
  await new Promise(r => tg.listen(0, r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mk-')), port = 20000 + (process.pid % 20000), base = 'http://127.0.0.1:' + port;
  const start = async () => {
    const p = spawn(process.execPath, [path.join(__dirname, 'server.js')], { env: { PATH: process.env.PATH, ...env, PORT: String(port), DATA_DIR: dir, ADMIN_PASSWORD: 'parol-parol-1', SECRET: 's', BOT_TOKEN: '1:x', CHAT_ID: '-100', TG_API: 'http://127.0.0.1:' + tg.address().port }, stdio: 'ignore' });
    for (let i = 0; i < 100; i++) { try { if ((await fetch(base + '/healthz')).ok) break; } catch { await new Promise(r => setTimeout(r, 50)); } }
    return p;
  };
  let srv = await start();
  t.after(() => { srv.kill('SIGKILL'); tg.closeAllConnections(); tg.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const post = async (u, b, h) => { const r = await fetch(base + u, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(b) }); return { s: r.status, h: r.headers, j: await r.json() }; };
  const form = async b => (await fetch(base + '/api/pay/click', { method: 'POST', body: new URLSearchParams(b) })).json();
  const order = { name: 'Ali', phone: '+998901234567', addr: 'Navoiy 3', lat: 40.9, lng: 72.26, items: [{ id: 1, q: 1 }] };
  const aboutOrder = id => sent.filter(m => String(m.chat_id) === '-100' && m.text.includes(`Buyurtma #${id}<`));
  const wait = () => new Promise(r => setTimeout(r, 250));

  const cookie = (await post('/api/login', { password: 'parol-parol-1' })).h.get('set-cookie').split(';')[0];
  assert.equal((await post('/api/order', { ...order, pay: 'click' })).s, 409, 'sozlama oʻchiq: mijozga yopiq');
  assert.deepEqual((await (await fetch(base + '/api/cfg')).json()).pay, []);
  assert.deepEqual((await (await fetch(base + '/api/cfg', { headers: { cookie } })).json()).pay, ['click', 'payme'], 'admin sinay oladi');
  const data = async () => (await fetch(base + '/api/admin/data', { headers: { cookie } })).json();
  await post('/api/admin/settings', { settings: { payOn: 1 } }, { cookie });

  const a = (await post('/api/order', { ...order, pay: 'click' })).j;
  assert.equal(a.ps, 'wait'); assert.ok(a.fee > 0); assert.equal(a.total, a.sub + a.fee);
  await wait(); assert.equal(aboutOrder(a.id).length, 0);
  assert.equal((await post('/api/admin/status', { id: a.id, action: 'acc', version: 1 }, { cookie })).s, 409);
  assert.equal((await fetch(`${base}/api/pay/status?id=${a.id}&k=xato`)).status, 404);
  const req = x => clickReq({ merchant_trans_id: String(a.id), amount: String(a.total), ...x });
  const p = await form(req());
  // Server toʻlov oʻrtasida qayta yonsa ham tranzaksiya saqlanib qoladi
  srv.kill('SIGKILL'); srv = await start();
  const c = await Promise.all([1, 2].map(() => form(req({ action: '1', merchant_prepare_id: String(p.merchant_prepare_id) }))));
  assert.deepEqual(c.map(x => x.error).sort(), [-4, 0]);
  await wait();
  assert.equal(aboutOrder(a.id).length, 1); assert.match(aboutOrder(a.id)[0].text, /TOʻLANGAN/);
  const st = await (await fetch(`${base}/api/pay/status?id=${a.id}&k=${a.k}`)).json();
  assert.equal(st.ps, 'paid'); assert.equal(st.links, undefined);

  // Toʻlangan buyurtma bekor qilinsa — admin pul qaytarish haqida ogohlantiriladi
  const o = (await data()).orders.find(x => x.id === a.id);
  assert.equal((await post('/api/admin/status', { id: a.id, action: 'cx', version: o.log.length }, { cookie })).s, 200);
  assert.ok(sent.some(m => /kabinetidan qaytaring/.test(m.text)));

  // Mijoz bekor qilgan toʻlanmagan buyurtma statistikaga kirmaydi; naqd buyurtma avvalgidek darhol ketadi
  const b = (await post('/api/order', { ...order, pay: 'payme' })).j;
  assert.equal((await post('/api/pay/cancel', { id: b.id, k: b.k })).j.st, 4);
  const n = (await post('/api/order', { ...order, pay: 'Naqd' })).j;
  await wait();
  assert.equal(aboutOrder(b.id).length, 0); assert.equal(aboutOrder(n.id).length, 1); assert.doesNotMatch(aboutOrder(n.id)[0].text, /TOʻLANGAN/);
  assert.equal((await data()).today.c, 1);
});

// ---------- Keshbek va olib ketish bilan birga ----------
test('Server: keshbek toʻlanmagan, bekor boʻlgan va qaytarilgan buyurtmada balansga qaytadi', async t => {
  const sent = [], tg = http.createServer((q, r) => { let d = ''; q.on('data', c => { d += c; }); q.on('end', () => { const m = q.url.split('/').at(-1); if (m === 'sendMessage') sent.push(JSON.parse(d)); setTimeout(() => r.end(JSON.stringify({ ok: true, result: m === 'getUpdates' ? [] : { message_id: sent.length, username: 'testbot' } })), m === 'getUpdates' ? 500 : 0); }); });
  await new Promise(r => tg.listen(0, r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mk-')), port = 40000 + (process.pid % 20000), base = 'http://127.0.0.1:' + port;
  const start = async () => {
    const p = spawn(process.execPath, [path.join(__dirname, 'server.js')], { env: { PATH: process.env.PATH, ...env, PORT: String(port), DATA_DIR: dir, ADMIN_PASSWORD: 'parol-parol-1', SECRET: 's', BOT_TOKEN: '1:x', CHAT_ID: '-100', TG_API: 'http://127.0.0.1:' + tg.address().port }, stdio: 'ignore' });
    for (let i = 0; i < 100; i++) { try { if ((await fetch(base + '/healthz')).ok) break; } catch { await new Promise(r => setTimeout(r, 50)); } }
    return p;
  };
  let srv = await start();
  t.after(() => { srv.kill('SIGKILL'); tg.closeAllConnections(); tg.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const q = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id: 777, first_name: 'Ali' }) });
  const str = [...q].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => k + '=' + v).join('\n');
  q.set('hash', crypto.createHmac('sha256', crypto.createHmac('sha256', 'WebAppData').update('1:x').digest()).update(str).digest('hex'));
  const me = { 'x-tg-init': q.toString() };
  const post = async (u, b, h) => { const r = await fetch(base + u, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(b) }); return { s: r.status, h: r.headers, j: await r.json() }; };
  const cookie = (await post('/api/login', { password: 'parol-parol-1' })).h.get('set-cookie').split(';')[0], adm = { cookie };
  const data = async () => (await fetch(base + '/api/admin/data', { headers: adm })).json();
  const get = async id => (await data()).orders.find(o => o.id === id);
  const bal = async () => (await data()).cb.sum;
  const act = async (id, action) => (await post('/api/admin/status', { id, action, version: (await get(id)).log.length }, adm)).s;
  const deliver = async id => { for (const a of ['acc', 'cook', 'rdy', 'dl']) assert.equal(await act(id, a), 200, a); };
  const rpc = async (method, params) => (await fetch(base + '/api/pay/payme', { method: 'POST', headers: { authorization: basic('pk') }, body: JSON.stringify({ id: 1, method, params }) })).json();
  const order = x => post('/api/order', { name: 'Ali', phone: '+998901234567', pk: 1, items: [{ id: 1, q: 5 }], ...x }, me);
  const wait = () => new Promise(r => setTimeout(r, 250));
  const payAll = async (o, id) => { const a = { account: { order_id: String(o.id) }, amount: o.total * 100 }; assert.equal((await rpc('CreateTransaction', { id, time: Date.now(), ...a })).result.state, 1); assert.equal((await rpc('PerformTransaction', { id })).result.state, 2); await wait(); };
  await post('/api/admin/settings', { settings: { payOn: 1, pkOn: 1, cbOn: 1, cbPct1: 10 } }, adm);

  // Keshbek yigʻamiz
  const first = (await order({ pay: 'Naqd' })).j;
  await deliver(first.id);
  const B = await bal();
  assert.equal(B, Math.round(first.total / 1000) * 100);

  // Mijoz bekor qilsa — qaytadi, ikki marta bosilsa ham bir marta
  const a = (await order({ pay: 'click', cbu: B })).j;
  assert.equal(a.ps, 'wait'); assert.equal(a.fee, 0); assert.equal(a.cbu, B); assert.equal(a.total, a.sub - B); assert.equal(await bal(), 0);
  assert.equal(new URL(a.links.click).searchParams.get('amount'), a.total.toFixed(2));
  await post('/api/pay/cancel', { id: a.id, k: a.k }); await post('/api/pay/cancel', { id: a.id, k: a.k });
  assert.equal(await bal(), B);

  // 30 daqiqada toʻlanmasa — server qayta yonganda ham qaytadi
  const e = (await order({ pay: 'payme', cbu: B })).j;
  assert.equal(await bal(), 0);
  await wait(); srv.kill('SIGKILL');
  const f = path.join(dir, fs.readdirSync(dir).find(n => n.endsWith('.json'))), db = JSON.parse(fs.readFileSync(f, 'utf8'));
  db.orders.find(o => o.id === e.id).t -= 31 * 60000; fs.writeFileSync(f, JSON.stringify(db));
  srv = await start(); await wait();
  assert.equal((await get(e.id)).st, 4); assert.equal(await bal(), B);

  // Toʻlangan olib ketish: xabarlarda "toʻlov 1-xonada" yozilmaydi, keshbek toʻlangan summadan
  const p = (await order({ pay: 'payme', cbu: B })).j;
  await payAll(p, 'p1');
  const msg = sent.find(m => String(m.chat_id) === '-100' && m.text.includes(`Buyurtma #${p.id}<`)).text;
  assert.match(msg, /OLIB KETISH/); assert.match(msg, /TOʻLANGAN/); assert.doesNotMatch(msg, /toʻlov ham 1-xonada/);
  await deliver(p.id); await wait();
  const rdy = sent.find(m => m.chat_id === 777 && m.text.includes(`#${p.id} tayyor`));
  assert.doesNotMatch(rdy.text, /toʻlov/);
  const B2 = await bal();
  assert.equal(B2, Math.round(p.total / 1000) * 100);

  // Pul qaytarilsa — buyurtma bekor, ishlatilgan keshbek qaytadi
  const r = (await order({ pay: 'payme', cbu: B2 })).j;
  await payAll(r, 'p2');
  assert.equal((await rpc('CancelTransaction', { id: 'p2', reason: 5 })).result.state, -2); await wait();
  assert.equal((await get(r.id)).st, 4); assert.equal(await bal(), B2);

  // Yoʻlga chiqqandan keyin pul qaytarilsa, yetkazilganda keshbek yozilmaydi
  const w = (await order({ pk: 0, lat: 40.9, lng: 72.26, addr: 'Navoiy 3', pay: 'payme' })).j;
  await payAll(w, 'p3');
  for (const k of ['acc', 'cook', 'rdy', 'way']) assert.equal(await act(w.id, k), 200);
  await rpc('CancelTransaction', { id: 'p3', reason: 5 }); await wait();
  assert.equal(await act(w.id, 'dl'), 200);
  assert.equal(await bal(), B2);
});

// ---------- Kalitlar panelda, sinov rejimi ----------
test('Payme: sinov va haqiqiy buyurtma bir-birining kaliti bilan toʻlanmaydi', async () => {
  const s = { t: 1e12, os: [{ id: 1001, t: 1e12, st: 0, ps: 'wait', total: 35000, log: [] }, { id: 1002, t: 1e12, st: 0, ps: 'wait', total: 35000, log: [], tst: 1 }] };
  let c = { merchant: 'm', key: 'sinov', field: 'buyurtma', test: true };
  const p = createPayments({ env, conf: () => c, orders: () => s.os, now: () => s.t, save: async () => {}, onPaid: async () => {}, onRefund: async () => {}, log: { error() {} } });
  const rpc = async (m, id, key, x) => { const r = await p.payme(JSON.stringify({ id: 1, method: m, params: { account: { buyurtma: String(id) }, amount: 3500000, ...x } }), basic(key)); return r.error ? r.error.code : r.result; };
  assert.equal(await rpc('CheckPerformTransaction', 1001, 'sinov'), -31050);
  assert.deepEqual(await rpc('CheckPerformTransaction', 1002, 'sinov'), { allow: true });
  assert.match(p.links(s.os[1]).payme, /^https:\/\/test\.paycom\.uz\//); assert.equal(p.links(s.os[0]).payme, undefined); assert.equal(p.links(s.os[1]).click, undefined);
  assert.equal((await rpc('CreateTransaction', 1002, 'sinov', { id: 'z', time: 5 })).state, 1);
  c = { merchant: 'm', key: 'ishchi', field: 'buyurtma', test: false }; p.reload();
  assert.equal(await rpc('CheckPerformTransaction', 1001, 'sinov'), -32504);
  assert.deepEqual(await rpc('CheckPerformTransaction', 1001, 'ishchi'), { allow: true });
  assert.equal(await rpc('CheckPerformTransaction', 1002, 'ishchi'), -31050);
  assert.equal(await rpc('PerformTransaction', 1002, 'ishchi', { id: 'z' }), -31003);
  assert.equal(p.recent[0].code, -31003); assert.match(p.recent[0].acc, /buyurtma/);
  assert.equal((await p.click(clickReq({ merchant_trans_id: '1002' }))).error, -5);
});
test('Server: kalit paneldan saqlanadi, qaytarilmaydi, sinov buyurtmasi kassa va statistikaga tushmaydi', async t => {
  const sent = [], tg = http.createServer((q, r) => { let d = ''; q.on('data', c => { d += c; }); q.on('end', () => { const m = q.url.split('/').at(-1); if (m === 'sendMessage') sent.push(JSON.parse(d)); setTimeout(() => r.end(JSON.stringify({ ok: true, result: m === 'getUpdates' ? [] : { message_id: sent.length, username: 'testbot' } })), m === 'getUpdates' ? 500 : 0); }); });
  await new Promise(r => tg.listen(0, r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mk-')), port = 10000 + (process.pid % 9000), base = 'http://127.0.0.1:' + port;
  const start = async () => {
    const p = spawn(process.execPath, [path.join(__dirname, 'server.js')], { env: { PATH: process.env.PATH, PORT: String(port), DATA_DIR: dir, ADMIN_PASSWORD: 'parol-parol-1', SECRET: 's', BOT_TOKEN: '1:x', CHAT_ID: '-100', TG_API: 'http://127.0.0.1:' + tg.address().port }, stdio: 'ignore' });
    for (let i = 0; i < 100; i++) { try { if ((await fetch(base + '/healthz')).ok) break; } catch { await new Promise(r => setTimeout(r, 50)); } }
    return p;
  };
  let srv = await start();
  t.after(() => { srv.kill('SIGKILL'); tg.closeAllConnections(); tg.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const post = async (u, b, h) => { const r = await fetch(base + u, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(b) }); return { s: r.status, h: r.headers, j: await r.json() }; };
  const adm = { cookie: (await post('/api/login', { password: 'parol-parol-1' })).h.get('set-cookie').split(';')[0] };
  const TK = 'sinov-kaliti@1?', K = 'ishchi-kaliti%2', ID = 'a1'.repeat(12);
  const keys = x => post('/api/admin/pay/keys', { id: ID, ...x }, adm);
  const pay = async h => (await (await fetch(base + '/api/cfg', { headers: h || {} })).json()).pay;
  const rpc = async (method, params, k) => (await fetch(base + '/api/pay/payme', { method: 'POST', headers: { authorization: basic(k) }, body: JSON.stringify({ id: 1, method, params }) })).json();
  assert.equal((await post('/api/admin/pay/keys', { id: ID, tk: TK })).s, 401);
  assert.equal((await post('/api/admin/pay/test', {})).s, 401);
  assert.equal((await post('/api/admin/pay/test', {}, adm)).s, 409);
  assert.equal((await keys({ id: 'xato', tk: TK })).s, 400);
  assert.equal((await keys({})).s, 400);
  assert.equal((await keys({ tk: TK, live: 1 })).s, 400);
  assert.equal((await keys({ tk: TK })).j.pay.test, true);
  await post('/api/admin/settings', { settings: { payOn: 1 } }, adm);
  assert.deepEqual(await pay(), [], 'sinov rejimi mijozga koʻrinmaydi'); assert.deepEqual(await pay(adm), ['payme']);
  srv.kill('SIGKILL'); srv = await start(); // kalit saqlanib qoladi
  const o = (await post('/api/admin/pay/test', {}, adm)).j, a = { account: { order_id: String(o.id) }, amount: o.tiyin };
  assert.equal((await rpc('CheckPerformTransaction', a, 'xato-kalit')).error.code, -32504);
  assert.equal((await rpc('CreateTransaction', { id: 'q', time: Date.now(), ...a }, TK)).result.state, 1);
  assert.equal((await rpc('PerformTransaction', { id: 'q' }, TK)).result.state, 2);
  assert.equal((await rpc('CancelTransaction', { id: 'q', reason: 5 }, TK)).result.state, -2);
  await new Promise(r => setTimeout(r, 250));
  const adminMsgs = sent.filter(m => String(m.chat_id) === '-100');
  assert.equal(adminMsgs.length, 2); assert.ok(adminMsgs.every(m => /SINOV/.test(m.text)));
  const raw = await (await fetch(base + '/api/admin/data', { headers: adm })).text(), d = JSON.parse(raw);
  assert.ok(!raw.includes(TK)); assert.deepEqual([d.pay.panel.tk, d.pay.panel.k], [true, false]);
  assert.deepEqual([d.today.n, d.today.c, d.orders.find(x => x.id === o.id).st], [0, 0, 4]);
  assert.equal((await keys({ k: K, live: 1 })).j.pay.test, false);
  assert.deepEqual(await pay(), ['payme']);
  assert.equal((await rpc('CheckPerformTransaction', a, TK)).error.code, -32504);
});
test('Click: panel sozlamasi env oʻrnini oladi, soʻrovlar jurnaliga imzo tushmaydi', async () => {
  let c = null;
  const o = { id: 1001, t: 1e12, st: 0, ps: 'wait', pay: 'Click', total: 35000, fee: 0, log: [], k: 'x' };
  const p = createPayments({ env, clickConf: () => c, orders: () => [o], now: () => 1e12, log: { error() {} }, save: async () => {}, onPaid: async () => {}, onRefund: async () => {} });
  assert.match(p.links(o).click, /service_id=11&merchant_id=22/);
  c = { service: '77', merchant: '88', key: 'panel-kaliti' }; p.reload();
  assert.match(p.links(o).click, /service_id=77&merchant_id=88/);
  assert.equal((await p.click(clickReq())).error, -1, 'eski kalit endi oʻtmaydi');
  assert.equal((await p.click(clickReq({ service_id: '77' }, 'panel-kaliti'))).error, 0);
  assert.deepEqual(p.recentClick.map(r => [r.m, r.acc, r.code]), [['Prepare', '1001', 0], ['Prepare', '1001', -1]]);
  assert.ok(!/sign|kalit/.test(JSON.stringify(p.recentClick)));
  c = null; p.reload();
  assert.equal(p.on.click, true, 'panel boʻsh boʻlsa env ishlaydi');
});
test('Server: Click kaliti paneldan saqlanadi, qaytarilmaydi, ruxsatsiz mijozga koʻrinmaydi', async t => {
  const sent = [], tg = http.createServer((q, r) => { let d = ''; q.on('data', c => { d += c; }); q.on('end', () => { const m = q.url.split('/').at(-1); if (m === 'sendMessage') sent.push(JSON.parse(d)); setTimeout(() => r.end(JSON.stringify({ ok: true, result: m === 'getUpdates' ? [] : { message_id: sent.length, username: 'testbot' } })), m === 'getUpdates' ? 500 : 0); }); });
  await new Promise(r => tg.listen(0, r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mk-')), port = 41000 + (process.pid % 9000), base = 'http://127.0.0.1:' + port;
  const start = async () => {
    const p = spawn(process.execPath, [path.join(__dirname, 'server.js')], { env: { PATH: process.env.PATH, PORT: String(port), DATA_DIR: dir, ADMIN_PASSWORD: 'parol-parol-1', SECRET: 's', BOT_TOKEN: '1:x', CHAT_ID: '-100', TG_API: 'http://127.0.0.1:' + tg.address().port }, stdio: 'ignore' });
    for (let i = 0; i < 100; i++) { try { if ((await fetch(base + '/healthz')).ok) break; } catch { await new Promise(r => setTimeout(r, 50)); } }
    return p;
  };
  let srv = await start();
  t.after(() => { srv.kill('SIGKILL'); tg.closeAllConnections(); tg.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const post = async (u, b, h) => { const r = await fetch(base + u, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(b) }); return { s: r.status, h: r.headers, j: await r.json() }; };
  const adm = { cookie: (await post('/api/login', { password: 'parol-parol-1' })).h.get('set-cookie').split(';')[0] };
  const S = '118293', M = '55555', K = 'click-Maxfiy@Kalit1', TK = 'payme-sinov-kaliti', PK = 'payme-ishchi-kaliti', ID = 'a1'.repeat(12);
  const keys = x => post('/api/admin/pay/click-keys', { s: S, m: M, ...x }, adm);
  const pay = async h => (await (await fetch(base + '/api/cfg', { headers: h || {} })).json()).pay;
  const form = async b => (await fetch(base + '/api/pay/click', { method: 'POST', body: new URLSearchParams(b) })).json();
  const order = { name: 'Ali', phone: '+998901234567', addr: 'Navoiy 3', lat: 40.9, lng: 72.26, items: [{ id: 1, q: 1 }], pay: 'click' };

  assert.equal((await post('/api/admin/pay/click-keys', { s: S, m: M, k: K })).s, 401, 'parolsiz saqlanmaydi');
  for (const x of [{ s: 'abc', k: K }, { m: '', k: K }, { k: 'bosh joy' }, { k: 'qisqa' }, {}]) assert.equal((await keys(x)).s, 400);
  assert.equal((await post('/api/admin/pay/keys', { id: ID, tk: TK, k: PK, live: 1 }, adm)).s, 200);
  await post('/api/admin/settings', { settings: { payOn: 1 } }, adm);
  assert.deepEqual(await pay(), ['payme']);

  const r = await keys({ k: K });
  assert.deepEqual([r.s, r.j.pay.click, r.j.pay.payme, r.j.pay.test], [200, true, true, false], 'Payme oʻzgarmaydi');
  assert.equal(r.j.pay.clickUrl, 'https://marakandcafe.uz/api/pay/click');
  assert.deepEqual(await pay(), ['payme'], 'ruxsat berilmaguncha mijozga koʻrinmaydi');
  assert.deepEqual(await pay(adm), ['click', 'payme'], 'admin sinay oladi');
  assert.equal((await post('/api/order', order)).s, 409);

  srv.kill('SIGKILL'); srv = await start(); // kalit saqlanib qoladi
  const a = (await post('/api/order', order, adm)).j;
  assert.equal(a.ps, 'wait');
  const req = x => { const b = { click_trans_id: '900', service_id: S, click_paydoc_id: '5', merchant_trans_id: String(a.id), amount: a.total.toFixed(2), action: '0', error: '0', error_note: '', sign_time: '2026-12-26 19:00:00', ...x }; b.sign_string = md5(b.click_trans_id + b.service_id + K + b.merchant_trans_id + (b.action === '1' ? b.merchant_prepare_id : '') + b.amount + b.action + b.sign_time); return b; };
  assert.equal((await form({ ...req(), sign_string: 'soxta' })).error, -1);
  const p = await form(req());
  assert.equal(p.error, 0);
  assert.equal((await form(req({ action: '1', merchant_prepare_id: String(p.merchant_prepare_id) }))).error, 0);
  assert.equal((await (await fetch(`${base}/api/pay/status?id=${a.id}&k=${a.k}`)).json()).ps, 'paid');

  // Click kabinetidagi «Протестировать» oynasining 11 ta ssenariysi
  assert.equal((await post('/api/admin/pay/click-test', {})).s, 401);
  const tb = (await post('/api/admin/pay/click-test', {}, adm)).j; assert.equal(tb.ids.length, 5);
  let n = 1000;
  const sreq = (id, x) => req({ click_trans_id: String(++n), merchant_trans_id: String(id), amount: '5000', ...x });
  const payIt = async id => { const q = sreq(id), r1 = await form(q), c = req({ ...q, sign_string: undefined, action: '1', merchant_prepare_id: String(r1.merchant_prepare_id) }); return { r1, c }; };
  const err = async b => (await form(b)).error;
  const [t1, t2, t3, t4, t5] = tb.ids;
  assert.equal(await err(sreq(t1)), 0); // 1
  { const { c } = await payIt(t1); assert.equal(await err(c), 0); } // 2
  assert.equal(await err({ ...sreq(t2), sign_string: 'x' }), -1); // 3
  { const { c } = await payIt(t2); assert.equal(await err({ ...c, sign_string: 'x' }), -1); assert.equal(await err(c), 0); } // 4
  assert.equal(await err(sreq(t3, { amount: '6000' })), -2); // 5
  assert.equal(await err(sreq('99999999')), -5); assert.equal(await err(sreq('yoq-buyurtma')), -5); // 6
  { const { c } = await payIt(t3); assert.equal(await err(c), 0); assert.equal(await err(c), -4); } // 7
  { const { c } = await payIt(t4); assert.equal(await err(c), 0); assert.equal(await err(sreq(t4)), -4); } // 8
  assert.equal(await err({ ...sreq(t5), param2: 'a', commission: '1', card_number: '8600', phone_number: '998' }), 0); // 9
  assert.equal(await err(sreq(t5, { action: '5' })), -3); // 10
  for (const amount of ['0', '-5000', 'abc']) assert.equal(await err(sreq(t5, { amount })), -2); // 11
  await new Promise(r => setTimeout(r, 250));
  const chat = sent.filter(m => String(m.chat_id) === '-100');
  assert.equal(chat.filter(m => /SINOV: Click/.test(m.text)).length, 4);
  assert.equal(chat.filter(m => tb.ids.some(i => m.text.includes(`Buyurtma #${i}<`))).length, 0, 'sinov buyurtmasi oshxonaga bormaydi');

  // Payme kalitini qayta saqlash Click kalitini oʻchirmaydi, kalitsiz saqlash esa eskisini qoldiradi
  assert.equal((await post('/api/admin/pay/keys', { id: ID, live: 1 }, adm)).j.pay.click, true);
  assert.equal((await keys({ live: 1 })).j.pay.clickPanel.live, 1);
  assert.deepEqual(await pay(), ['click', 'payme']);
  assert.equal(await err(sreq(t5)), -5, 'Click ochilgach sinov buyurtmasi toʻlanmaydi');
  assert.equal((await post('/api/admin/pay/click-test', {}, adm)).s, 409);
  const raw = await (await fetch(base + '/api/admin/data', { headers: adm })).text(), d = JSON.parse(raw);
  assert.equal(d.pay.clickRecent.length, 12);
  for (const x of [K, TK, PK]) assert.ok(!raw.includes(x), 'kalit brauzerga chiqmaydi');
  assert.deepEqual(d.pay.clickPanel, { s: S, m: M, k: true, live: 1 });
  assert.ok(!(await (await fetch(base + '/api/cfg')).text()).includes(M));
});
