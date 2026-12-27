'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createOrderNotify, reason } = require('./order-notify');

const T = 1.8e12, sleep = ms => new Promise(r => setTimeout(r, ms));
function setup(x = {}) {
  const s = { t: T, sent: 0, after: 0, fail: null, o: { id: 1192, t: T, st: 0, tg: null, ...x } };
  s.n = createOrderNotify({ on: () => true, now: () => s.t, orders: () => [s.o], save: async () => {}, after: () => { s.after++; }, log: { log() {}, error() {} }, send: async () => { await sleep(1); if (s.fail) throw s.fail; s.sent++; } });
  return s;
}
test('Xatosiz buyurtma bir marta ketadi', async () => {
  const s = setup(); await Promise.all([s.n.push(s.o), s.n.push(s.o), s.n.retry()]); s.t += 1e6; await s.n.retry();
  assert.equal(s.sent, 1); assert.equal(s.o.tg, true); assert.equal(s.o.tgf, undefined); assert.equal(s.after, 0);
});
test('Aloqa uzilsa 2 soniyadan keyin oʻzi yuboradi, sababi saqlanadi', async () => {
  const s = setup(); s.fail = Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } });
  assert.equal(await s.n.push(s.o), false); assert.equal(s.o.tgf.e, 'fetch failed: ECONNRESET');
  s.fail = null; await s.n.retry(); assert.equal(s.sent, 0);
  s.t += 2000; await s.n.retry(); await s.n.retry();
  assert.equal(s.sent, 1); assert.equal(s.after, 1); assert.deepEqual([s.o.tg, s.o.tgf.n, s.o.tgf.ok], [true, 1, T + 2000]);
});
test('Uzoq uzilishda ham toʻxtamaydi, Telegram aytgan kutish vaqtiga rioya qiladi', async () => {
  const s = setup(); s.fail = Object.assign(new Error('Too Many Requests'), { retry: 40 });
  await s.n.push(s.o); s.t += 39000; await s.n.retry(); assert.equal(s.o.tgf.n, 1); s.t += 1000; await s.n.retry(); assert.equal(s.o.tgf.n, 2);
  s.fail = new Error('x'); for (let i = 0; i < 100; i++) { s.t += 60000; await s.n.retry(); } assert.equal(s.o.tgf.n, 102);
  s.fail = null; s.t += 60000; await s.n.retry(); assert.equal(s.sent, 1);
});
test('Yopilgan, toʻlanmagan, sinov va eski buyurtma qayta yuborilmaydi', async () => {
  for (const x of [{ st: 3 }, { st: 4 }, { ps: 'wait' }, { ps: 'back' }, { tst: 1 }, { t: T - 864e5 }, { tg: true }]) { const s = setup({ tg: false, ...x }); await s.n.retry(); assert.equal(s.sent, 0); }
  const s = setup({ tg: false, ps: 'paid' }); await s.n.retry(); assert.equal(s.sent, 1);
});
test('Xato sababi', () => { assert.equal(reason(new Error('Bad Request')), 'Bad Request'); });

test('Server: uzilishdan keyin va qayta yonganda buyurtma guruhga oʻzi tushadi, ikki marta emas', async t => {
  const sent = []; let down = false;
  const tg = http.createServer((q, r) => { let d = ''; q.on('data', c => { d += c; }); q.on('end', () => {
    const m = q.url.split('/').at(-1);
    if (down && m === 'sendMessage') return q.socket.destroy(); // aloqa uzilishi
    if (m === 'sendMessage') sent.push(JSON.parse(d));
    setTimeout(() => r.end(JSON.stringify({ ok: true, result: m === 'getUpdates' ? [] : { message_id: sent.length, username: 'testbot' } })), m === 'getUpdates' ? 500 : 0); }); });
  await new Promise(r => tg.listen(0, r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mk-')), port = await new Promise(r => { const x = http.createServer().listen(0, () => { const n = x.address().port; x.close(() => r(n)); }); }), base = 'http://127.0.0.1:' + port;
  const start = async () => {
    const p = spawn(process.execPath, [path.join(__dirname, 'server.js')], { env: { PATH: process.env.PATH, PORT: String(port), DATA_DIR: dir, ADMIN_PASSWORD: 'parol-parol-1', SECRET: 's', BOT_TOKEN: '1:x', CHAT_ID: '-100', TG_API: 'http://127.0.0.1:' + tg.address().port }, stdio: 'ignore' });
    for (let i = 0; i < 100; i++) { try { if ((await fetch(base + '/healthz')).ok) break; } catch { await sleep(50); } }
    return p;
  };
  let srv = await start();
  t.after(() => { srv.kill('SIGKILL'); tg.closeAllConnections(); tg.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const post = async (u, b, h) => { const r = await fetch(base + u, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(b) }); return { s: r.status, h: r.headers, j: await r.json() }; };
  const adm = { cookie: (await post('/api/login', { password: 'parol-parol-1' })).h.get('set-cookie').split(';')[0] };
  const buy = async () => { const r = await post('/api/order', { name: 'Ali', phone: '+998901234567', addr: 'Navoiy 3', lat: 40.9, lng: 72.26, items: [{ id: 1, q: 1 }] }, adm); assert.equal(r.s, 200); return r.j.id; };
  const get = async id => (await (await fetch(base + '/api/admin/data', { headers: adm })).json()).orders.find(o => o.id === id);
  const n = id => sent.filter(m => m.text.includes(`Buyurtma #${id}<`)).length;

  const a = await buy(); await sleep(300); assert.equal(n(a), 1); assert.equal((await get(a)).tgf, undefined);
  down = true; const b = await buy(); await sleep(400);
  let o = await get(b); assert.equal(o.tg, false); assert.match(o.tgf.e, /fetch failed/);
  down = false; await sleep(5000);
  o = await get(b); assert.equal(n(b), 1); assert.equal(o.tg, true); assert.ok(o.tgf.ok && o.m.a);

  down = true; const c = await buy(); await sleep(400); srv.kill('SIGKILL'); down = false; srv = await start(); await sleep(3000);
  assert.equal(n(c), 1); assert.equal((await get(c)).tg, true); assert.equal(n(a), 1); assert.equal(n(b), 1);
  assert.equal((await post('/api/admin/resend', { id: a }, adm)).j.ok, true); assert.equal(n(a), 2);
});
