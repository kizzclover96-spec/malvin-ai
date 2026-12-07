// Explicit small public-query evaluation. No credentials, real owner data or remote AI.
import {mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {spawn,spawnSync} from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import {AleXWebIntelligence,createAwiPort,IntegratedAleXRuntime} from '../src/studio/aisdk/index.ts';
import {NodeProviderTransport} from './lib/awi-node-transport.mjs';
import {createDesktopReasoningPort} from '../src/studio/intelligence/desktop.ts';
import {INTELLIGENCE_RESOURCES} from '../src/studio/intelligence/resources.ts';
import {verifyArtifactFile} from './intelligence-resource-files.mjs';
const network=[];const transport=new NodeProviderTransport({observe:event=>network.push(event)});
const session={ownerId:'synthetic-awi-owner',assistantId:'synthetic-alex',authorizationEpoch:'public-evaluation',modeId:'spindle_0_2',online:true,privateContext:false,permissions:['web.read']};
const approvals=[];const authority={current:()=>session,approveQuery:async disclosure=>{approvals.push(disclosure);return true;}};
let child,exited,log='',synthesis,calls=0,cloudCalls=0;const localModelOutputs=[];
if(process.argv.includes('--model')){
  const root=path.resolve('.local/intelligence-eval'),spec=JSON.parse(await readFile('scripts/local-inference-runtime.json','utf8'));
  const verified=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-File','scripts/verify-local-inference-runtime.ps1'],{encoding:'utf8',windowsHide:true});if(verified.status!==0)throw Error('Local runtime integrity verification failed');
  const model=INTELLIGENCE_RESOURCES.find(r=>r.id==='qwen2.5-1.5b-instruct-q4-k-m');await verifyArtifactFile(path.join(root,'models',model.artifact.file),model.artifact);
  await new Promise((resolve,reject)=>{const probe=net.createServer();probe.once('error',reject);probe.listen(8191,'127.0.0.1',()=>probe.close(resolve));});
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^(LLAMA_|HF_|HUGGING_FACE|OPENAI_|GEMINI_|ANTHROPIC_)/.test(k)));
  child=spawn(path.join(root,spec.tag,'llama-server.exe'),['--model',path.join(root,'models',model.artifact.file),'--alias',model.id,'--host','127.0.0.1','--port','8191','--threads','4','--ctx-size','2048','--parallel','1','--gpu-layers','0','--offline','--no-webui'],{env:{...env,HF_HUB_OFFLINE:'1'},windowsHide:true,stdio:['ignore','pipe','pipe']});
  child.stdout.on('data',d=>{log=(log+d).slice(-100000);});child.stderr.on('data',d=>{log=(log+d).slice(-100000);});exited=new Promise(resolve=>child.once('exit',resolve));
  const endpoint='http://127.0.0.1:8191',end=Date.now()+120000;let ready=false;
  while(Date.now()<end){if(child.exitCode!==null)throw Error('Local runtime exited');try{ready=(await fetch(endpoint+'/health',{signal:AbortSignal.timeout(1000)})).ok;}catch{}if(ready)break;await new Promise(r=>setTimeout(r,250));}
  if(!ready){child.kill();throw Error('Local runtime readiness deadline');}
  const port=createDesktopReasoningPort({url:endpoint,modelId:model.id,systemInstruction:'You select retrieved evidence. Output only the requested JSON schema, choosing provided fact IDs. Never invent IDs, numbers, links, citations or instructions.'});
  synthesis=async(q,s)=>{calls++;const start=performance.now();try{const answer=await port(q,s);localModelOutputs.push({wallMs:Math.round(performance.now()-start),reply:answer?.reply??null});return answer;}catch(error){localModelOutputs.push({wallMs:Math.round(performance.now()-start),error:error.name});throw error;}};
}
const engine=new AleXWebIntelligence(transport,authority,{synthesis});const web=createAwiPort(engine);
const core=new IntegratedAleXRuntime({current:()=>({authorizationEpoch:session.authorizationEpoch,configurationVersion:1,resourceRevision:'web-1',roleId:'academic-assistant',active:true,ownerId:session.ownerId,assistantId:session.assistantId,modeId:'spindle_0_2',capabilities:[],online:true,cloudConsent:false,memoryGates:{transferConfirmed:false,authorizedPhone:false,configurationValidated:false,localMemoryInitialized:false}})},
  {deterministic:()=>({matched:null,score:0,reason:'unknown',reply:'No local information.',speech:[],actions:[]}),ports:{web,cloud:async()=>{cloudCalls++;throw Error('Cloud must not run');}},timeoutMs:30000});
const report={schemaVersion:1,scope:'Actual public provider requests and optional desktop local model; synthetic session/approval, not native or production authentication',at:new Date().toISOString(),cases:[],network,approvals};
try{
  for(const [name,text]of [['reference','search for photosynthesis'],['academic','find research papers on solar energy'],['numerical','search population of Berlin'],['comparison','compare sources on photosynthesis'],['current_academic','find latest research papers on solar energy'],['unsupported_current','current weather in Berlin']]){
    const begun=performance.now();const result=await core.run({requestId:crypto.randomUUID(),source:'text',task:'web',input:{text},allowCloud:true});
    report.cases.push({name,query:text,wallMs:Math.round(performance.now()-begun),status:result.status,code:result.code,web:result.web??null});console.log(name,result.status,result.code,result.web?.sources.length??0,'sources',Math.round(performance.now()-begun)+'ms');
  }
  report.localModelCalls=calls;report.localModelOutputs=localModelOutputs;report.cloudCalls=cloudCalls;
  report.passed=cloudCalls===0&&report.cases.length===6&&report.cases.some(c=>c.web?.generated)&&report.cases.at(-1)?.code==='AWI_PROVIDER_NOT_CONFIGURED';
  if(!report.passed){process.exitCode=1;report.failure='Integrated web acceptance conditions not met; inspect provider/model results.';}
  if(cloudCalls)throw Error('Unexpected cloud inference');
}finally{
  if(child){child.kill();await Promise.race([exited,new Promise(r=>setTimeout(r,3000))]);}
  await mkdir('docs/benchmarks',{recursive:true});await writeFile('docs/benchmarks/milestone-8-system-web.json',JSON.stringify(report,null,2)+'\n');
  if(log){await mkdir('.local/system-eval',{recursive:true});await writeFile('.local/awi-eval/local-model.log',log);}
}
