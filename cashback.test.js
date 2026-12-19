const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('./cashback');
const cfg = { cbOn: 1, cbPct1: 1, cbPct2: 2, cbRef: 1, cbLim: 3, cbRefLim: 3 };
const user = (id, x) => ({ id, n: 0, s: 0, ph: '', ...x });
const order = x => ({ uid: 1, st: 3, sub: 100000, phone: '+998 90 111 11 11', total: 105000, fee: 5000, ...x });

test('orders 1-3 earn 1%, from the 4th 2%', () => {
  const users = { 1: user(1) }, got = [];
  for (let i = 0; i < 5; i++) { const o = order(); C.settle({ cfg, users, o }); got.push(o.cbe); }
  assert.deepEqual(got, [1000, 1000, 1000, 2000, 2000]);
  assert.equal(users[1].cb, 7000);
});
test('percent is taken from food actually paid, not from delivery, discount or used cashback', () => {
  const users = { 1: user(1) }, o = order({ disc: 20000, cbu: 10000 });
  C.settle({ cfg, users, o }); assert.equal(o.cbe, 700);
});
test('settling twice counts once; cancelling returns used cashback once', () => {
  const users = { 1: user(1, { cb: 5000 }) }, a = order();
  C.settle({ cfg, users, o: a }); C.settle({ cfg, users, o: a }); assert.equal(users[1].cb, 6000);
  const b = order({ st: 0, cbu: 4000 }); C.spend(users[1], b); assert.equal(users[1].cb, 2000);
  b.st = 4; C.settle({ cfg, users, o: b }); C.settle({ cfg, users, o: b }); assert.equal(users[1].cb, 6000);
});
test('switched off: nothing is earned, but a cancelled order still returns cashback', () => {
  const users = { 1: user(1, { cb: 0 }) }, off = { ...cfg, cbOn: 0 };
  C.settle({ cfg: off, users, o: order() }); assert.equal(users[1].cb, 0);
  C.settle({ cfg: off, users, o: order({ st: 4, cbu: 3000 }) }); assert.equal(users[1].cb, 3000);
});
test('usable amount is limited by balance and food total, in steps of 100', () => {
  assert.equal(C.usable({ cb: 1670 }, 50000), 1600);
  assert.equal(C.usable({ cb: 90000 }, 30450), 30400);
  assert.equal(C.usable({ cb: 70 }, 50000), 0);
  assert.equal(C.usable(null, 50000), 0);
});
test('inviter earns 1% from the first three orders of a friend only', () => {
  const users = { 1: user(1), 2: user(2, { ph: '+998 90 222 22 22', s: 9 }) };
  assert.equal(C.bind({ users, id: 1, payload: C.code(2) }), users[2]);
  for (let i = 0; i < 5; i++) C.settle({ cfg, users, o: order() });
  assert.equal(users[2].cb, 3000); assert.equal(users[2].rs, 3000); assert.equal(users[2].rn, 1);
});
test('no bonus for yourself, an existing customer, a second inviter or a known phone', () => {
  const users = { 1: user(1), 2: user(2, { ph: '+998 90 111 11 11' }), 3: user(3), 4: user(4, { n: 1 }) };
  const orders = [{ uid: 4, st: 0 }];
  assert.equal(C.bind({ users, id: 1, payload: C.code(1) }), null);
  assert.equal(C.bind({ users, orders, id: 4, payload: C.code(2) }), null);
  assert.equal(C.bind({ users: { 4: user(4, { n: 1 }), 3: user(3) }, orders: [{ uid: 4, st: 4 }], id: 4, payload: C.code(3) }).id, 3);
  assert.equal(C.bind({ users, id: 1, payload: 'zzz' }), null);
  C.bind({ users, id: 1, payload: C.code(2) });
  assert.equal(C.bind({ users, id: 1, payload: C.code(3) }), null);
  assert.equal(C.bind({ users, id: 2, payload: C.code(1) }), null);
  C.settle({ cfg, users, o: order() });
  assert.equal(users[2].cb, undefined);
});
test('earned sums are rounded to 100, so nothing unusable stays on the balance', () => {
  assert.deepEqual([60800, 79000, 3000, 25400].map(s => C.part(s, 1)), [600, 800, 0, 300]);
});
test('chosen rules: 2% for orders 1-3, then 3%; inviter gets 5% from the first order only', () => {
  const rules = { cbOn: 1, cbPct1: 2, cbPct2: 3, cbRef: 5, cbLim: 3, cbRefLim: 1 };
  const users = { 1: user(1), 2: user(2) }, own = [], inv = [];
  C.bind({ users, id: 1, payload: C.code(2) });
  for (let i = 0; i < 5; i++) { const o = order({ sub: 80000, disc: i ? 0 : 16000 }); C.settle({ cfg: rules, users, o }); own.push(o.cbe); inv.push(o.cbr || 0); }
  assert.deepEqual(own, [1300, 1600, 1600, 2400, 2400]);
  assert.deepEqual(inv, [3200, 0, 0, 0, 0]);
});
test('test list: works only for listed accounts while switched off for everyone', () => {
  const c = { cbOn: 0, cbTest: '@Tillo7S, 77' };
  assert.equal(C.enabled(c, { id: 1, un: 'tillo7s' }), true);
  assert.equal(C.enabled(c, { id: 77, un: '' }), true);
  assert.equal(C.enabled(c, { id: 7, un: 'boshqa' }), false);
  assert.equal(C.enabled({ cbOn: 0, cbTest: '' }, { id: 7, un: '' }), false);
  assert.equal(C.enabled({ cbOn: 1 }, { id: 7 }), true);
});
test('code round trip', () => { for (const id of [7, 6049318651]) assert.equal(C.parse(C.code(id)), id); });
