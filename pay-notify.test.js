'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createPayNotify, payText, groupId } = require('./pay-notify');

const T = Date.UTC(2026, 11, 26, 14, 40, 1), TX = '6b2f000000000000000000aa', G = '-1001234567890';
const mk = x => ({ id: 1177, ps: 'paid', pay: 'Payme', phone: '+998901230800', total: 93000, pt: [{ s: 'payme', id: TX, st: 2, pt: T, xt: 0 }], ...x });
function setup(o, g = { c: G, on: 1, t: T - 1000 }) {
  const s = { t: T + 1000, sent: [], alerts: [], fail: null, g, o };
  s.n = createPayNotify({ conf: () => s.g, orders: () => [s.o], save: async () => {}, now: () => s.t, log: { error() {} }, alert: x => s.alerts.push(x), send: async b => { if (s.fail) throw s.fail; s.sent.push(b); return { message_id: 70 + s.sent.length }; } });
  return s;
}

test('Xabar koʻrinishi PaymeBusinessNotifier nikidek', () => {
  assert.equal(payText(mk()), ['📍 Marakand dostavka bot', '🧾 1177', '📱 +998*****0800', '🇺🇿 93 000,00 сум', '🕓 19:40:01 26.12.2026', '🆔 ' + TX, '✅ Успешно оплачен'].join('\n'));
  assert.ok(!payText(mk()).includes('90123'), 'telefon toʻliq chiqmaydi');
});
test('Guruh ID si Telegram koʻrsatgan shaklda ham qabul qilinadi', () => {
  for (const x of [G, '1234567890', '1001234567890', ' ' + G + ' ']) assert.equal(groupId(x), G);
  for (const x of ['', 'abc', '-12', '@guruh', null, '12345']) assert.equal(groupId(x), '');
});
test('Har toʻlov bir marta yoziladi, qaytarilgani oʻsha xabarga javob boʻladi', async () => {
  const s = setup(mk());
  await Promise.all([s.n.push(s.o), s.n.push(s.o)]); await s.n.push(s.o); await s.n.retry();
  assert.equal(s.sent.length, 1); assert.equal(s.sent[0].chat_id, G);
  s.o.ps = 'back'; Object.assign(s.o.pt[0], { st: -2, xt: T + 5000 });
  await s.n.push(s.o); await s.n.retry();
  assert.equal(s.sent.length, 2); assert.match(s.sent[1].text, /Отменён/); assert.equal(s.sent[1].reply_parameters.message_id, 71);
});
test('Oʻchiq, sinov, Click va yoqishdan oldingi toʻlov yozilmaydi', async () => {
  for (const [o, g] of [[mk(), null], [mk(), { c: G, on: 0, t: 0 }], [mk({ tst: 1 })], [mk({ pay: 'Click', pt: [{ s: 'click', id: '9', st: 2, pt: T }] })], [mk({ ps: 'wait' })], [mk(), { c: G, on: 1, t: T + 1 }]]) {
    const s = setup(o, g); await s.n.push(o); await s.n.retry(); assert.equal(s.sent.length, 0);
  }
});
test('Telegram xato bersa qayta uriniladi va admin bir marta ogohlantiriladi', async () => {
  const s = setup(mk()); s.fail = new Error('chat not found');
  await s.n.push(s.o); await s.n.retry(); assert.equal(s.alerts.length, 0);
  for (let i = 0; i < 10; i++) { s.t += 31 * 60000; await s.n.retry(); }
  assert.equal(s.alerts.length, 1); assert.match(s.alerts[0], /#1177/);
  s.fail = null; s.t += 31 * 60000; await s.n.retry(); await s.n.retry();
  assert.equal(s.sent.length, 1);
});

test('Server: guruh paneldan ulanadi, Payme toʻlovi guruhga ham, kafega ham tushadi', async t => {
  const sent = []; let down = false;
  const tg = http.createServer((q, r) => { let d = ''; q.on('data', c => { d += c; }); q.on('end', () => { const m = q.url.split('/').at(-1), b = m === 'sendMessage' ? JSON.parse(d) : {}; if (down && b.chat_id === G) return r.end(JSON.stringify({ ok: false, description: 'Bad Request: chat not found' })); if (m === 'sendMessage') sent.push(b); setTimeout(() => r.end(JSON.stringify({ ok: true, result: m === 'getUpdates' ? [] : { message_id: sent.length, username: 'testbot' } })), m === 'getUpdates' ? 500 : 0); }); });
  await new Promise(r => tg.listen(0, r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mk-')), port = 31000 + (process.pid % 9000), base = 'http://127.0.0.1:' + port;
  const start = async () => {
    const p = spawn(process.execPath, [path.join(__dirname, 'server.js')], { env: { PATH: process.env.PATH, PORT: String(port), DATA_DIR: dir, ADMIN_PASSWORD: 'parol-parol-1', SECRET: 's', BOT_TOKEN: '1:x', CHAT_ID: '-100', TG_API: 'http://127.0.0.1:' + tg.address().port }, stdio: 'ignore' });
    for (let i = 0; i < 100; i++) { try { if ((await fetch(base + '/healthz')).ok) break; } catch { await new Promise(r => setTimeout(r, 50)); } }
    return p;
  };
  let srv = await start();
  t.after(() => { srv.kill('SIGKILL'); tg.closeAllConnections(); tg.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const post = async (u, b, h) => { const r = await fetch(base + u, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(b) }); return { s: r.status, h: r.headers, j: await r.json() }; };
  const adm = { cookie: (await post('/api/login', { password: 'parol-parol-1' })).h.get('set-cookie').split(';')[0] };
  const PK = 'payme-ishchi-kaliti', ID = 'a1'.repeat(12), keys = () => post('/api/admin/pay/keys', { id: ID, k: PK, live: 1 }, adm), grp = (b, h = adm) => post('/api/admin/pay/group', b, h);
  const rpc = (method, params) => post('/api/pay/payme', { id: 1, method, params }, { authorization: 'Basic ' + Buffer.from('Paycom:' + PK).toString('base64') });
  const buy = async txid => {
    const o = (await post('/api/order', { name: 'Ali', phone: '+998901234567', addr: 'Navoiy 3', lat: 40.9, lng: 72.26, items: [{ id: 1, q: 1 }], pay: 'payme' }, adm)).j;
    await rpc('CreateTransaction', { id: txid, time: Date.now(), amount: o.total * 100, account: { order_id: String(o.id) } });
    const r = await rpc('PerformTransaction', { id: txid }); assert.equal(r.j.result.state, 2);
    await new Promise(r => setTimeout(r, 250)); return o;
  };
  const inG = x => sent.filter(m => m.chat_id === G && m.text.includes(x)), inA = o => sent.filter(m => String(m.chat_id) === '-100' && m.text.includes(`Buyurtma #${o.id}<`));

  assert.equal((await keys()).s, 200);
  const before = await buy('a'.repeat(24));
  assert.equal((await grp({ c: G, on: 1 }, {})).s, 401);
  assert.equal((await grp({ c: 'xato', on: 1 })).s, 400); assert.equal((await grp({ c: '', on: 1 })).s, 400);
  down = true; const bad = await grp({ c: G, on: 1 }); assert.equal(bad.s, 409); assert.match(bad.j.error, /botni guruhga/); down = false;
  assert.deepEqual((await grp({ c: '1234567890', on: 1 })).j.pay.grp, { c: G, on: 1 });
  assert.equal(inG('ulandi').length, 1);

  srv.kill('SIGKILL'); srv = await start(); // sozlama saqlanib qoladi
  const o1 = await buy('b'.repeat(24));
  assert.equal(inG('b'.repeat(24)).length, 1); assert.equal(inA(o1).length, 1);
  assert.equal(inG(`🧾 ${before.id}`).length, 0, 'eski toʻlov yozilmaydi');
  assert.equal((await rpc('CancelTransaction', { id: 'b'.repeat(24), reason: 5 })).j.result.state, -2);
  await new Promise(r => setTimeout(r, 250)); assert.equal(inG('Отменён').length, 1);

  assert.deepEqual((await keys()).j.pay.grp, { c: G, on: 1 }, 'kalitni qayta saqlash guruhni oʻchirmaydi');
  down = true; const o2 = await buy('c'.repeat(24)); down = false; // guruh ishlamasa ham buyurtma kafega boradi
  assert.equal(inA(o2).length, 1);
  assert.deepEqual((await grp({ c: G, on: 0 })).j.pay.grp, { c: G, on: 0 });
  const o3 = await buy('d'.repeat(24)); assert.equal(inG('d'.repeat(24)).length, 0); assert.equal(inA(o3).length, 1);
});
