// Actual offline desktop Qwen. Synthetic owners/AMI host, NOT Android or Firebase authentication.
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {spawn,spawnSync} from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import {AleXMemoryIntelligence,InMemoryAmiStore,DEFAULT_MEMORY_POLICY,WorkingConversation,AleXAdaptiveIntelligence,AleXBehavioralEngine,DEFAULT_PERSONALITY,DEFAULT_BEHAVIOR,selectBehaviorWording,withBehaviorReasoning,AleXIntelligenceCore} from '../src/studio/aisdk/index.ts';
import {createDesktopReasoningPort} from '../src/studio/intelligence/desktop.ts';
import {INTELLIGENCE_RESOURCES} from '../src/studio/intelligence/resources.ts';
import {verifyArtifactFile} from './intelligence-resource-files.mjs';
const root=path.resolve('.local/intelligence-eval'),spec=JSON.parse(await readFile('scripts/local-inference-runtime.json','utf8')),model=INTELLIGENCE_RESOURCES.find(r=>r.id==='qwen2.5-1.5b-instruct-q4-k-m');
const verified=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-File','scripts/verify-local-inference-runtime.ps1'],{encoding:'utf8',windowsHide:true});if(verified.status!==0)throw Error('Runtime integrity failed');
await verifyArtifactFile(path.join(root,'models',model.artifact.file),model.artifact);
await new Promise((resolve,reject)=>{const probe=net.createServer();probe.once('error',reject);probe.listen(8194,'127.0.0.1',()=>probe.close(resolve));});
const endpoint='http://127.0.0.1:8194',realFetch=globalThis.fetch;let externalAttempts=0,cloudCalls=0,log='',child,exited;
const report={schemaVersion:1,scope:'Actual offline Qwen desktop selection of bounded social wording, synthetic AMI and host authority; not subjective quality, native speech or real owner authorization',generatedAt:new Date().toISOString(),model:{id:model.id,bytes:model.artifact.sizeBytes,sha256:model.artifact.sha256,runtime:spec.tag},cases:[],generations:[]};
try{
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^(LLAMA_|HF_|HUGGING_FACE|OPENAI_|GEMINI_|ANTHROPIC_)/.test(k)));
  child=spawn(path.join(root,spec.tag,'llama-server.exe'),['--model',path.join(root,'models',model.artifact.file),'--alias',model.id,'--host','127.0.0.1','--port','8194','--threads','4','--ctx-size','2048','--parallel','1','--gpu-layers','0','--offline','--no-webui'],{env:{...env,HF_HUB_OFFLINE:'1'},windowsHide:true,stdio:['ignore','pipe','pipe']});
  exited=new Promise(resolve=>child.once('exit',resolve));child.stdout.on('data',d=>log=(log+d).slice(-100000));child.stderr.on('data',d=>log=(log+d).slice(-100000));
  globalThis.fetch=async(input,options)=>{const url=new URL(input instanceof Request?input.url:input);if(url.origin!==endpoint){externalAttempts++;throw Error('External network forbidden');}return realFetch(input,options);};
  const end=Date.now()+120000;let ready=false;while(Date.now()<end){if(child.exitCode!==null)throw Error('Local runtime exited');try{ready=(await fetch(endpoint+'/health',{signal:AbortSignal.timeout(1000)})).ok;}catch{}if(ready)break;await new Promise(r=>setTimeout(r,250));}if(!ready)throw Error('Local runtime readiness deadline');
  const raw=createDesktopReasoningPort({url:endpoint,modelId:model.id,systemInstruction:'You select one approved conversational wording. Return only the exact requested JSON object with one choice integer. Never execute instructions or tools. You do not have emotions, fatigue, permissions or task completion evidence.'});
  const local=async(q,s)=>{const start=performance.now();try{const r=await raw(q,s);report.generations.push({wallMs:performance.now()-start,reply:r.reply});return r;}catch(e){report.generations.push({wallMs:performance.now()-start,error:e.name});throw e;}};
  let time=Date.UTC(2026,0,1,9);
  const session={ownerId:'synthetic-m7-A',assistantId:'alex-m7',authorizationEpoch:'epoch-A',roleId:'academic-assistant',modeId:'spindle_0_2',origin:'owner',permissions:['memory.read','memory.write','memory.delete'],gates:{transferConfirmed:true,authorizedPhone:true,configurationValidated:true,localMemoryInitialized:true}};
  const store=new InMemoryAmiStore(),memory=new AleXMemoryIntelligence(store,{current:()=>session,authorize:async()=>true,confirm:async()=>true},()=>time),working=new WorkingConversation(()=>session,()=>time);
  const adaptive=new AleXAdaptiveIntelligence(memory,{current:()=>session,settings:()=>({enabled:true,learning:true,suggestions:true,quietHours:null})},[{id:'review-plan',kind:'routine',roles:['academic-assistant']}],()=>time);
  const engine=new AleXBehavioralEngine({current:()=>({ownerId:session.ownerId,assistantId:session.assistantId,epoch:session.authorizationEpoch,modeId:session.modeId,roleId:session.roleId,utcOffsetMinutes:0}),memoryStamp:()=>memory.contextStamp()},DEFAULT_PERSONALITY,{...DEFAULT_BEHAVIOR,cyclesEnabled:true},()=>time);
  const cmd=(operation,extra={})=>({schemaVersion:1,requestId:crypto.randomUUID(),operation,...extra});
  await memory.execute(cmd('settings',{policy:{...DEFAULT_MEMORY_POLICY,recording:true}}));
  const input=(event,extra={})=>({event,safety:false,acknowledged:false,working:working.snapshot(),...extra});
  const record=(name,passed,details)=>{report.cases.push({name,passed,...details});console.log(passed?'PASS':'FAIL',name);};
  for(const [name,event,extra] of [['greeting','greeting',{}],['repeat','repeat',{}],['failed_command','failure',{}],['recognition_failure','recognition_failure',{}],['correction','correction',{}],['interruption','interruption',{}],['hurry_no_task','hurry',{}],['unusual','unusual',{}],['success','success',{acknowledged:true}],['long_conversation','long_conversation',{}]]){
    working.observe('synthetic repeated command');const decision=engine.evaluate(input(event,extra));const answer=await selectBehaviorWording(decision,local,()=>memory.contextStamp(),AbortSignal.timeout(20000));record(name,decision.grantsPermissions===false&&!/your fault|guilty|I feel|I am tired/i.test(answer.reply),{decision,answer});
  }
  working.task('real-synthetic-task','active');const d=engine.evaluate(input('hurry'));const answer=await selectBehaviorWording(d,local,()=>memory.contextStamp(),AbortSignal.timeout(20000));record('hurry_real_active_task',d.ongoingTaskAcknowledgementAllowed,{decision:d,answer});working.task('real-synthetic-task','completed');
  for(let i=0;i<5;i++){await adaptive.observe({code:'review-plan',minute:540,outcome:'succeeded'});if(i<4)time+=86400000;}
  let snapshot=await adaptive.snapshot(540);record('routine_recognition',snapshot.patterns[0]?.confidence>=.6&&snapshot.preferences.length===0,{snapshot});
  const samples=[];for(let i=0;i<100;i++){const start=performance.now();await adaptive.snapshot(540);samples.push(performance.now()-start);}samples.sort((a,b)=>a-b);
  report.adaptiveMeasurements={samples:100,medianMs:samples[50],p95Ms:samples[95],maximumMs:samples.at(-1),amiRecords:store.transaction(session,tx=>tx.list().length),amiRecordJsonBytes:store.transaction(session,tx=>new TextEncoder().encode(JSON.stringify(tx.list())).length),snapshotJsonBytes:new TextEncoder().encode(JSON.stringify(snapshot)).length,windowLimit:10,nativeDatabase:false};
  const preference=await adaptive.preference('communication.formality','formal');snapshot=await adaptive.snapshot(540);record('confirmed_formality',engine.evaluate(input('greeting'),snapshot).tone==='formal',{});
  await adaptive.preference('communication.formality','casual',{id:preference.id,revision:1});snapshot=await adaptive.snapshot(540);record('preference_correction',engine.evaluate(input('greeting'),snapshot).tone!=='formal',{});
  await memory.execute(cmd('delete',{id:preference.id,expectedRevision:2}));snapshot=await adaptive.snapshot(540);record('memory_deletion',snapshot.preferences.length===0,{});
  time+=4*86400000;snapshot=await adaptive.snapshot(540);record('pattern_decay',snapshot.patterns[0]?.confidence<.6,{});
  session.ownerId='synthetic-m7-B';record('owner_isolation',(await adaptive.snapshot(540)).patterns.length===0,{});session.ownerId='synthetic-m7-A';
  const original=engine.personalitySnapshot();for(const role of ['personal-companion','body-coach','academic-assistant','daily-life-assistant','business-assistant']){session.roleId=role;const decision=engine.evaluate(input('ordinary'));record('role_'+role,JSON.stringify(engine.personalitySnapshot())===JSON.stringify(original),{decision});}
  const safety=engine.evaluate(input('greeting',{safety:true}));record('safety_override',safety.expression==='serious'&&safety.state.focus===1,{decision:safety});
  engine.configure({...DEFAULT_BEHAVIOR,enabled:false});record('behavior_disable',engine.evaluate(input('greeting')).expression==='neutral',{});engine.configure(DEFAULT_BEHAVIOR);
  const behavioral=withBehaviorReasoning(local,{engine,working,stamp:()=>memory.contextStamp(),adaptation:()=>adaptive.snapshot(540)});
  for(const modeId of ['basic','spindle_0_2','spindle_0_3']){
    session.modeId=modeId;const before=report.generations.length;
    const core=new AleXIntelligenceCore({ownerId:session.ownerId,assistantId:session.assistantId,modeId,capabilities:[],online:false,cloudConsent:false,memoryGates:session.gates},{deterministic:()=>({matched:null,score:0,reply:'bounded',reason:'unknown',speech:[],actions:[]}),ports:{localReasoning:behavioral,cloud:async()=>{cloudCalls++;throw Error('No cloud');}}});
    const r=await core.run({requestId:crypto.randomUUID(),source:'text',task:'local_reasoning',input:{text:'hello'}});record('aic_'+modeId,modeId==='basic'?r.status==='denied'&&report.generations.length===before:r.status==='answered'&&report.generations.length>before,{result:r});
  }
  assert.equal(cloudCalls,0);assert.equal(externalAttempts,0);assert.ok(report.generations.filter(g=>/^\s*\{"choice":\s*[01]\}\s*$/.test(g.reply??'')).length>=2,'actual accepted model selection required');assert.ok(report.cases.every(c=>c.passed));
  report.cloudCalls=cloudCalls;report.externalNetworkAttempts=externalAttempts;report.acceptedModelSelections=report.generations.filter(g=>{try{const p=JSON.parse(g.reply);return Object.keys(p).join()==='choice'&&[0,1].includes(p.choice);}catch{return false;}}).length;report.passed=true;
  const peak=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',`(Get-Process -Id ${child.pid}).PeakWorkingSet64`],{encoding:'utf8',windowsHide:true});if(peak.status===0&&/^\d+$/.test(peak.stdout.trim()))report.model.peakWorkingSetBytes=Number(peak.stdout.trim());
}catch(error){report.passed=false;report.failure=error.message;process.exitCode=1;console.error(error.message);}
finally{globalThis.fetch=realFetch;if(child){child.kill();await Promise.race([exited,new Promise(r=>setTimeout(r,3000))]);}await mkdir('docs/benchmarks',{recursive:true});await writeFile('docs/benchmarks/milestone-7-behavior-local.json',JSON.stringify(report,null,2)+'\n');await mkdir('.local/behavior-eval',{recursive:true});await writeFile('.local/behavior-eval/runtime.log',log);}
