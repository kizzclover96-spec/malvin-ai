import {readFile,readdir,stat} from 'node:fs/promises';import path from 'node:path';import {createHash} from 'node:crypto';
import {validVoiceAssets} from '../src/voice-scripts/assets.ts';
const root=path.resolve(process.argv[2]??'src/voices');let count=0;
function audioHeader(data,format){
 if(format==='wav')return data.length>=44&&data.toString('ascii',0,4)==='RIFF'&&data.toString('ascii',8,12)==='WAVE'&&data.toString('ascii',12,16)==='fmt '&&data.readUInt16LE(20)===1&&data.readUInt16LE(22)===1&&[16000,22050,24000,44100,48000].includes(data.readUInt32LE(24))&&data.readUInt16LE(34)===16;
 if(format==='m4a')return data.length>16&&data.toString('ascii',4,8)==='ftyp';
 if(format==='mp3'){for(let i=0;i<Math.min(data.length-4,8192);i++){const a=data[i],b=data[i+1],c=data[i+2],d=data[i+3];if(a===255&&(b&224)===224&&((b>>1)&3)===1&&(d>>6)===3&&((b>>3)&3)===2&&((c>>2)&3)===1&&[3,4].includes(c>>4))return true;}return false;}
 return true; // Model decoding/compatibility requires the explicitly named native provider.
}
for(const dir of await readdir(root,{withFileTypes:true})){
 if(!dir.isDirectory()||!dir.name.endsWith('-Voice'))continue;
 const pack=path.join(root,dir.name),file=path.join(pack,'voice-assets.json');let value;
 try{value=JSON.parse(await readFile(file,'utf8'));}catch(e){if(e.code==='ENOENT')continue;throw e;}
 if(!validVoiceAssets(value))throw Error(dir.name+': invalid voice asset manifest');
 for(const a of value.assets){const target=path.resolve(pack,a.file);if(!target.startsWith(pack+path.sep))throw Error('Unsafe resource path');if(!(await stat(target)).isFile())throw Error('Missing resource');const data=await readFile(target);if(data.length!==a.bytes||createHash('sha256').update(data).digest('hex')!==a.sha256)throw Error(dir.name+': resource integrity mismatch '+a.id);if(!audioHeader(data,a.format))throw Error(dir.name+': incompatible audio header '+a.id);}
 count++;console.log(`${dir.name}: ${value.review}, ${value.assets.length} verified assets, ${value.assets.reduce((n,a)=>n+a.bytes,0)} bytes. ${value.review==='approved'?'Compatibility and rights still require provider/installer review.':'Unavailable for installation.'}`);
}
console.log(`Validated ${count} supplemental voice manifest(s); no automatic approval or publication.`);
