/** Universal resource planning, not another AIM or a downloader. Trusted catalog is host-owned. */
export interface RuntimeResource {
  id:string;version:string;kind:'alr'|'knowledge'|'stt'|'tts'|'voice'|'recording'|'role';
  bytes:number;sha256:string;minimumAdapter:string;license:string;redistributionApproved:boolean;
  dependencies:{id:string;version:string}[];
}
export interface InstalledResource {id:string;version:string;bytes:number;sha256:string;verified:boolean;inUse:boolean}
const semver=(v:string)=>/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(v);
const compare=(a:string,b:string)=>{const x=a.split('.').map(Number),y=b.split('.').map(Number);for(let i=0;i<3;i++)if(x[i]!==y[i])return x[i]-y[i];return 0;};
const id=(s:string)=>typeof s==='string'&&/^[a-z][a-z0-9._-]{1,95}$/.test(s);
export function planResourceInstall(catalog:readonly RuntimeResource[],inventory:readonly InstalledResource[],request:{id:string;version:string;adapterVersion:string;availableBytes:number;workingReserveBytes:number;consent:boolean;evaluationOnly:boolean}){
  if(catalog.length>256||inventory.length>256||!semver(request.adapterVersion)||!Number.isSafeInteger(request.availableBytes)||request.availableBytes<0||!Number.isSafeInteger(request.workingReserveBytes)||request.workingReserveBytes<0||typeof request.consent!=='boolean'||typeof request.evaluationOnly!=='boolean')throw Error('RESOURCE_PLAN_INVALID');
  const keys=new Set<string>();for(const r of catalog){const key=r.id+'@'+r.version;if(!id(r.id)||!semver(r.version)||keys.has(key)||!['alr','knowledge','stt','tts','voice','recording','role'].includes(r.kind)||!Number.isSafeInteger(r.bytes)||r.bytes<1||r.bytes>8*1024**3||!/^[a-f0-9]{64}$/.test(r.sha256)||!semver(r.minimumAdapter)||typeof r.license!=='string'||!r.license||typeof r.redistributionApproved!=='boolean'||!Array.isArray(r.dependencies)||r.dependencies.length>16||r.dependencies.some(d=>!id(d.id)||!semver(d.version)))throw Error('RESOURCE_CATALOG_INVALID');keys.add(key);}
  const installed=new Map<string,InstalledResource>();for(const r of inventory){if(!id(r.id)||!semver(r.version)||installed.has(r.id)||!Number.isSafeInteger(r.bytes)||r.bytes<1||!/^[a-f0-9]{64}$/.test(r.sha256)||typeof r.verified!=='boolean'||typeof r.inUse!=='boolean')throw Error('RESOURCE_INVENTORY_INVALID');installed.set(r.id,r);}
  const r=catalog.find(r=>r.id===request.id&&r.version===request.version);if(!r)throw Error('RESOURCE_NOT_IN_CATALOG');
  if(!request.consent)throw Error('RESOURCE_CONSENT_REQUIRED');if(!r.redistributionApproved&&!request.evaluationOnly)throw Error('RESOURCE_DISTRIBUTION_NOT_APPROVED');
  if(compare(request.adapterVersion,r.minimumAdapter)<0)throw Error('RESOURCE_ADAPTER_INCOMPATIBLE');
  for(const d of r.dependencies){const p=installed.get(d.id),definition=catalog.find(c=>c.id===d.id&&c.version===d.version);if(!p||!definition||!p.verified||p.version!==d.version||definition.sha256!==p.sha256||definition.bytes!==p.bytes||compare(request.adapterVersion,definition.minimumAdapter)<0||!definition.redistributionApproved&&!request.evaluationOnly)throw Error('RESOURCE_DEPENDENCY_UNAVAILABLE');}
  const prior=installed.get(r.id);if(prior&&compare(r.version,prior.version)<0)throw Error('RESOURCE_DOWNGRADE_DENIED');
  if(prior?.version===r.version&&(prior.sha256!==r.sha256||prior.bytes!==r.bytes))throw Error('RESOURCE_IDENTITY_CONFLICT');
  const reused=prior?.verified===true&&prior.version===r.version;
  if(prior?.inUse&&!reused)throw Error('RESOURCE_IN_USE');
  const downloadBytes=reused?0:r.bytes,requiredFreeBytes=downloadBytes+request.workingReserveBytes;
  if(requiredFreeBytes>request.availableBytes)throw Error('RESOURCE_INSUFFICIENT_STORAGE');
  return {schemaVersion:1 as const,id:r.id,version:r.version,downloadBytes,requiredFreeBytes,reused,sha256:r.sha256,
    resumeBinding:[r.id,r.version,r.bytes,r.sha256].join(':'),atomicActivationRequired:true as const,personalizedPackage:false as const};
}
