import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createServer} from 'vite'
import {neuralFrameDefaults,validNeuralFrame,neuralFrameFrame} from '../../supabase/functions/_shared/neuralframe.ts'
const p=neuralFrameDefaults()
assert.ok(validNeuralFrame(p))
for(const bad of [{...p,brightness:.11},{...p,speed:NaN},{...p,enabled:1},{...p,pattern:'unknown'},{...p,budgetMa:9999},{...p,version:2}]){
 assert.ok(!validNeuralFrame(bad));assert.throws(()=>neuralFrameFrame(bad))
}
assert.equal(neuralFrameFrame(p).length,16);assert.equal(neuralFrameFrame({...p,brightness:.1})[2],10)
const server=await createServer({configFile:false,server:{host:'127.0.0.1',port:0,watch:null,hmr:false},optimizeDeps:{noDiscovery:true}})
try{
 const {defaultConfig}=await server.ssrLoadModule('/src/studio/defaults.ts')
 const {buildPackage,validatePackageBytes}=await server.ssrLoadModule('/src/studio/package.ts')
 const {projectInstalledManifest}=await server.ssrLoadModule('/src/studio/aim/projection.ts')
 const {saveConfig,loadConfig}=await server.ssrLoadModule('/src/studio/storage.ts')
 const {decodeAdpcmPack}=await server.ssrLoadModule('/src/voice-scripts/adpcmPack.ts')
 const meta=JSON.parse(await readFile('src/voices/sophie-Voice/voice.json','utf8')),raw=Uint8Array.from(await readFile('src/voices/sophie-Voice/audio.adpcm'))
 const clips=new Map((await decodeAdpcmPack(meta.adpcm,['hello'],raw.buffer)).map(c=>['sophie::'+c.id,c]))
 const config=defaultConfig();Object.assign(config.identity,{voicePackId:'sophie',voicePackVersion:'1.0.0'})
 const before=await buildPackage(config,clips);config.neuralFrame=p
 const after=await buildPackage(config,clips)
 assert.equal(before.sharedVoice.sha256,after.sharedVoice.sha256)
 assert.ok((await validatePackageBytes(after.bytes)).ok)
 const projected=projectInstalledManifest(after.manifest)
 assert.deepEqual(projected.extensions.neuralFrame,p)
 assert.ok(!projectInstalledManifest(before.manifest).extensions.neuralFrame)
 const values=new Map();globalThis.localStorage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)}
 saveConfig(config,'nf-owner');assert.deepEqual(loadConfig('nf-owner').neuralFrame,p)
 assert.equal(loadConfig('another-owner').neuralFrame,undefined)
 console.log('NeuralFrame closed preference schema, safety bounds, ANTP, legacy AIM, owner-scoped persistence and immutable Sophie checks passed')
}finally{await server.close()}
