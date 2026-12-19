import {readFile,readdir} from 'node:fs/promises';
import path from 'node:path';
import {build} from 'esbuild';
import {projectInstalledManifest,projectionBytes} from '../../src/studio/aim/projection.ts';
export async function makeAimFixtures(options = {}) {
  const root=path.resolve('src/roles');
  const roles=await Promise.all((await readdir(root,{withFileTypes:true})).filter(x=>x.isDirectory()&&x.name.endsWith('-Role')).map(async x=>Object.fromEntries(await Promise.all(['manifest','instructions','commands','knowledge','routines','triggers','memory','responses','capabilities','onboarding'].map(async name=>[name,JSON.parse(await readFile(path.join(root,x.name,name+'.json'),'utf8'))])))));
  const bundled=await build({stdin:{contents:"export {defaultConfig} from './src/studio/defaults'; export {buildPackage,validatePackageBytes} from './src/studio/package'; export {voiceClipKey} from './src/voice-scripts/clipKey';",resolveDir:process.cwd(),loader:'ts'},bundle:true,format:'esm',platform:'node',write:false,define:{'import.meta.env.DEV':'false'},plugins:[{name:'fixture-roles',setup(b){b.onResolve({filter:/roles[\\/]registry$/},()=>({path:'roles',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:`const packs=${JSON.stringify(roles)}; export const rolePack=id=>packs.find(p=>p.manifest.id===id);`}));}}]});
  const pkg=await import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].contents).toString('base64'));
  const voice=JSON.parse(await readFile('src/voices/response-manifest.json','utf8')),fixtures=[];
  for(const mode of ['basic','spindle_0_2','spindle_0_3']) for(const revision of [1,2]){
    const c=pkg.defaultConfig();c.id='11111111-1111-4111-8111-111111111111';c.ownership.ownerAccountId='dev-22222222-2222-4222-8222-222222222222';
    Object.assign(c.ownership,{configurationVersion:revision,createdAt:'2026-12-10T00:00:00.000Z',lastConfigurationUpdateAt:`2026-12-10T00:00:0${revision}.000Z`});
    c.packageVersion=`1.0.${revision-1}`;c.identity.name=revision===1?'Synthetic Ale-X':'Synthetic Ale-X updated';c.identity.voicePackId='synthetic-voice';c.identity.voicePackVersion='1.0.0';
    c.intelligenceModeId=mode;c.intelligence={basic:'basic',spindle_0_2:'advanced',spindle_0_3:'connected'}[mode];
    c.profile.preferredName='EXCLUDED_OWNER_PROFILE';c.profile.custom=[{id:'synthetic-contact',label:'emergency contact',value:'EXCLUDED_CONTACT_ASSIGNMENT',onDevice:true}];
    const clips=new Map(voice.responses.filter(r=>r.required!==false).map(r=>[pkg.voiceClipKey('synthetic-voice',r.id),{id:r.id,name:r.id+'.wav',rate:16000,channels:1,pcm:new Int16Array(160).buffer}]));
    const built=await pkg.buildPackage(c,clips,new Date('2026-12-10T00:00:00Z'));const projection=projectInstalledManifest(built.manifest);
    fixtures.push({...(options.includePackages?{package:built}:{}),mode,revision,antpBodySha256:built.sha256,antpBytes:built.bytes.length,projectionBytes:projectionBytes(projection).length,configuration:projection});
  }
  return fixtures;
}
