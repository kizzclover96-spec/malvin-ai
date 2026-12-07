import {BUNDLED_KNOWLEDGE_CATALOG,BUNDLED_KNOWLEDGE_BODIES} from './bundled.ts';
import {KnowledgeResources,knowledgeBytes} from './store.ts';
import {AleXKnowledgeEngine} from './engine.ts';
import {createAkePort} from './aic.ts';
import type {KnowledgeAuthority} from './types.ts';
const resources=new KnowledgeResources(BUNDLED_KNOWLEDGE_CATALOG);
let ready:Promise<void>|undefined;
function initialize(){return ready??=(async()=>{for(const m of BUNDLED_KNOWLEDGE_CATALOG)await resources.install(m.id,m.version,knowledgeBytes(new TextEncoder().encode(BUNDLED_KNOWLEDGE_BODIES[m.id])),{approved:true});})().catch(error=>{ready=undefined;throw error;});}
/** Small first-party seed preview only; native host manages independently installed resources. */
export function studioKnowledgePort(authority:KnowledgeAuthority){
  const engine=new AleXKnowledgeEngine(resources,authority),port=createAkePort(engine);
  return Object.assign(async(...args:Parameters<typeof port>)=>{await initialize();return port(...args);},{matchesIntent:port.matchesIntent,isTimeSensitive:port.isTimeSensitive,noRetainedResults:true});
}
