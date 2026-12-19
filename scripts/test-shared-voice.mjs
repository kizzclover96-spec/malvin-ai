import assert from 'node:assert/strict'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {createServer} from 'vite'
const server=await createServer({configFile:false,server:{host:'127.0.0.1',port:0,watch:null,hmr:false},optimizeDeps:{noDiscovery:true}})
try{
 const {DeviceSession}=await server.ssrLoadModule('/src/studio/transfer/session.ts')
 const {FrameParser,encodeFrame,jsonBytes,parseJson,readU32,MSG}=await server.ssrLoadModule('/src/studio/transfer/protocol.ts')
 const {buildPackage,validatePackageBytes}=await server.ssrLoadModule('/src/studio/package.ts')
 const {buildVoiceLibrary,verifyVoiceLibrary}=await server.ssrLoadModule('/src/voice-scripts/sharedVoice.ts')
 const {decodeAdpcmPack}=await server.ssrLoadModule('/src/voice-scripts/adpcmPack.ts')
 const {defaultConfig}=await server.ssrLoadModule('/src/studio/defaults.ts')
 const m=JSON.parse(await readFile('src/voices/sophie-Voice/voice.json','utf8')),raw=Uint8Array.from(await readFile('src/voices/sophie-Voice/audio.adpcm'))
 const clips=new Map((await decodeAdpcmPack(m.adpcm,['hello'],raw.buffer)).map(c=>['sophie::'+c.id,c]))
 const library=await buildVoiceLibrary('sophie','1.0.0',clips)
 assert.equal((await verifyVoiceLibrary(library.bytes,library.reference)).resources.length,259)
 const corrupt=library.bytes.slice();corrupt[500]^=1
 await assert.rejects(verifyVoiceLibrary(corrupt,library.reference))
 const info={proto:1,fw:'9.0.3',hw:'neuralspine-s3-n16r8',caps:[],installed:null,audio:{out:true,in:false,codecs:['shared_voice_v1','adpcm_ima_wav']},storage:{max:4000000,free:4000000}}
 // Controlled protocol fixture. It does not assert native authentication or flash behavior.
 class Fixture {
  label='shared voice fixture';kind='simulated';parser=new FrameParser();files=new Map();pins=new Set();offset=0;target=null;writes=0;fail=false;verified=false;staging=null;tamper=false;available=4000000
  setReceiver(fn){this.receive=fn}async open(){}async close(){}requireTarget(hash,bytes){this.target={hash,bytes}}
  async write(bytes){for(const f of this.parser.push(bytes)){
   const send=(type,p)=>this.receive(encodeFrame(type,f.seq,p))
   if(f.type===MSG.HELLO){send(MSG.HELLO_ACK,jsonBytes(info));continue}
   assert.ok(this.target,'owner approval fixture required')
   if(f.type===MSG.BEGIN){
    const r=parseJson(f.payload);assert.equal(r.sha256,this.target.hash);assert.equal(r.size,this.target.bytes)
    if(r.kind==='voice-remove'){
      const ok=!this.pins.has(r.sha256)&&this.files.has(r.sha256)
      if(ok)this.files.delete(r.sha256)
      send(MSG.BEGIN_ACK,jsonBytes({ok}));continue
    }
    assert.equal(r.kind,'voice')
    if(this.files.has(r.sha256)){await verifyVoiceLibrary(this.files.get(r.sha256),library.reference);send(MSG.BEGIN_ACK,jsonBytes({ok:true,already:true}));continue}
    if(r.size>this.available){send(MSG.BEGIN_ACK,jsonBytes({ok:false,code:'NO_SPACE'}));continue}
    if(!this.staging)this.staging=new Uint8Array(r.size)
    send(MSG.BEGIN_ACK,jsonBytes({ok:true,resumeOffset:this.offset}))
   }else if(f.type===MSG.DATA){
    if(this.fail){this.fail=false;throw Error('controlled disconnect')}
    const at=readU32(f.payload);assert.equal(at,this.offset);this.staging.set(f.payload.subarray(4),at);this.offset+=f.payload.length-4;this.writes++
    const ack=new Uint8Array(4);new DataView(ack.buffer).setUint32(0,this.offset,true);send(MSG.ACK,ack)
   }else if(f.type===MSG.ABORT){
    this.staging=null;this.offset=0;this.verified=false;send(MSG.ABORT_ACK,jsonBytes({ok:true}))
   }else if(f.type===MSG.END){
    await verifyVoiceLibrary(this.staging,library.reference);this.verified=true;send(MSG.VERIFY,jsonBytes({ok:true}))
   }else if(f.type===MSG.COMMIT){
    assert.ok(this.verified);
    if(this.tamper)this.staging[500]^=1
    await verifyVoiceLibrary(this.staging,library.reference)
    this.files.set(this.target.hash,this.staging);this.staging=null;this.offset=0
    send(MSG.COMMIT_ACK,jsonBytes({ok:true,sha256:this.target.hash,bytes:this.target.bytes}))
   }
  }}
 }
 const transport=new Fixture(),session=await DeviceSession.connect(transport)
 transport.available=library.bytes.length-1
 await assert.rejects(session.ensureVoice(library),/staging failed/)
 assert.equal(transport.files.size,0)
 transport.available=4000000
 const controller=new AbortController()
 await assert.rejects(session.ensureVoice(library,{signal:controller.signal,onProgress:()=>controller.abort()}))
 assert.equal(transport.files.size,0);assert.equal(transport.staging,null)
 transport.fail=true
 await assert.rejects(session.ensureVoice(library))
 assert.equal(transport.files.size,0)
 await session.ensureVoice(library)
 assert.equal(transport.files.size,1)
 const writes=transport.writes
 await session.ensureVoice(library)
 assert.equal(transport.writes,writes,'verified installed library must not retransmit')
 const c=defaultConfig();Object.assign(c.identity,{voicePackId:'sophie',voicePackVersion:'1.0.0'})
 const a=await buildPackage(c,clips);c.identity.personality='friendly';const b=await buildPackage(c,clips)
 assert.equal(a.sharedVoice.sha256,b.sharedVoice.sha256)
 assert.equal(a.manifest.resources.length,0);assert.equal(b.manifest.resources.length,0)
 assert.ok((await validatePackageBytes(a.bytes)).ok);assert.ok((await validatePackageBytes(b.bytes)).ok)
 await assert.rejects(session.install({...a,sharedVoice:undefined}),/referenced voice library must be loaded/)
 transport.pins.add(a.manifest.voiceManifest.external.sha256)
 await assert.rejects(session.removeVoice(library.reference),/removal refused/)
 assert.equal(transport.files.size,1)
 const damagedInstalled=transport.files.get(library.sha256).slice();damagedInstalled[500]^=1
 transport.files.set(library.sha256,damagedInstalled)
 await assert.rejects(session.ensureVoice(library))
 transport.files.set(library.sha256,library.bytes)
 await session.ensureVoice(library)
 transport.pins.clear()
 await session.removeVoice(library.reference)
 assert.equal(transport.files.size,0)
 const total=library.bytes.length+a.bytes.length+b.bytes.length
 assert.ok(total<Math.floor(5715521*.75))
 await mkdir('.local/shared-voice/slots',{recursive:true})
 await writeFile('.local/shared-voice/slots/voice.avpk',library.bytes)
 await writeFile('.local/shared-voice/slots/a.antp',a.bytes)
 await writeFile('.local/shared-voice/slots/b.antp',b.bytes)
 console.log(JSON.stringify({voice:library.bytes.length,antp:a.bytes.length,total,recordings:259,interrupted:true,resumed:true,noRetransmission:true,integrity:true,rollbackPins:a.manifest.voiceManifest.external.sha256===b.manifest.voiceManifest.external.sha256}))
 await session.close()
 const changed=new Fixture(),other=await DeviceSession.connect(changed)
 changed.tamper=true
 await assert.rejects(other.ensureVoice(library))
 assert.equal(changed.files.size,0,'post-verification corruption must not commit')
 await other.close()
}finally{await server.close()}
