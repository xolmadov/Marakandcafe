'use strict';
// Ommaviy xabar tagidagi tugmalar
const shareUrl=(link,first)=>link?'https://t.me/share/url?url='+encodeURIComponent(link)+'&text='+encodeURIComponent('Marakand taomlariga shu botdan buyurtma bering'+(first?`: birinchi buyurtmangizga ${first}% chegirma`:', har bir buyurtmadan keshbek yigʻiladi')):'';
const bcButtons=({menu,wa,share})=>[
  ...(menu&&wa?[[{text:'Menyuni ochish',web_app:{url:wa}}]]:[]),
  ...(share?[[{text:'🎁 Doʻstni taklif qilish',url:share}]]:[])
];
module.exports={bcButtons,shareUrl};
