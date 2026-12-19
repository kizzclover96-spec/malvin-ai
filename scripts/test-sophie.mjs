import assert from 'node:assert/strict'
import {createServer} from 'vite'
import {readFile} from 'node:fs/promises'
import {decodePack} from '../src/voice-scripts/pcmPack.ts'
const vite=await createServer({configFile:false,server:{host:'127.0.0.1',port:0,hmr:false,watch:null},optimizeDeps:{noDiscovery:true}})
const originalFetch=globalThis.fetch
try{
  await vite.listen()
  const origin='http://127.0.0.1:'+vite.httpServer.address().port
  globalThis.fetch=path=>{
    assert.equal(path,'/src/voices/sophie-Voice/audio.adpcm')
    return originalFetch(origin+path,{redirect:'error'})
  }
  const registry=await vite.ssrLoadModule('/src/voice-scripts/registry.ts')
  const pack=registry.voicePack('sophie')
  assert.equal(pack.name,'Sophie')
  const data=await registry.loadBundledVoiceClips(pack.id)
  assert.equal(data.length,259)
  const clips=new Map(data.map(c=>[c.id,c]))
  const preview=clips.get('sophie::hello')
  assert.ok(new Int16Array(preview.pcm).some(x=>Math.abs(x)>100))
  const metadata=JSON.parse(await readFile('src/voices/sophie-Voice/voice.json','utf8'))
  const damaged=Uint8Array.from(await readFile('src/voices/sophie-Voice/audio.adpcm'))
  damaged[0]^=1
  const {decodeAdpcmPack}=await import('../src/voice-scripts/adpcmPack.ts')
  await assert.rejects(decodeAdpcmPack(metadata.adpcm,['hello'],damaged.buffer))
  const {defaultConfig}=await vite.ssrLoadModule('/src/studio/defaults.ts')
  const {saveConfig,loadConfig}=await vite.ssrLoadModule('/src/studio/storage.ts')
  const {buildPackage,validatePackageBytes,checkCompatibility}=await vite.ssrLoadModule('/src/studio/package.ts')
  const {projectInstalledManifest,projectionBytes}=await vite.ssrLoadModule('/src/studio/aim/projection.ts')
  const local=new Map()
  globalThis.localStorage={getItem:k=>local.get(k),setItem:(k,v)=>local.set(k,v)}
  const config=defaultConfig()
  Object.assign(config.identity,{voicePackId:pack.id,voicePackVersion:pack.version,voiceGender:pack.gender})
  saveConfig(config,'local-sophie')
  const restored=loadConfig('local-sophie')
  assert.equal(restored.identity.voicePackId,'sophie')
  assert.equal(restored.identity.voicePackVersion,'1.0.0')
  clips.set('another::test',preview)
  const {bytes,manifest,sharedVoice}=await buildPackage(restored,clips)
  const check=await validatePackageBytes(bytes)
  assert.ok(check.ok,JSON.stringify(check.errors))
  assert.equal(manifest.resources.length,0)
  assert.equal(sharedVoice.manifest.resources.length,259)
  assert.equal(manifest.voiceManifest.external.sha256,sharedVoice.sha256)
  for(const r of sharedVoice.manifest.resources){
    const row=metadata.adpcm.responses.find(e=>e.id===r.id)
    assert.ok(r.voicePackId==='sophie'&&r.format==='adpcm_ima_wav'&&r.rate===16000&&r.size===row.bytes&&r.offset%4===0&&r.sha256===row.sha256)
  }
  const len=new DataView(bytes.buffer).getUint32(8,true)
  assert.ok(len<=192*1024)
  const info={proto:manifest.requires.protocol,hw:'neuralspine-s3-n16r8',fw:'9.0.3',caps:manifest.requires.capabilities,audio:{out:true,codecs:['pcm_s16le','adpcm_ima_wav','shared_voice_v1']},storage:{max:6*1024*1024,free:bytes.length}}
  assert.ok(checkCompatibility(manifest,info,bytes.length).ok)
  info.storage.max=bytes.length-1
  assert.ok(!checkCompatibility(manifest,info,bytes.length).ok)
  info.storage.max=6*1024*1024
  info.storage.free--
  assert.ok(!checkCompatibility(manifest,info,bytes.length).ok)
  const bad=bytes.slice();bad[bad.length-40]^=1
  assert.ok(!(await validatePackageBytes(bad)).ok)
  console.log('Sophie OK: 259 clips, selection, preview, project persistence, hashes, alignment, storage rejection, corruption rejection. ANTP bytes',bytes.length,'manifest',len)
  console.log('Independent AVPK',sharedVoice.bytes.length,'two ANTPs + voice',sharedVoice.bytes.length+bytes.length*2)
  const updated=structuredClone(restored);updated.identity.personality='friendly'
  const again=await buildPackage(updated,clips)
  assert.equal(again.sharedVoice.sha256,sharedVoice.sha256)
  assert.equal(again.manifest.resources.length,0)
  await import('node:fs/promises').then(async fs=>{
    await fs.mkdir('.local/shared-voice/slots',{recursive:true})
    await fs.writeFile('.local/shared-voice/slots/voice.avpk',sharedVoice.bytes)
    await fs.writeFile('.local/shared-voice/slots/a.antp',bytes)
    await fs.writeFile('.local/shared-voice/slots/b.antp',again.bytes)
  })
  const aim=projectInstalledManifest(manifest)
  assert.equal(aim.assistant.voice.packId,pack.id)
  console.log('AIM bytes',projectionBytes(aim).length)
  if(process.env.SOPHIE_TEST_SLOTS==='1'){
    const {mkdir,writeFile}=await import('node:fs/promises')
    await mkdir('.local/sophie/fullslots2',{recursive:true})
    for(const slot of ['a','b'])await writeFile('.local/sophie/fullslots2/'+slot+'.antp',bytes,{flag:'wx'})
  }
} finally {globalThis.fetch=originalFetch;await vite.close()}
