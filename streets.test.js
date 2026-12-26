const test=require('node:test'),assert=require('node:assert/strict'),{parse,apply}=require('./streets');
const A='Andijon viloyati, Izboskan tumani, Poytug‘, ';
test('eski koʻcha nomi faqat koʻrsatilgan MFY da almashadi',()=>{
  const{rules,bad}=parse('Shinam: Chorvador = Tadbirkor\n\n');assert.deepEqual(bad,[]);
  assert.equal(apply(A+'Shinam mahalla fuqarolar yigʻini, Chorvador koʻchasi, 42',rules),A+'Shinam mahalla fuqarolar yigʻini, Tadbirkor koʻchasi, 42');
  assert.equal(apply(A+'Shinam mahalla fuqarolar yigʻini, Chorvador koʻchasi',rules),A+'Shinam mahalla fuqarolar yigʻini, Tadbirkor koʻchasi');
  for(const x of[A+'Alisher Navoiy mahalla fuqarolar yigʻini, Chorvador koʻchasi, 5',A+'Shinam mahalla fuqarolar yigʻini, Toʻquvchi koʻchasi, 1',A+'Chorvador koʻchasi, 5','Andijon viloyati, Chorvador aholi punkti','',undefined])assert.equal(apply(x,rules),x);
});
test('MFY siz qoida, apostrof turlari, "MFY" va "koʻchasi" soʻzlari bilan yozilgani ham ishlaydi',()=>{
  const r=parse("To'quvchi = Yangi hayot\nShinam MFY: qum koʻcha koʻchasi = Bogʻbon ko'chasi").rules;
  assert.equal(apply('Poytug‘, Toʻquvchi koʻchasi, 7, 2-kirish',r),'Poytug‘, Yangi hayot koʻchasi, 7, 2-kirish');
  assert.equal(apply('Poytug‘, Shinam mahalla fuqarolar yigʻini, Qum Koʻcha koʻchasi, 7',r),'Poytug‘, Shinam mahalla fuqarolar yigʻini, Bogʻbon koʻchasi, 7');
  assert.equal(apply('Chorvador 2-tor koʻchasi',parse('Chorvador = X1').rules),'Chorvador 2-tor koʻchasi');
});
test('notoʻgʻri qator aytiladi',()=>assert.deepEqual(parse('Shinam Chorvador Tadbirkor\na = b\nChorvador = Tadbirkor').bad,['Shinam Chorvador Tadbirkor','a = b']));
