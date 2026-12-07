import type {KnowledgeManifest,KnowledgeRecord} from './types.ts';
import {AKE_VERSION} from './types.ts';
import {compareVersion,validManifest,readRecords,sha256,fail} from './validation.ts';
export interface InstalledKnowledge {manifest:KnowledgeManifest;records:KnowledgeRecord[];bytes:Uint8Array}
/** App-private reference lifecycle; no disk paths, archives, network or owner-memory namespace. */
export class KnowledgeResources{
  private readonly catalog:Map<string,KnowledgeManifest>;private installed=new Map<string,InstalledKnowledge>();private generation=0;private highWater=0;private busy=false;
  private readonly capacity:number;
  constructor(catalog:readonly KnowledgeManifest[],capacityBytes=2097152){
    if(!Number.isSafeInteger(capacityBytes)||capacityBytes<1||capacityBytes>16777216)fail('AKE_STORAGE_LIMIT');this.capacity=capacityBytes;
    this.catalog=new Map();for(const m of structuredClone(catalog)){if(!validManifest(m)||this.catalog.has(m.id+'@'+m.version))fail('AKE_INVALID_CATALOG');this.catalog.set(m.id+'@'+m.version,m);}
  }
  revision(){return this.generation;}
  usedBytes(){return [...this.installed.values()].reduce((s,p)=>s+p.manifest.sizeBytes,0);}
  snapshot(){return structuredClone([...this.installed.values()].map(({manifest,records})=>({manifest,records})));}
  now(clock:number){if(!Number.isSafeInteger(clock)||clock<0)fail('AKE_CLOCK_INVALID');this.highWater=Math.max(this.highWater,clock);return this.highWater;}
  async install(id:string,version:string,stream:AsyncIterable<Uint8Array>,options:{approved:boolean;signal?:AbortSignal;beforeCommit?:()=>Promise<void>}):Promise<{reused:boolean;bytes:number;stagingBytes:number}>{
    if(options.approved!==true)fail('AKE_INSTALL_NOT_APPROVED');if(this.busy)fail('AKE_RESOURCE_BUSY');this.busy=true;
    const signal=AbortSignal.any([options.signal??new AbortController().signal,AbortSignal.timeout(10000)]);
    try{
      signal.throwIfAborted();const m=this.catalog.get(id+'@'+version);if(!m)return fail('AKE_NOT_IN_TRUSTED_CATALOG');
      if(compareVersion(m.minimumRuntime,AKE_VERSION)>0)fail('AKE_RUNTIME_INCOMPATIBLE');const current=this.installed.get(id);
      if(current?.manifest.version===version)return {reused:true,bytes:m.sizeBytes,stagingBytes:0};
      if(current&&compareVersion(version,current.manifest.version)<0)fail('AKE_DOWNGRADE_DENIED');
      if([...this.installed.values()].some(p=>p.manifest.id!==id&&p.manifest.dependencies.some(d=>d.id===id&&d.version!==version)))fail('AKE_DEPENDENCY_IN_USE');
      if(!current&&this.installed.size>=16)fail('AKE_PACK_LIMIT');
      for(const d of m.dependencies)if(this.installed.get(d.id)?.manifest.version!==d.version)fail('AKE_DEPENDENCY_MISSING');
      // Old pack + incoming bytes + index reserve coexist until atomic activation.
      const stagingBytes=m.sizeBytes*3;
      if(this.usedBytes()+stagingBytes>this.capacity)fail('AKE_INSUFFICIENT_STORAGE');
      const bytes=new Uint8Array(m.sizeBytes);let offset=0,chunks=0;const iterator=stream[Symbol.asyncIterator]();
      const wait=async<T>(p:Promise<T>):Promise<T>=>{let abort=()=>{};try{return await Promise.race([p,new Promise<T>((_,reject)=>{abort=()=>reject(signal.reason);signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();})]);}finally{signal.removeEventListener('abort',abort);}};
      try{for(;;){const part=await wait(iterator.next());signal.throwIfAborted();if(part.done)break;if(++chunks>4096)fail('AKE_CHUNK_LIMIT');if(!(part.value instanceof Uint8Array)||!part.value.byteLength||offset+part.value.byteLength>bytes.length)fail('AKE_SIZE_MISMATCH');bytes.set(part.value,offset);offset+=part.value.byteLength;}}
      finally{if(offset!==bytes.length||signal.aborted){void Promise.resolve(iterator.return?.()).catch(()=>{});}}
      if(offset!==m.sizeBytes)fail('AKE_SIZE_MISMATCH');if(await sha256(bytes)!==m.sha256)fail('AKE_INTEGRITY_FAILED');
      const records=readRecords(bytes,m);for(const other of this.installed.values())if(other.manifest.id!==id&&other.records.some(r=>records.some(x=>x.id===r.id)))fail('AKE_DUPLICATE_RECORD_ID');
      signal.throwIfAborted();
      await wait(options.beforeCommit?.()??Promise.resolve());signal.throwIfAborted();
      this.installed.set(id,{manifest:structuredClone(m),records,bytes});this.generation++;return {reused:false,bytes:bytes.length,stagingBytes};
    }finally{this.busy=false;}
  }
  remove(id:string){if(this.busy)fail('AKE_RESOURCE_BUSY');if([...this.installed.values()].some(p=>p.manifest.dependencies.some(d=>d.id===id)))fail('AKE_DEPENDENCY_IN_USE');if(this.installed.delete(id))this.generation++;}
}
export async function* knowledgeBytes(bytes:Uint8Array){yield bytes;}
