// Koʻcha nomini toʻgʻrilash: xaritada (Yandex) eski nomi qolgan koʻchalar uchun.
// Sozlama matni, har qatorda bitta qoida:  Shinam: Chorvador = Tadbirkor
// Ikki nuqtadan oldin MFY nomi (ixtiyoriy): shu MFY dagi koʻcha almashadi, boshqa MFY dagi shu nomli koʻcha tegilmaydi.
const APO=/[\u02BB\u02BC\u2018\u2019\u0060\u00B4']/g;
const norm=s=>String(s||'').replace(APO,"'").replace(/\s+/g,' ').trim().toLowerCase();
const STREET=/^(ko'chasi|ko'cha|kochasi|tor ko'chasi|berk ko'chasi)$/;
const bare=s=>String(s||'').replace(/\s+/g,' ').trim().replace(/\s+(ko.?chasi|ko.?cha)$/i,'').trim();
function parse(text){
  const rules=[],bad=[];
  for(const line of String(text||'').split(/\r?\n/)){
    if(!line.trim())continue;
    const m=/^\s*(?:([^:=]{2,60}):)?\s*([^:=]{2,60}?)\s*=\s*([^:=]{2,60}?)\s*$/.exec(line);
    const a=m&&bare(m[2]),b=m&&bare(m[3]);
    if(!a||!b||a.length<2||b.length<2){bad.push(line.trim());continue}
    rules.push({m:norm(m[1]).replace(/\s+(mfy|mahalla.*)$/,''),a:norm(a),b});
  }
  return{rules,bad};
}
function apply(addr,rules){
  if(!addr||!rules||!rules.length)return addr;
  const parts=String(addr).split(','),n=parts.map(norm);
  const mfy=n.filter(p=>/(^|\s)(mahalla|mfy)(\s|$)/.test(p));
  for(let i=0;i<parts.length;i++)for(const r of rules){
    if(!n[i].startsWith(r.a+' ')||!STREET.test(n[i].slice(r.a.length+1)))continue;
    if(r.m&&!mfy.some(p=>p.startsWith(r.m+' ')))continue;
    const p=parts[i].trim(),suffix=p.split(/\s+/).slice(r.a.split(' ').length).join(' ');
    parts[i]=(parts[i].match(/^\s*/)[0])+r.b+' '+suffix;break;
  }
  return parts.join(',');
}
module.exports={parse,apply};
