const test = require('node:test');
const assert = require('node:assert/strict');
const createIiko = require('./iiko');

const KEYS = { IIKO_APP_ID: 'a', IIKO_CLIENT_SECRET: 's', IIKO_API_KEY: 'k', IIKO_ORDERS: '1', IIKO_ORG_ID: 'org1', IIKO_TERMINAL_GROUP_ID: 'tg1' };
const order = { id: 42, name: 'Ali', phone: '+998 90 123 45 67', addr: 'Navoiy 3', lat: 40.89, lng: 72.25, note: '', fee: 5000, total: 30000, pay: 'Naqd', items: [{ id: 'p1', n: 'Osh', q: 1, p: 25000 }] };
const silent = { log() {}, error() {} };

// fetch ni almashtirib, iiko ga ketgan soʻrovlarni yozib oladi
function mockFetch(handler) {
  const calls = [];
  const orig = global.fetch;
  global.fetch = async (url, init) => {
    const path = new URL(url).pathname, body = JSON.parse(init.body);
    calls.push({ path, body });
    const [status, json] = path.endsWith('/access_token') ? [200, { token: 't' }] : handler(path, body, calls);
    return { ok: status < 400, status, text: async () => JSON.stringify(json) };
  };
  return { calls, restore: () => { global.fetch = orig; } };
}
const ok = { correlationId: 'c1', orderInfo: { id: 'o1', creationStatus: 'Success' } };

test('default mode stays table: order/create is used, deliveries is not', async () => {
  const m = mockFetch(path => (path === '/api/1/reserve/available_restaurant_sections'
    ? [200, { restaurantSections: [{ name: 'Доставка', tables: [{ id: 't1', number: 1 }] }] }]
    : [200, ok]));
  try {
    const ik = createIiko({ env: KEYS, log: silent });
    assert.equal(ik.mode, 'table');
    const r = await ik.createOrder(order);
    assert.equal(r.table, 1);
    assert.ok(m.calls.some(c => c.path === '/api/1/order/create'));
    assert.ok(!m.calls.some(c => c.path === '/api/1/deliveries/create'));
  } finally { m.restore(); }
});

