import type {AleXIntelligenceCore} from '../aic/core.ts';
import type {EngineInput} from '../engine.ts';
/** Trusted host supplies current actual device readings; transcript never chooses task/tools. */
export function createSpeechDispatcher(core:Pick<AleXIntelligenceCore,'run'>,input:()=>Omit<EngineInput,'text'>,allowCloud=false){
  return (text:string,id:string,signal:AbortSignal)=>core.run({requestId:'speech.'+id,source:'voice',task:'utterance',input:{...input(),text:normalizeSpeechCalculation(text)},allowCloud},signal);
}
/** Narrow English math normalization only; never rewrite names, owner facts or device destinations. */
export function normalizeSpeechCalculation(text:string):string{
  const words=['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve','thirteen','fourteen','fifteen','sixteen','seventeen','eighteen','nineteen','twenty'];
  const number='(?:'+words.join('|')+'|\\d{1,6})',m=text.trim().toLowerCase().match(new RegExp('^(calculate|compute) ('+number+') (plus|minus|times|divided by) ('+number+')[?.!]?$'));
  if(!m)return text;const n=(s:string)=>/^\d+$/.test(s)?Number(s):words.indexOf(s),operator:Record<string,string>={plus:'+',minus:'-',times:'*','divided by':'/'};return `${m[1]} ${n(m[2])}${operator[m[3]]}${n(m[4])}`;
}
export function recognizeBoundedCommand(text:string,library:readonly {id:string;phrases:readonly string[]}[]):{id:string;text:string}|null{
  if(typeof text!=='string'||text.length>500||library.length>64)return null;const normalized=(t:string)=>t.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu,' ').replace(/\s+/g,' ').trim();
  const query=normalized(text),matches=library.filter(c=>c.phrases.length<=16&&c.phrases.some(p=>normalized(p)===query));return query&&matches.length===1?{id:matches[0].id,text:matches[0].phrases[0]}:null;
}
