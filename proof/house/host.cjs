/* takes what the app measured, and a picture of the phone when it asks */
const http=require('http'),fs=require('fs'),{execSync}=require('child_process');const out=process.env.OUT||'out';fs.mkdirSync(out,{recursive:true});const log=out+'/log.jsonl';
const shot=n=>{const f=`${out}/${n}.png`;process.env.PLATFORM==='ios'?execSync(`xcrun simctl io booted screenshot ${f}`,{timeout:25000}):execSync(`adb exec-out screencap -p > ${f}`,{timeout:25000,killSignal:'SIGKILL'})};
http.createServer((q,r)=>{if(q.url.startsWith('/shot')){const n=q.url.split('?')[1].replace(/[^a-z-]/g,'');try{shot(n)}catch(e){console.log('shot failed',n,String(e).slice(0,200))}return r.end('ok')}
 let b='';q.on('data',d=>b+=d).on('end',()=>{fs.appendFileSync(log,b+'\n');console.log(b);r.end('ok');if(b.includes('"t":"done"'))fs.writeFileSync(out+'/done','1')})}).listen(8099,()=>console.log('listening'));
