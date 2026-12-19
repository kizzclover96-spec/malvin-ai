export const HARDWARE_IDS=['max30102','mpu6050','ld2410c','inmp441','max98357a','ws2812b','haptics','ir_tx','ir_rx','battery'] as const;
export type HardwareId=typeof HARDWARE_IDS[number];
export type HardwareState='unsupported'|'initializing'|'unconfirmed'|'ready'|'unavailable'|'stale'|'error';
export const VERIFIED_GPIO={max30102:[8,9,41],mpu6050:[1,2,42],ld2410c:[17,18,21],inmp441:[4,5,6],max98357a:[15,16,7],ws2812b:[12],haptics:[13,14,38,39],ir_tx:[11],ir_rx:[10],battery:[]} as const;
export interface HardwareComponent {id:HardwareId;state:HardwareState;initialized:boolean;sampleAgeMs:number|null;readings:Record<string,number|boolean|null>;code:string}
export interface HardwareSnapshot {version:1;sequence:number;uptimeMs:number;components:HardwareComponent[];physicalValidation:false}
const object=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const fields:Record<HardwareId,Record<string,[number,number]|'boolean'>>={max30102:{bpm:[30,220],skinTouch:'boolean'},mpu6050:{gravityX:[-2,2],gravityY:[-2,2],gravityZ:[-2,2],tiltDegrees:[0,180]},ld2410c:{presence:'boolean',distanceCm:[0,900],rawState:[0,3]},inmp441:{},max98357a:{},ws2812b:{},haptics:{},ir_tx:{},ir_rx:{},battery:{}};
export function hardwareSnapshot(value:unknown):HardwareSnapshot{
 if(!object(value)||value.version!==1||!Number.isSafeInteger(value.sequence)||Number(value.sequence)<0||Number(value.sequence)>0xffffffff||!Number.isSafeInteger(value.uptimeMs)||Number(value.uptimeMs)<0||Number(value.uptimeMs)>0xffffffff||value.physicalValidation!==false||!Array.isArray(value.components)||value.components.length!==10)throw Error('HARDWARE_SNAPSHOT_INVALID');
 const seen=new Set<string>(),components:HardwareComponent[]=[];
 for(const x of value.components){if(!object(x)||!HARDWARE_IDS.some(id=>id===x.id)||seen.has(String(x.id))||!['unsupported','initializing','unconfirmed','ready','unavailable','stale','error'].includes(String(x.state))||typeof x.initialized!=='boolean'||x.sampleAgeMs!==null&&(!Number.isSafeInteger(x.sampleAgeMs)||Number(x.sampleAgeMs)<0||Number(x.sampleAgeMs)>0xffffffff)||!object(x.readings)||typeof x.code!=='string'||!/^[A-Z][A-Z0-9_]{0,63}$/.test(x.code))throw Error('HARDWARE_COMPONENT_INVALID');
  const id=HARDWARE_IDS.find(id=>id===x.id)!;const readings:HardwareComponent['readings']={};for(const [key,v] of Object.entries(x.readings)){const rule=fields[id][key];if(!rule||v!==null&&(rule==='boolean'?typeof v!=='boolean':typeof v!=='number'||!Number.isFinite(v)||v<rule[0]||v>rule[1]))throw Error('HARDWARE_READING_INVALID');if(v===null)readings[key]=null;else if(typeof v==='number'||typeof v==='boolean')readings[key]=x.state==='ready'?v:null;else throw Error('HARDWARE_READING_INVALID');}
  if(x.state==='ready'&&x.initialized!==true)throw Error('HARDWARE_INITIALIZATION_INVALID');
  components.push({id,state:x.state as HardwareState,initialized:x.initialized,sampleAgeMs:typeof x.sampleAgeMs==='number'?x.sampleAgeMs:null,readings,code:x.code});seen.add(id);
 }
 return {version:1,sequence:Number(value.sequence),uptimeMs:Number(value.uptimeMs),components,physicalValidation:false};
}
/** Host epoch is native authentication context, never a property supplied in a sensor packet. */
export class HardwareMonitor {
 private token:string|null=null;private seq:number|null=null;private current:HardwareSnapshot|null=null;private received=0;
 private binding:()=>string|null;private now:()=>number;
 constructor(binding:()=>string|null,now=()=>performance.now()){this.binding=binding;this.now=now;}
 accept(value:unknown){const token=this.binding();if(!token)throw Error('AUTHENTICATED_TELEMETRY_REQUIRED');if(this.token!==token){this.token=token;this.seq=null;this.current=null;}const snapshot=hardwareSnapshot(value);if(this.seq!==null&&snapshot.sequence<=this.seq)throw Error('TELEMETRY_REPLAY');this.seq=snapshot.sequence;this.current=snapshot;this.received=this.now();return this.snapshot();}
 snapshot(){if(!this.current||this.binding()!==this.token)return null;const result=structuredClone(this.current),age=this.now()-this.received;if(!Number.isFinite(age)||age<0)return null;if(age>3000)for(const c of result.components){if(c.state==='ready'){c.state='stale';c.code='TELEMETRY_STALE';for(const key of Object.keys(c.readings))c.readings[key]=null;}}return result;}
 clear(){this.current=null;this.seq=null;this.token=null;}
}
