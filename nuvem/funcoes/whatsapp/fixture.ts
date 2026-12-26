export const secret='synthetic-wa-secret';
export function payload(n=1,phone='12345678',waba='98765432'){
 return {object:'whatsapp_business_account',entry:[{id:waba,changes:[{field:'messages',value:{metadata:{phone_number_id:phone,display_phone_number:'5511000000000'},messages:Array.from({length:n},(_,i)=>({id:'fixture-'+i,from:'5511999999999',type:'text',text:{body:'synthetic'},timestamp:'1797465600'}))}}]}]};
}
export async function signed(data:unknown,good=true){
 const raw=JSON.stringify(data);
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const mac=Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(raw))),b=>b.toString(16).padStart(2,'0')).join('');
 return new Request('https://example.test/whatsapp',{method:'POST',headers:{'x-hub-signature-256':'sha256='+(good?mac:'0'.repeat(64))},body:raw});
}
