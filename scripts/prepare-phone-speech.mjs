// Explicit free development setup; no deployment, device access or contributor/model downloads.
import {readFile,mkdir,writeFile,copyFile} from 'node:fs/promises';import path from 'node:path';import {createHash} from 'node:crypto';
const args=process.argv.slice(2),at=args.indexOf('--phone-root');if(at<0||!args[at+1])throw Error('--phone-root required');
const phone=path.resolve(args[at+1]),lock=JSON.parse(await readFile('scripts/phone-speech-resources.lock.json','utf8')),cache=path.resolve('.local/system-eval/phase6-20261211');await mkdir(cache,{recursive:true});
for(const item of lock.android){
 const cached=path.join(cache,item.file);let bytes;try{bytes=await readFile(cached);}catch(e){if(e.code!=='ENOENT')throw e;const response=await fetch(item.url,{signal:AbortSignal.timeout(60000)});if(!response.ok)throw Error('Runtime download failed');bytes=Buffer.from(await response.arrayBuffer());}
 if(bytes.length!==item.bytes||createHash('sha256').update(bytes).digest('hex')!==item.sha256)throw Error('Pinned runtime integrity mismatch');await writeFile(cached,bytes);const folder=path.join(phone,'android/app/libs/phase6');await mkdir(folder,{recursive:true});await writeFile(path.join(folder,item.file),bytes);
}
const model=path.resolve('.local/speech-eval',lock.model.file),bytes=await readFile(model);if(bytes.length!==lock.model.bytes||createHash('sha256').update(bytes).digest('hex')!==lock.model.sha256)throw Error('Cached speech model integrity mismatch');
const assets=path.join(phone,'android/app/src/main/assets/phase6');await mkdir(assets,{recursive:true});await copyFile(model,path.join(assets,lock.model.file));
console.log('Pinned Vosk/JNA runtime installed; existing cached model reused. No voice identity or model approval inferred.');
