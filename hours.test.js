const test = require('node:test');
const assert = require('node:assert/strict');
const {availability, valid, defaults} = require('./hours');
const day = {...defaults, scheduled:1};
const night = {...day, opens:'18:00', closes:'02:00'};
const at = (config,t) => availability(config,new Date('2026-12-09T'+t+':00+05:00'));

test('Toshkent vaqti: ochilish daqiqasi kiradi, yopilish daqiqasi kirmaydi',()=>{
  assert.equal(at(day,'06:59').closed,true);
  assert.equal(at(day,'07:00').closed,false);
  assert.equal(at(day,'22:59').closed,false);
  assert.equal(at(day,'23:00').closed,true);
  assert.match(at(day,'23:00').message,/Ertaga.*07:00/);
  assert.match(at(day,'00:00').message,/Bugun.*07:00/);
});
test('Tungi jadval yarim tunda ham ishlaydi',()=>{
  for(const t of ['18:00','23:59','00:00','01:59'])assert.equal(at(night,t).closed,false);
  for(const t of ['02:00','17:59'])assert.equal(at(night,t).closed,true);
});
test('Jadval yoqilmaguncha avvalgi tartib saqlanadi, pauza ustun',()=>{
  assert.equal(at(defaults,'23:30').closed,false);
  for(const config of [defaults,day,night])assert.equal(at({...config,paused:1},'19:00').closed,true);
});
test('Notoʻgʻri va bir xil vaqtlarni rad etadi',()=>{
  assert(valid(night));
  for(const opens of ['24:00','7:00','00:60','',null,day.closes])assert(!valid({...day,opens}));
});
