const {createHmac,timingSafeEqual}=require('node:crypto');
const lifetime=30*24*60*60*1000;
function signature(secret,value){
  return createHmac('sha256',secret).update('marakand-keyboard-v1:'+value).digest('base64url');
}
function keyboardLink(base,route,id,secret,now=Date.now()){
  const value=id+'.'+(now+lifetime);
  return base+'/'+(route==='orders'?'?open=orders':'')+'#launch='+value+'.'+signature(secret,value);
}
function keyboardUser(token,secret,now=Date.now()){
  if(!secret)return null;
  const parts=/^(\d{1,16})\.(\d{13})\.([\w-]{43})$/.exec(token||'');
  if(!parts||!Number.isSafeInteger(+parts[1])||+parts[2]<=now)return null;
  const expected=signature(secret,parts[1]+'.'+parts[2]);
  return timingSafeEqual(Buffer.from(parts[3]),Buffer.from(expected))?+parts[1]:null;
}
module.exports={keyboardLink,keyboardUser};
