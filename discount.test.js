const test = require('node:test');
const assert = require('node:assert/strict');
const { firstPct, amount, net } = require('./discount');
const cfg = { firstOn: 1, firstPct: 20 }, phone = '+998 90 123 45 67';
const run = x => firstPct({ cfg, uid: 5, phone, orders: [], users: { 5: { id: 5, s: 0, ph: '' } }, ...x });

test('first bot order gets the discount', () => { assert.equal(run({}), 20); assert.equal(amount(60000, 20), 12000); });
test('off, or outside Telegram: no discount', () => {
  assert.equal(run({ cfg: { firstOn: 0, firstPct: 20 } }), 0);
  assert.equal(run({ uid: null }), 0);
});
test('an active or delivered order uses the discount up, a cancelled one does not', () => {
  assert.equal(run({ orders: [{ uid: 5, st: 0 }] }), 0);
  assert.equal(run({ orders: [{ uid: 5, st: 3 }] }), 0);
  assert.equal(run({ orders: [{ uid: 5, st: 4 }] }), 20);
});
test('delivered orders already purged from the database still count', () => {
  assert.equal(run({ users: { 5: { id: 5, s: 40000 } } }), 0);
});
test('same phone from another Telegram account gets no second discount', () => {
  assert.equal(run({ orders: [{ uid: 9, st: 1, phone: '998901234567' }] }), 0);
  assert.equal(run({ users: { 9: { id: 9, s: 1000, ph: phone } } }), 0);
  assert.equal(run({ phone: '', users: { 9: { id: 9, s: 1000, ph: '' } } }), 20);
});
test('net food total subtracts the discount, old orders still work', () => {
  assert.equal(net({ sub: 60000, disc: 12000, total: 53000 }), 48000);
  assert.equal(net({ sub: 60000, total: 65000 }), 60000);
  assert.equal(net({ total: 7 }), 7);
});