test('delivery mode sends a courier delivery with phone, customer and coordinates, no tables', async () => {
  const m = mockFetch(() => [200, ok]);
  try {
    const ik = createIiko({ env: { ...KEYS, IIKO_ORDER_MODE: 'delivery', IIKO_DELIVERY_SERVICE: 'courier' }, log: silent });
    const r = await ik.createOrder(order);
    const c = m.calls.find(x => x.path === '/api/1/deliveries/create');
    assert.ok(c);
    assert.equal(c.body.organizationId, 'org1');
    assert.equal(c.body.terminalGroupId, 'tg1');
    const o = c.body.order;
    assert.equal(o.orderServiceType, 'DeliveryByCourier');
    assert.equal(o.phone, '+998901234567');
    assert.equal(o.customer.name, 'Ali');
    assert.equal(o.customer.type, 'regular');
    assert.equal(o.tableIds, undefined);
    assert.deepEqual(o.deliveryPoint.coordinates, { latitude: 40.89, longitude: 72.25 });
    assert.equal(o.items[0].productId, 'p1');
    assert.match(o.comment, /Dostavka bot #42/);
    assert.equal(r.kind, 'delivery');
    assert.ok(!m.calls.some(x => x.path === '/api/1/order/create'));
  } finally { m.restore(); }
});

test('pickup mode sends DeliveryByClient without a delivery point', async () => {
  const m = mockFetch(() => [200, ok]);
  try {
    const ik = createIiko({ env: { ...KEYS, IIKO_ORDER_MODE: 'delivery', IIKO_DELIVERY_SERVICE: 'pickup' }, log: silent });
    const r = await ik.createOrder(order);
    const o = m.calls.find(x => x.path === '/api/1/deliveries/create').body.order;
    assert.equal(o.orderServiceType, 'DeliveryByClient');
    assert.equal(o.deliveryPoint, undefined);
    assert.equal(r.section, 'Самовывоз');
  } finally { m.restore(); }
});

test('a 400 on the first address shape is retried once with a text address', async () => {
  let n = 0;
  const m = mockFetch(path => (path === '/api/1/deliveries/create' && n++ === 0 ? [400, { errorDescription: 'address required' }] : [200, ok]));
  try {
    const ik = createIiko({ env: { ...KEYS, IIKO_ORDER_MODE: 'delivery', IIKO_DELIVERY_SERVICE: 'courier' }, log: silent });
    await ik.createOrder(order);
    const sent = m.calls.filter(x => x.path === '/api/1/deliveries/create');
    assert.equal(sent.length, 2);
    assert.equal(sent[1].body.order.deliveryPoint.address.type, 'legacy');
  } finally { m.restore(); }
});

test('an iiko creation error is reported, not swallowed', async () => {
  const m = mockFetch(() => [200, { correlationId: 'c1', orderInfo: { creationStatus: 'Error', errorInfo: { message: 'Terminal is not delivery' } } }]);
  try {
    const ik = createIiko({ env: { ...KEYS, IIKO_ORDER_MODE: 'delivery' }, log: silent });
    await assert.rejects(ik.createOrder(order), /Terminal is not delivery/);
  } finally { m.restore(); }
});

test('delivery comment has no fee or total and only printable apostrophes', async () => {
  const m = mockFetch(() => [200, ok]);
  try {
    const ik = createIiko({ env: { ...KEYS, IIKO_ORDER_MODE: 'delivery' }, log: silent });
    await ik.createOrder({ ...order, addr: 'Poytugʻ, Navoiy koʻchasi, 3', note: 'tezroq boʼlsin' });
    const c = m.calls.find(x => x.path === '/api/1/deliveries/create').body.order.comment;
    assert.doesNotMatch(c, /Yetkazish|Jami|5000|30000/);
    assert.doesNotMatch(c, /[\u02BB\u02BC\u2018\u2019]/);
    assert.match(c, /Poytug', Navoiy ko'chasi, 3/);
    assert.match(c, /Izoh: tezroq bo'lsin/);
    assert.match(c, /To'lov: Naqd/);
  } finally { m.restore(); }
});

const DISC = { discounts: [{ organizationId: 'org1', items: [{ id: 'pct', name: 'Бот 20%', mode: 'Percent' }, { id: 'flex', name: 'Telegram bot - birinchi buyurtma', mode: 'FlexibleSum' }] }] };
const dOrder = { ...order, disc: 5000, dp: 20, total: 25000 };
const dEnv = { ...KEYS, IIKO_ORDER_MODE: 'delivery' };
const sentOrders = m => m.calls.filter(x => x.path === '/api/1/deliveries/create').map(x => x.body.order);

test('first-order discount goes to iiko as an exact sum', async () => {
  const m = mockFetch(p => [200, p === '/api/1/discounts' ? DISC : ok]);
  try {
    const r = await createIiko({ env: dEnv, log: silent }).createOrder(dOrder);
    const [o] = sentOrders(m);
    assert.deepEqual(o.discountsInfo, { discounts: [{ type: 'RMS', discountTypeId: 'flex', sum: 5000 }] });
    assert.equal(o.items[0].price, 25000);
    assert.equal(r.discounted, true);
  } finally { m.restore(); }
});

test('no discount type in iiko: order still goes, cashier is told to subtract by hand', async () => {
  const m = mockFetch(p => [200, p === '/api/1/discounts' ? { discounts: [] } : ok]);
  try {
    const r = await createIiko({ env: dEnv, log: silent }).createOrder(dOrder);
    const [o] = sentOrders(m);
    assert.equal(o.discountsInfo, undefined);
    assert.match(o.comment, /20% chegirma, 5000 so'mni qo'lda/);
    assert.equal(r.discounted, false);
  } finally { m.restore(); }
});

test('empty legacy dictionary: discount type comes from the new discount-type/list', async () => {
  const list = { items: [{ id: 'del', name: 'Telegram bot', isDeleted: true }, { id: 'off', name: 'bot eski', activated: false }, { id: 'new', name: 'Telegram bot - birinchi buyurtma', activated: true }, { id: 'x', name: 'Надбавка 10%' }] };
  const m = mockFetch(p => [200, p === '/api/1/discounts' ? { discounts: [] } : p === '/api/nomenclature/v1/discount-type/list' ? list : ok]);
  try {
    const r = await createIiko({ env: dEnv, log: silent }).createOrder(dOrder);
    assert.equal(sentOrders(m)[0].discountsInfo.discounts[0].discountTypeId, 'new');
    assert.equal(r.discounted, true);
  } finally { m.restore(); }
});

test('iiko rejecting the discount: order is resent once without it', async () => {
  const bad = { correlationId: 'c1', orderInfo: { creationStatus: 'Error', errorInfo: { message: 'Discount not allowed' } } };
  for (const reply of [[400, { errorDescription: 'bad discount' }], [200, bad]]) {
    const m = mockFetch((p, b) => (p === '/api/1/discounts' ? [200, DISC] : b.order && b.order.discountsInfo ? reply : [200, ok]));
    try {
      const r = await createIiko({ env: dEnv, log: silent }).createOrder(dOrder);
      assert.equal(sentOrders(m).length, 2);
      assert.equal(r.discounted, false);
    } finally { m.restore(); }
  }
});

test('a server error is not resent (avoids a duplicate order)', async () => {
  const m = mockFetch(p => (p === '/api/1/discounts' ? [200, DISC] : [500, {}]));
  try {
    await assert.rejects(createIiko({ env: dEnv, log: silent }).createOrder(dOrder));
    assert.equal(sentOrders(m).length, 1);
  } finally { m.restore(); }
});

test('without IIKO_DELIVERY_SERVICE the delivery is sent as pickup (Самовывоз)', async () => {
  const m = mockFetch(() => [200, ok]);
  try {
    const ik = createIiko({ env: { ...KEYS, IIKO_ORDER_MODE: 'delivery' }, log: silent });
    await ik.createOrder(order);
    const o = m.calls.find(x => x.path === '/api/1/deliveries/create').body.order;
    assert.equal(o.orderServiceType, 'DeliveryByClient');
    assert.equal(o.deliveryPoint, undefined);
  } finally { m.restore(); }
});

test('cashback and first-order discount reach iiko as one exact sum', async () => {
  for (const [o, sum] of [[{ ...order, cbu: 3000, total: 27000 }, 3000], [{ ...dOrder, cbu: 2000, total: 23000 }, 7000]]) {
    const m = mockFetch(p => [200, p === '/api/1/discounts' ? DISC : ok]);
    try {
      await createIiko({ env: dEnv, log: silent }).createOrder(o);
      const [s] = sentOrders(m);
      assert.equal(s.discountsInfo.discounts[0].sum, sum);
      assert.match(s.comment, new RegExp(`Keshbek ${o.cbu} so'm ayirildi`));
    } finally { m.restore(); }
  }
});

test('customer pickup: no address, cashier is told not to add the delivery fee, even in courier mode', async () => {
  const m = mockFetch(() => [200, ok]);
  try {
    await createIiko({ env: { ...dEnv, IIKO_DELIVERY_SERVICE: 'courier' }, log: silent }).createOrder({ ...order, pk: 1, lat: undefined, lng: undefined, fee: 0, addr: 'Olib ketish · Poytugʻ' });
    const [o] = sentOrders(m);
    assert.equal(o.orderServiceType, 'DeliveryByClient');
    assert.equal(o.deliveryPoint, undefined);
    assert.match(o.comment, /OLIB KETISH 1-xonadan, dostavka xizmati qo'shilmasin/);
  } finally { m.restore(); }
});

test('onlayn toʻlangan buyurtma izohida kassir uchun toʻlov aniq yoziladi', async () => {
  const m = mockFetch(() => [200, ok]);
  try {
    const ik = createIiko({ env: { ...KEYS, IIKO_ORDER_MODE: 'delivery' }, log: silent });
    await ik.createOrder({ ...order, pay: 'Click', ps: 'paid', addr: 'x'.repeat(600) });
    const c = m.calls.find(x => x.path === '/api/1/deliveries/create').body.order.comment;
    assert.match(c, /TO'LANGAN \(Click\): 30000 so'm, yetkazish 5000 so'm shu ichida\. Mijozdan pul olinmaydi/);
  } finally { m.restore(); }
});

const SVC = { on: 1, id: 'svc1', price: 5000 };
const withSvc = (env = dEnv) => createIiko({ env, log: silent, service: () => SVC });
test('yetkazish xizmati naqd va onlayn buyurtmaga aniq summada qoʻshiladi, kassir qayta qoʻshmaydi', async () => {
  for (const [fee, amount] of [[5000, 1], [7500, 1.5], [10000, 2], [6200, 1.24]]) for (const paid of [{}, { pay: 'Click', ps: 'paid' }]) {
    const m = mockFetch(() => [200, ok]);
    try {
      const o = { ...order, fee, total: 25000 + fee, ...paid }, r = await withSvc().createOrder(o), [s] = sentOrders(m);
      assert.deepEqual(s.items[1], { type: 'Product', productId: 'svc1', amount, price: 5000 });
      assert.equal(Math.round(s.items.reduce((a, i) => a + i.amount * i.price, 0)), o.total, 'kassadagi jami = mijoz toʻlaydigan summa');
      assert.match(s.comment, /Dostavka xizmati QO'SHILGAN, qayta qo'shilmasin/);
      assert.equal(r.serviced, true);
    } finally { m.restore(); }
  }
});
test('olib ketish, yetkazishsiz va oʻchiq holatda xizmat qoʻshilmaydi', async () => {
  for (const [o, s] of [[{ ...order, pk: 1, fee: 0 }, SVC], [{ ...order, fee: 0 }, SVC], [order, { ...SVC, on: 0 }], [order, { ...SVC, id: '' }], [order, null]]) {
    const m = mockFetch(() => [200, ok]);
    try {
      const r = await createIiko({ env: dEnv, log: silent, service: () => s }).createOrder(o), [x] = sentOrders(m);
      assert.equal(x.items.length, 1); assert.equal(r.serviced, undefined); assert.doesNotMatch(x.comment, /QO'SHILGAN|qo'lda/);
    } finally { m.restore(); }
  }
});
test('iiko xizmatni rad etsa, buyurtma xizmatsiz ketadi va kassir ogohlantiriladi; chegirma saqlanadi', async () => {
  const has = b => b.order.items.some(i => i.productId === 'svc1');
  for (const reply of [[400, { errorDescription: 'bad item' }], [200, { correlationId: 'c1', orderInfo: { creationStatus: 'Error', errorInfo: { message: 'Product not in menu' } } }]]) {
    const m = mockFetch((p, b) => (p === '/api/1/discounts' ? [200, DISC] : b.order && has(b) ? reply : [200, ok]));
    try {
      const r = await withSvc().createOrder({ ...dOrder, fee: 7500 }), s = sentOrders(m);
      assert.equal(s.length, 2); assert.equal(s[1].items.length, 1);
      assert.match(s[1].comment, /DIQQAT: dostavka xizmati 7500 so'mni qo'lda qo'shing/);
      assert.deepEqual([r.serviced, r.discounted], [false, true]);
    } finally { m.restore(); }
  }
});
test('iiko chegirmani rad etsa, xizmat baribir qoʻshiladi; server xatosida qayta yuborilmaydi', async () => {
  const m = mockFetch((p, b) => (p === '/api/1/discounts' ? [200, DISC] : b.order && b.order.discountsInfo ? [400, {}] : [200, ok]));
  try {
    const r = await withSvc().createOrder(dOrder);
    assert.deepEqual([sentOrders(m).length, r.serviced, r.discounted], [3, true, false]);
  } finally { m.restore(); }
  const n = mockFetch(p => (p === '/api/1/discounts' ? [200, DISC] : [500, {}]));
  try { await assert.rejects(withSvc().createOrder(dOrder)); assert.equal(sentOrders(n).length, 1); } finally { n.restore(); }
});
