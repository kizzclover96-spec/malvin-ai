import type {KnowledgePort,LogicPort} from '../aic/types.ts';
import type {AleXKnowledgeEngine} from './engine.ts';
import {currentKnowledgeQuery,personalKnowledgeQuery,emptyKnowledge} from './engine.ts';
import {AleXLogicEngine} from '../ale/engine.ts';
export function createAkePort(engine:AleXKnowledgeEngine):KnowledgePort{
  const port:KnowledgePort=async(q,s)=>{if(q.source==='external'){const knowledge=emptyKnowledge('denied','AKE_UNTRUSTED_ORIGIN',0);return {reply:knowledge.reply,confidence:0,knowledge};}const knowledge=await engine.search(q.text,s);return {reply:knowledge.reply,confidence:knowledge.status==='answered'?.9:0,knowledge};};
  port.matchesIntent=q=>!personalKnowledgeQuery(q.text)&&(currentKnowledgeQuery(q.text)||/^(?:what (?:is|are)|define|definition of|meaning of|explain|lookup|look up|how to)\b/i.test(q.text.trim()));
  port.isTimeSensitive=currentKnowledgeQuery;port.noRetainedResults=true;return port;
}
export function parseLogicText(text:string):unknown|null{
  const t=text.trim().replace(/^what is\s+/i,'');let m:RegExpMatchArray|null;
  if((m=t.match(/^(?:(?:calculate|compute)\s+)?([\d\s.+*/^()-]+)[?]?$/i)))return {schemaVersion:1,operation:'expression',expression:m[1]};
  if((m=t.match(/^(-?\d+(?:\.\d+)?)\s*%\s+of\s+(-?\d+(?:\.\d+)?)[?]?$/i)))return {schemaVersion:1,operation:'percentage',percent:Number(m[1]),value:Number(m[2])};
  if((m=t.match(/^convert\s+(-?\d+(?:\.\d+)?)\s+([a-zA-Z]+)\s+to\s+([a-zA-Z]+)[?]?$/i)))return {schemaVersion:1,operation:'convert',value:Number(m[1]),from:m[2],to:m[3]};
  if((m=t.match(/^(mean|median|statistics)\s+(?:of\s+)?([\d,\s.+-]+)$/i)))return {schemaVersion:1,operation:'statistics',values:m[2].split(',').map(x=>Number(x.trim())),sample:false};
  if((m=t.match(/^solve\s+(-?\d+(?:\.\d+)?)\s*\*?\s*x\s*([+-])\s*(\d+(?:\.\d+)?)\s*=\s*(-?\d+(?:\.\d+)?)[?]?$/i)))return {schemaVersion:1,operation:'linear',a:Number(m[1]),b:Number(m[3])*(m[2]==='-'?-1:1),c:Number(m[4])};
  if((m=t.match(/^days between (\d{4}-\d{2}-\d{2}) and (\d{4}-\d{2}-\d{2})[?]?$/i)))return {schemaVersion:1,operation:'date_difference',from:m[1],to:m[2]};
  return null;
}
/** Pure computation port: no tools, sensors, networking, private memory or persistent state. */
export function createAlePort(engine=new AleXLogicEngine()):LogicPort{
  const port:LogicPort=async(q,s)=>{s.throwIfAborted();if(q.source==='external')return {reply:'Untrusted calculation request denied.',confidence:0};const command=q.logic??parseLogicText(q.text);if(!command)return null;const logic=engine.execute(command);return {reply:logic.reply,confidence:logic.status==='answered'?1:0,logic};};
  port.matchesIntent=q=>parseLogicText(q.text)!==null||/^(calculate|compute|convert|statistics|mean|median|solve|days between)\b/i.test(q.text);return port;
}
