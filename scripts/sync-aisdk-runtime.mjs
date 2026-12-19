import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
const args=process.argv.slice(2),check=args.includes('--check'),at=args.indexOf('--phone-root');
if(at<0||!args[at+1])throw Error('--phone-root required');
const root=process.cwd(),target=path.resolve(args[at+1],'src/intelligence/vendor');
const ts=createRequire(path.resolve(args[at+1],'package.json'))('typescript');
const pending=['src/studio/aisdk/index.ts','src/studio/ake/bundled.ts'],seen=new Map();
while(pending.length){
  const file=pending.shift();if(seen.has(file))continue;
  if(!file.startsWith('src/studio/')&&!file.startsWith('supabase/functions/_shared/'))throw Error('Nonportable dependency: '+file);
  const source=await readFile(path.join(root,file),'utf8');seen.set(file,source);
  for(const entry of ts.preProcessFile(source,true,true).importedFiles){
    if(!entry.fileName.startsWith('.'))throw Error('External dependency: '+entry.fileName+' in '+file);
    let ref=path.posix.normalize(path.posix.join(path.posix.dirname(file),entry.fileName));
    if(!path.posix.extname(ref))ref+='.ts';
    pending.push(ref);
  }
}
const records=[];
for(const [file,source] of [...seen].sort()){
  // Keep the exact existing engines, type contracts and relative tree. No implementation fork.
  records.push({file,bytes:Buffer.byteLength(source),sha256:createHash('sha256').update(source).digest('hex')});
  const output=path.join(target,file);if(check){if(await readFile(output,'utf8')!==source)throw Error('SDK drift: '+file);}else{await mkdir(path.dirname(output),{recursive:true});await writeFile(output,source);}
}
const usage=await readFile('src/studio/usage.ts','utf8'),modes=await readFile('src/studio/intelligence.ts','utf8');
const weights=usage.match(/export const DEFAULT_LOCAL_VIN_POLICY: Record<string, number> = \{[\s\S]*?\n\};/)[0];
const version=modes.match(/export const VIN_POLICY_VERSION = \d+;/)[0];
const classification=usage.slice(usage.indexOf('export function classifyLocalInteraction'),usage.indexOf('\nfunction readEvents'));
const policyTypes=usage.slice(usage.indexOf('export type VinCategory'),usage.indexOf('/** Local weights'));
const outputs=[['vin-policy.ts',"// Generated from existing Studio reporting policy. Local Vins never gate offline operation.\nimport type {EngineOutput} from './src/studio/engine.ts';\nimport type {DeviceAssistant} from './src/studio/types.ts';\n"+version+'\n'+policyTypes+weights+'\n'+classification+'\n'],['manifest.json',JSON.stringify({sdkVersion:'0.8.0',source:'Malvin Studio; project licensing applies',files:records},null,2)+'\n']];
for(const [name,text] of outputs){const output=path.join(target,name);if(check){if(await readFile(output,'utf8')!==text)throw Error('SDK metadata drift: '+name);}else await writeFile(output,text);}
console.log(`${check?'Verified':'Copied'} AISDK 0.8.0: ${records.length} unchanged source/type modules, ${records.reduce((n,r)=>n+r.bytes,0)} bytes. No external dependencies.`);
