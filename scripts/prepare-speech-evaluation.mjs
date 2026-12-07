// Explicit evaluation setup only. Downloads small fixed candidates into ignored workspace storage.
import {mkdir,readFile,writeFile,rename,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const root='.local/speech-eval';await mkdir(root,{recursive:true});
const piper='b9110752e0ab85cfcf6fc4606b9a08df4c5c1c25',whisper='5359861c739e955e79d9a303bcbc70fb988958b1';
const resources=[
 {id:'whisper-windows',file:'whisper-bin-Win32.zip',url:'https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-Win32.zip',bytes:5742070,sha256:'6758a64559eaf8a83e74b50040a234fb9a690c6e97190c1576216c90bbd8f7ec',license:'MIT',provenance:'official GitHub release digest',revision:'5eaee0cc9024eb9e9a99469199920c8b7f5cb9ec'},
 {id:'whisper-tiny-en-q5',file:'ggml-tiny.en-q5_1.bin',url:`https://huggingface.co/ggerganov/whisper.cpp/resolve/${whisper}/ggml-tiny.en-q5_1.bin`,bytes:32166155,sha256:'c77c5766f1cef09b6b7d47f21b546cbddd4157886b3b5d6d4f709e91e66c7c2b',license:'MIT',provenance:'pinned official model LFS digest',revision:whisper},
 {id:'piper-hifi92',file:'en_US-hifi_tts_92-medium.onnx',url:`https://huggingface.co/rhasspy/piper-voices/resolve/${piper}/en/en_US/hifi_tts_92/medium/en_US-hifi_tts_92-medium.onnx`,bytes:63221984,sha256:'14d19c09e5b08c9416ef856fd669118f91813b0772714e3d989adbd70f05ff91',license:'dataset CC BY 4.0; model card/provenance retained',provenance:'pinned model LFS digest',revision:piper},
 {id:'piper-config',file:'en_US-hifi_tts_92-medium.onnx.json',url:`https://huggingface.co/rhasspy/piper-voices/resolve/${piper}/en/en_US/hifi_tts_92/medium/en_US-hifi_tts_92-medium.onnx.json`,bytes:6409,license:'voice configuration; see model card',revision:piper},
 {id:'piper-card',file:'PIPER_MODEL_CARD.md',url:`https://huggingface.co/rhasspy/piper-voices/raw/${piper}/en/en_US/hifi_tts_92/medium/MODEL_CARD`,bytes:1422,license:'model provenance; Hi-Fi TTS NVIDIA CC BY 4.0 attribution',revision:piper},
 {id:'vosk-small-en',file:'vosk-model-small-en-us-0.15.zip',url:'https://alphacephei.com/vosk/models/vosk-model-small-en-us-0.15.zip',maximumBytes:50000000,license:'Apache-2.0',provenance:'official HTTPS first-fetch pin; no independent published SHA established'},
 {id:'whisper-license',file:'WHISPER_LICENSE.txt',url:'https://raw.githubusercontent.com/ggml-org/whisper.cpp/5eaee0cc9024eb9e9a99469199920c8b7f5cb9ec/LICENSE',maximumBytes:10000,license:'MIT'},
];
let previous=[];try{previous=JSON.parse(await readFile('docs/benchmarks/milestone-6-speech-resources.json','utf8')).resources;}catch{}
for(const spec of resources){let data;try{data=await readFile(root+'/'+spec.file);}catch{}
 if(!data){const r=await fetch(spec.url,{headers:{'User-Agent':'Malvin-local-speech-evaluation'},signal:AbortSignal.timeout(180000)});if(!r.ok||!r.body)throw Error('Resource HTTP '+r.status+': '+spec.id);const parts=[];let total=0;const limit=spec.bytes??spec.maximumBytes;
  for await(const part of r.body){total+=part.byteLength;if(total>limit){await r.body.cancel().catch(()=>{});throw Error('Resource too large');}parts.push(part);}data=Buffer.concat(parts);
 }
 const digest=createHash('sha256').update(data).digest('hex'),expected=spec.sha256??previous.find(p=>p.id===spec.id)?.sha256;
 if(spec.bytes&&data.length!==spec.bytes||expected&&digest!==expected)throw Error('Resource integrity failed: '+spec.id);
 await writeFile(root+'/'+spec.file+'.verified',data);await rename(root+'/'+spec.file+'.verified',root+'/'+spec.file);spec.bytes=data.length;spec.sha256=digest;console.log('Verified',spec.id,data.length,'bytes');
}
await mkdir('docs/benchmarks',{recursive:true});await writeFile('docs/benchmarks/milestone-6-speech-resources.json',JSON.stringify({schemaVersion:1,at:new Date().toISOString(),scope:'Developer evaluation only, not production/native resource approval',resources},null,2)+'\n');
