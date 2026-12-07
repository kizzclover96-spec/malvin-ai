import type {WebCache,WebSession,WebResult} from './types.ts';
/** Owner-scoped, bounded public-result cache. No private memory/history or browser persistence. */
export class InMemoryWebCache implements WebCache{
  private readonly entries=new Map<string,{result:WebResult;savedAt:number}>();
  private key(scope:Pick<WebSession,'ownerId'|'assistantId'>,key:string){return JSON.stringify([scope.ownerId,scope.assistantId,key]);}
  get(scope:Pick<WebSession,'ownerId'|'assistantId'>,key:string){const entry=this.entries.get(this.key(scope,key));return entry?structuredClone(entry):undefined;}
  put(scope:Pick<WebSession,'ownerId'|'assistantId'>,key:string,result:WebResult,savedAt:number){
    const id=this.key(scope,key);const value={result:structuredClone(result),savedAt};if(new TextEncoder().encode(JSON.stringify(value)).length>65536)return;
    this.entries.delete(id);this.entries.set(id,value);
    while(this.entries.size>32||new TextEncoder().encode(JSON.stringify([...this.entries])).length>524288)this.entries.delete(this.entries.keys().next().value!);
  }
}
