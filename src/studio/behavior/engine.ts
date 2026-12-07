import {AKE_ROLES} from '../ake/types.ts';
import {SPEECH_EXPRESSIONS,type VoiceProfile} from '../speech/types.ts';
import {resolveSpeechStyle,validVoiceProfile} from '../speech/validation.ts';
import {BEHAVIOR_EVENTS,PERSONALITY_DIMENSIONS,type Personality,type BehaviorSettings,type BehaviorAuthority,type BehaviorInput,type BehaviorDecision,type BehavioralState} from './types.ts';
import type {AdaptiveSnapshot} from '../adaptive/types.ts';
export const DEFAULT_PERSONALITY:Personality={warmth:.6,humor:.25,formality:.4,directness:.6,enthusiasm:.5,playfulness:.25,sarcasmTolerance:0,proactivity:.3};
export function personalityForPreset(preset:string):Personality{
  const p={...DEFAULT_PERSONALITY};
  if(preset==='calm'){p.enthusiasm=.25;p.humor=.1;}
  if(preset==='friendly'){p.warmth=.8;p.enthusiasm=.7;}
  if(preset==='professional'){p.formality=.9;p.directness=.8;p.humor=0;}
  if(preset==='playful'){p.playfulness=.7;p.humor=.6;}
  if(preset==='direct'){p.directness=1;p.humor=.1;}
  return p;
}
export const DEFAULT_BEHAVIOR:BehaviorSettings={enabled:true,cyclesEnabled:false,cycleShiftMinutes:0,banter:false,cycles:[
  {start:0,end:300,energy:.25,expression:'tired'},{start:300,end:480,energy:.45,expression:'calm'},
  {start:480,end:720,energy:.8,expression:'happy'},{start:720,end:1020,energy:.7,expression:'neutral'},
  {start:1020,end:1260,energy:.5,expression:'calm'},{start:1260,end:1440,energy:.3,expression:'calm'},
]};
const bounded=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1;
const base=():BehavioralState=>({energy:.5,patience:1,focus:.7,seriousness:.4,excitement:0,concern:0,surprise:0,confusion:0,engagement:.6});
export class BehaviorError extends Error{readonly code:string;constructor(code:string){super(code);this.code=code;}}
const fail=(code:string):never=>{throw new BehaviorError(code);};
export function validPersonality(v:unknown):v is Personality{return !!v&&typeof v==='object'&&Object.keys(v).sort().join()===Array.from(PERSONALITY_DIMENSIONS).sort().join()&&Object.values(v).every(bounded);}
export function validBehaviorSettings(s:BehaviorSettings){
  return !!s&&typeof s.enabled==='boolean'&&typeof s.cyclesEnabled==='boolean'&&typeof s.banter==='boolean'&&Number.isSafeInteger(s.cycleShiftMinutes)&&Math.abs(s.cycleShiftMinutes)<=720&&Array.isArray(s.cycles)&&s.cycles.length>=1&&s.cycles.length<=12
    &&s.cycles.every((c,i)=>Number.isSafeInteger(c.start)&&Number.isSafeInteger(c.end)&&c.start===(i?s.cycles[i-1].end:0)&&c.end>c.start&&c.end<=1440&&bounded(c.energy)&&SPEECH_EXPRESSIONS.includes(c.expression))&&s.cycles.at(-1)?.end===1440;
}
/** Purely stylistic state. No tools, network, scheduler, model or persistent store. */
export class AleXBehavioralEngine {
  private readonly personality:Personality;
  private settings:BehaviorSettings;
  private state=base();private namespace='';private last=0;
  private readonly authority:BehaviorAuthority;private readonly clock:()=>number;
  constructor(authority:BehaviorAuthority,personality:Personality=DEFAULT_PERSONALITY,settings:BehaviorSettings=DEFAULT_BEHAVIOR,clock:()=>number=Date.now){
    this.authority=authority;this.clock=clock;
    if(!validPersonality(personality)||!validBehaviorSettings(settings))fail('ABE_CONFIGURATION_INVALID');
    this.personality=structuredClone(personality);this.settings=structuredClone(settings);
  }
  personalitySnapshot(){return structuredClone(this.personality);}
  configure(settings:BehaviorSettings){if(!validBehaviorSettings(settings))fail('ABE_CONFIGURATION_INVALID');this.settings=structuredClone(settings);this.reset();}
  reset(){this.state=base();this.namespace='';this.last=0;}
  evaluate(input:BehaviorInput,adaptation?:AdaptiveSnapshot,profile?:VoiceProfile):BehaviorDecision{
    const s=structuredClone(this.authority.current()),now=this.clock(),w=input?.working;
    if(!s||![s.ownerId,s.assistantId,s.epoch].every(v=>typeof v==='string'&&v.length>0&&v.length<=128)||!AKE_ROLES.includes(s.roleId)||!['basic','spindle_0_2','spindle_0_3'].includes(s.modeId)||!Number.isSafeInteger(s.utcOffsetMinutes)||Math.abs(s.utcOffsetMinutes)>840||!Number.isSafeInteger(now)||now<0)fail('ABE_CONTEXT_INVALID');
    if(!input||!BEHAVIOR_EVENTS.includes(input.event)||typeof input.safety!=='boolean'||typeof input.acknowledged!=='boolean'||!w||w.schemaVersion!==1||w.temporary!==true||w.emotionalExperienceClaimed!==false||![w.repeatedRequests,w.interruptions].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=100)||![w.activeTasks,w.completedTasks].every(a=>Array.isArray(a)&&a.length<=16&&a.every(id=>typeof id==='string'&&/^[A-Za-z0-9_.:-]{1,128}$/.test(id))))fail('ABE_INPUT_INVALID');
    const key=JSON.stringify(s);if(key!==this.namespace||now<this.last||now-this.last>300000){this.state=base();this.namespace=key;}
    if(adaptation){const b=adaptation.binding;
      if(!b||b.ownerId!==s.ownerId||b.assistantId!==s.assistantId||b.epoch!==s.epoch||b.roleId!==s.roleId||b.modeId!==s.modeId||!Number.isSafeInteger(adaptation.expiresAt)||adaptation.expiresAt<=now||adaptation.expiresAt>now+60000||adaptation.schemaVersion!==1||adaptation.grantsPermissions!==false||!Array.isArray(adaptation.preferences)||adaptation.preferences.length>60||!adaptation.memoryStamp||this.authority.memoryStamp?.()!==adaptation.memoryStamp)fail('ABE_ADAPTATION_STALE_OR_FOREIGN');
    }
    const previous=this.state;this.last=now;
    const state=base(),p=structuredClone(this.personality),reasons:string[]=[],warnings:string[]=[];
    // Only closed confirmed AMI preferences affect style; no content is executed.
    let cycleShift=this.settings.cycleShiftMinutes;
    if(adaptation&&s.modeId!=='basic')for(const pref of adaptation.preferences){
      if(pref.topic==='communication.humor'&&pref.value==='off')p.humor=0;
      if(pref.topic==='communication.humor'&&pref.value==='gentle')p.humor=.4;
      if(pref.topic==='communication.sarcasm'&&pref.value==='off')p.sarcasmTolerance=0;
      if(pref.topic==='communication.sarcasm'&&pref.value==='mild')p.sarcasmTolerance=.4;
      if(pref.topic==='communication.formality'&&['formal','casual','balanced'].includes(pref.value))p.formality=pref.value==='formal'?1:pref.value==='casual'?0:.5;
      if(pref.topic==='role.communication'&&pref.value==='concise')p.directness=1;
      if(pref.topic==='routine.time_preference')cycleShift+=pref.value==='early'?-120:pref.value==='late'?120:0;
    }
    let expression:BehaviorDecision['expression']='neutral',tone:BehaviorDecision['tone']=p.formality>.75?'formal':p.directness>.8?'concise':p.warmth>.5?'friendly':'neutral';
    if(this.settings.enabled){
      if(this.settings.cyclesEnabled){
        const minute=((Math.floor(now/60000)+s.utcOffsetMinutes-cycleShift)%1440+1440)%1440;
        const cycle=this.settings.cycles.find(c=>minute>=c.start&&minute<c.end)!;state.energy=cycle.energy;expression=cycle.expression;reasons.push('optional_simulated_cycle');
      }
      if(['academic-assistant','business-assistant'].includes(s.roleId)){state.focus=.85;reasons.push('role_focus');}
      if(s.roleId==='body-coach'){state.engagement=.8;if(tone==='friendly')tone='supportive';reasons.push('role_support');}
      if(s.roleId==='daily-life-assistant'){state.focus=.8;reasons.push('role_practical');}
      switch(input.event){
        case 'greeting':expression='happy';reasons.push('greeting');break;
        case 'success':if(input.acknowledged){expression='happy';state.excitement=.3;reasons.push('acknowledged_success');}break;
        case 'failure':case 'recognition_failure':expression='concerned';tone='supportive';state.concern=.4;reasons.push('failure_no_owner_blame');break;
        case 'correction':expression='serious';state.focus=.9;reasons.push('correction_not_impatience');break;
        case 'interruption':expression='calm';state.patience=1;reasons.push('yield_turn');break;
        case 'hurry':tone='concise';state.focus=.9;reasons.push(w.activeTasks.length?'real_task_active':'no_active_task');break;
        case 'unusual':expression='surprised';state.surprise=.3;reasons.push('unusual_not_judgment');break;
        case 'long_conversation':expression='calm';state.engagement=.7;reasons.push('offer_concise_recap');break;
        case 'context_change':reasons.push('context_reset');break;
        case 'repeat':if(input.acknowledged&&w.repeatedRequests>=3&&this.settings.banter&&p.humor>.3&&p.sarcasmTolerance>.3){expression='playful';reasons.push('owner_enabled_gentle_banter');}else reasons.push('repeat_without_blame');break;
      }
    }else{expression='neutral';tone='neutral';reasons.push('simulated_behavior_disabled');}
    // Bounded per-turn transition; critical override is deliberately immediate.
    for(const k of Object.keys(state) as (keyof BehavioralState)[])state[k]=Math.max(0,Math.min(1,previous[k]+Math.max(-.25,Math.min(.25,state[k]-previous[k]))));
    if(input.event==='context_change'){Object.assign(state,base());expression='neutral';}
    if(input.safety){expression='serious';tone='urgent';Object.assign(state,{focus:1,seriousness:1,patience:1,concern:.5,excitement:0});reasons.push('immediate_safety_override');}
    if(!this.settings.enabled&&!input.safety)Object.assign(state,base());
    this.state=structuredClone(state);
    const emotional=this.settings.enabled&&!input.safety;
    let speech:BehaviorDecision['speech']={expression,intensity:expression==='neutral'?0:input.safety?.7:.35,rate:input.safety?1:emotional&&state.energy<.4?.95:1,pitch:null,energy:null,pauseMs:input.safety?0:emotional&&state.energy<.4?150:0,nonverbal:null,futureCue:null};
    if(profile){if(!validVoiceProfile(profile))fail('ABE_VOICE_INVALID');speech.rate=Math.max(profile.controls.rate[0],Math.min(profile.controls.rate[1],speech.rate));const resolved=resolveSpeechStyle(profile,speech);speech=resolved.style;warnings.push(...resolved.warnings);}
    else warnings.push('Expression is metadata; no voice engine capability has been validated.');
    if(input.vocalization!==undefined){
      if(!['laughter','sigh','yawn'].includes(input.vocalization))fail('ABE_VOCALIZATION_INVALID');
      if(emotional&&profile?.controls.nonverbals.includes(input.vocalization))speech.nonverbal=input.vocalization;
      else warnings.push('Nonverbal request unavailable or disabled; no substitute vocalization used.');
    }
    const visual:BehaviorDecision['visual']=this.settings.enabled||input.safety?{schemaVersion:1,target:'future_mve',rendered:false,facial:expression,gaze:input.safety?'attentive':'neutral',head:'still',posture:input.safety?'attentive':'neutral',gesture:input.event==='greeting'?'greeting':input.event==='success'&&input.acknowledged?'acknowledgement':'none',intensity:input.safety?.7:.35,timing:{anchor:'speech_start',offsetMs:0,maximumMs:1500},nonverbal:speech.nonverbal,map:{schemaVersion:1,category:'still'},fbr:{schemaVersion:1,category:expression},authorizesActuation:false}:null;
    return {schemaVersion:1,simulated:true,emotionalExperienceClaimed:false,grantsPermissions:false,state,expression,tone,reasons,speech,visual,warnings,ongoingTaskAcknowledgementAllowed:w.activeTasks.length>0&&input.event==='hurry',continuationTaskIds:s.modeId==='basic'?[]:w.activeTasks.slice(0,4)};
  }
}
