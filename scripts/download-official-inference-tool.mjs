import {open,stat,rename} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
const [url,file]=process.argv.slice(2),u=new URL(url);
if(u.protocol!=='https:'||!['dl.google.com','codeload.github.com'].includes(u.hostname))throw Error('Official tool host required');
try{await stat(file);process.exit(0);}catch(e){if(e.code!=='ENOENT')throw e;}
const response=await fetch(url,{headers:{Range:'bytes=0-0'},signal:AbortSignal.timeout(30000)});
const range=response.headers.get('content-range');
if(response.status!==206||!range){
 const bytes=new Uint8Array(await response.arrayBuffer());if(!response.ok||bytes.length>100_000_000)throw Error('Source archive response invalid');
 const out=await open(file,'wx');await out.writeFile(bytes);await out.close();
}else{
 const size=Number(range.split('/')[1]);await response.body.cancel();if(!Number.isSafeInteger(size)||size>1_500_000_000)throw Error('Invalid tool archive size');
 const part=file+'.range.part',out=await open(part,'wx');await out.truncate(size);let offset=0,finished=0;
 try{await Promise.all(Array.from({length:6},async()=>{for(;;){const start=offset;offset+=4*1024**2;if(start>=size)return;const end=Math.min(size-1,start+4*1024**2-1);let bytes;
   for(let attempt=0;attempt<3;attempt++){try{const r=await fetch(url,{headers:{Range:`bytes=${start}-${end}`},signal:AbortSignal.timeout(60000)});if(r.status!==206||r.headers.get('content-range')!==`bytes ${start}-${end}/${size}`)throw Error('Tool range mismatch');bytes=new Uint8Array(await r.arrayBuffer());if(bytes.length!==end-start+1)throw Error('Tool range size mismatch');break;}catch(e){if(attempt===2)throw e;}}
   let at=0;while(at<bytes.length){const r=await out.write(bytes,at,bytes.length-at,start+at);if(!r.bytesWritten)throw Error('Tool write failed');at+=r.bytesWritten;}finished+=bytes.length;
 }}));await out.sync();}finally{await out.close();}
 if(finished!==size)throw Error('Incomplete tool download');await rename(part,file);
}
const hash=createHash('sha256');for await(const chunk of createReadStream(file))hash.update(chunk);console.log(JSON.stringify({file,bytes:(await stat(file)).size,sha256:hash.digest('hex')}));
