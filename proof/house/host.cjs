/* takes what the app measured, and tells it which run this is */
const http=require('http'),fs=require('fs');const out=process.env.OUT||'out';fs.mkdirSync(out,{recursive:true});const log=out+'/log.jsonl';
http.createServer((q,r)=>{if(q.url==='/mode')return r.end(process.env.MODE||'drawing');
 let b='';q.on('data',d=>b+=d).on('end',()=>{fs.appendFileSync(log,b+'\n');console.log(b);r.end('ok');if(b.includes('"t":"done"'))fs.writeFileSync(out+'/done','1')})}).listen(8099,()=>console.log('listening'));
