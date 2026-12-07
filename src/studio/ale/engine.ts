import {expression,finite,invalid,LogicError} from './expression.ts';
export interface LogicResult{schemaVersion:1;status:'answered'|'unavailable'|'denied';code:string;operation:string;value:unknown;reply:string;limitations:string[]}
export const object=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const exact=(v:Record<string,unknown>,keys:string[])=>{if(Object.keys(v).sort().join()!==['schemaVersion','operation',...keys].sort().join()||v.schemaVersion!==1)invalid();};
const list=(v:unknown,max=1000):number[]=>{if(!Array.isArray(v)||!v.length||v.length>max)return invalid();return v.map(finite);};
const int=(v:unknown,max=1e9)=>{const n=finite(v);if(!Number.isSafeInteger(n)||Math.abs(n)>max)return invalid();return n;};
const gcd=(a:bigint,b:bigint):bigint=>{a=a<0n?-a:a;b=b<0n?-b:b;while(b){[a,b]=[b,a%b];}return a;};
export function utcDate(value:unknown):number{
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}Z)?$/.test(value))return invalid('ALE_UTC_DATE_REQUIRED');
  const iso=value.length===10?value+'T00:00:00Z':value,time=Date.parse(iso);
  if(!Number.isFinite(time)||new Date(time).toISOString().replace('.000Z','Z')!==iso)return invalid('ALE_INVALID_DATE');return time;
}
const units:Record<string,{dimension:string;factor:number;offset:number}>={
  m:{dimension:'length',factor:1,offset:0},km:{dimension:'length',factor:1000,offset:0},cm:{dimension:'length',factor:.01,offset:0},mm:{dimension:'length',factor:.001,offset:0},
  in:{dimension:'length',factor:.0254,offset:0},ft:{dimension:'length',factor:.3048,offset:0},kg:{dimension:'mass',factor:1,offset:0},g:{dimension:'mass',factor:.001,offset:0},lb:{dimension:'mass',factor:.45359237,offset:0},
  L:{dimension:'volume',factor:1,offset:0},mL:{dimension:'volume',factor:.001,offset:0},s:{dimension:'time',factor:1,offset:0},min:{dimension:'time',factor:60,offset:0},h:{dimension:'time',factor:3600,offset:0},
  K:{dimension:'temperature',factor:1,offset:0},C:{dimension:'temperature',factor:1,offset:273.15},F:{dimension:'temperature',factor:5/9,offset:273.15-32*5/9}};
export const ALE_UNITS=Object.keys(units);
const display=(n:number)=>String(Number(n.toPrecision(12)));
export function validLogicResult(v:unknown):v is LogicResult{return object(v)&&v.schemaVersion===1&&['answered','unavailable','denied'].includes(String(v.status))&&typeof v.code==='string'&&/^ALE_[A-Z_]+$/.test(v.code)&&typeof v.operation==='string'&&typeof v.reply==='string'&&v.reply.length<=8000&&Array.isArray(v.limitations)&&v.limitations.every(x=>typeof x==='string')&&Object.keys(v).sort().join()==='code,limitations,operation,reply,schemaVersion,status,value';}
export class AleXLogicEngine{
  execute(input:unknown):LogicResult{
    let op='unknown';try{
      if(!object(input)||typeof input.operation!=='string')return invalid();op=input.operation;let value:unknown,reply:string|undefined;
      switch(op){
        case 'expression':exact(input,['expression']);if(typeof input.expression!=='string')return invalid();value=expression(input.expression);break;
        case 'percentage':exact(input,['value','percent']);value=finite(finite(input.value)*finite(input.percent)/100);break;
        case 'percentage_change':exact(input,['from','to']);if(finite(input.from)===0)return invalid('ALE_DIVISION_BY_ZERO');value=finite((finite(input.to)-finite(input.from))/Math.abs(finite(input.from))*100);break;
        case 'fraction':{exact(input,['a','b','operator']);const a=list(input.a,2),b=list(input.b,2);if(a.length!==2||b.length!==2||!['+','-','*','/'].includes(String(input.operator)))return invalid();
          let [n,d]=a.map(x=>BigInt(int(x))),[p,q]=b.map(x=>BigInt(int(x)));if(d===0n||q===0n||input.operator==='/'&&p===0n)return invalid('ALE_DIVISION_BY_ZERO');
          if(input.operator==='+'){n=n*q+p*d;d*=q;}else if(input.operator==='-'){n=n*q-p*d;d*=q;}else if(input.operator==='*'){n*=p;d*=q;}else {n*=q;d*=p;}
          if(d<0n){n=-n;d=-d;}const g=gcd(n,d);n/=g;d/=g;value={numerator:String(n),denominator:String(d),decimal:finite(Number(n)/Number(d))};reply=`${n}/${d}`;break;}
        case 'ratio':{exact(input,['values']);const a=list(input.values,32).map(x=>int(x));if(a.some(x=>x<0)||a.every(x=>x===0))return invalid();const g=a.map(BigInt).reduce(gcd);value=a.map(x=>Number(BigInt(x)/g));reply=(value as number[]).join(':');break;}
        case 'convert':{exact(input,['value','from','to']);if(typeof input.from!=='string'||typeof input.to!=='string'||!Object.hasOwn(units,input.from)||!Object.hasOwn(units,input.to))return invalid('ALE_UNIT_UNSUPPORTED');const a=units[input.from],b=units[input.to];if(a.dimension!==b.dimension)return invalid('ALE_UNIT_DIMENSION');const base=finite(finite(input.value)*a.factor+a.offset);if(a.dimension==='temperature'&&base<0)return invalid('ALE_ABSOLUTE_ZERO');value=finite((base-b.offset)/b.factor);reply=`${display(value as number)} ${input.to}`;break;}
        case 'date_difference':exact(input,['from','to']);value={seconds:(utcDate(input.to)-utcDate(input.from))/1000,days:(utcDate(input.to)-utcDate(input.from))/86400000};break;
        case 'date_add':{exact(input,['date','seconds']);const delta=int(input.seconds,315576000);value=new Date(utcDate(input.date)+delta*1000).toISOString();break;}
        case 'duration':{exact(input,['seconds']);let s=int(input.seconds,315576000);if(s<0)return invalid();const days=Math.floor(s/86400);s%=86400;const hours=Math.floor(s/3600);s%=3600;value={days,hours,minutes:Math.floor(s/60),seconds:s%60};break;}
        case 'linear':{exact(input,['a','b','c']);const a=finite(input.a),b=finite(input.b),c=finite(input.c);if(a===0)return invalid(b===c?'ALE_NON_UNIQUE_SOLUTION':'ALE_NO_SOLUTION');value=finite((c-b)/a);reply='x = '+display(value as number);break;}
        case 'statistics':{exact(input,['values','sample']);const a=list(input.values);if(typeof input.sample!=='boolean'||input.sample&&a.length<2)return invalid();let mean=0,m2=0,n=0;for(const x of a){n++;const d=x-mean;mean+=d/n;m2=finite(m2+d*(x-mean));}const sorted=[...a].sort((a,b)=>a-b),mid=Math.floor(a.length/2),variance=finite(Math.max(0,m2/(n-(input.sample?1:0))));value={count:n,mean:finite(mean),median:n%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2,min:sorted[0],max:sorted.at(-1),variance,standardDeviation:finite(Math.sqrt(variance)),sample:input.sample};break;}
        case 'compare':{exact(input,['left','right','operator']);const a=finite(input.left),b=finite(input.right);const ops:Record<string,boolean>={lt:a<b,le:a<=b,eq:a===b,ne:a!==b,ge:a>=b,gt:a>b};if(typeof input.operator!=='string'||!Object.hasOwn(ops,input.operator))return invalid();value=ops[input.operator];break;}
        case 'boolean':{exact(input,['values','operator']);if(!Array.isArray(input.values)||!input.values.length||input.values.length>32||!input.values.every(x=>typeof x==='boolean'))return invalid();const a=input.values;if(input.operator==='and')value=a.every(Boolean);else if(input.operator==='or')value=a.some(Boolean);else if(input.operator==='xor')value=a.filter(Boolean).length%2===1;else if(input.operator==='not'&&a.length===1)value=!a[0];else return invalid();break;}
        case 'plan':{exact(input,['tasks']);if(!Array.isArray(input.tasks)||!input.tasks.length||input.tasks.length>32)return invalid();const tasks=input.tasks.map(t=>{if(!object(t)||Object.keys(t).sort().join()!=='dependsOn,durationSeconds,id,title'||typeof t.id!=='string'||!/^[a-z][a-z0-9-]{0,40}$/.test(t.id)||typeof t.title!=='string'||!t.title||t.title.length>120||!Array.isArray(t.dependsOn)||t.dependsOn.length>32||!t.dependsOn.every(d=>typeof d==='string'))return invalid();const durationSeconds=int(t.durationSeconds,86400);if(durationSeconds<0)return invalid();return {id:t.id,title:t.title,durationSeconds,dependsOn:t.dependsOn as string[]};});
          const ids=new Set(tasks.map(t=>t.id));if(ids.size!==tasks.length||tasks.some(t=>t.dependsOn.some(d=>!ids.has(d))))return invalid();const done=new Set<string>(),steps=[];let seconds=0;
          while(done.size<tasks.length){const next=tasks.find(t=>!done.has(t.id)&&t.dependsOn.every(d=>done.has(d)));if(!next)return invalid('ALE_DEPENDENCY_CYCLE');steps.push({...next,startSeconds:seconds,endSeconds:seconds+next.durationSeconds});seconds+=next.durationSeconds;done.add(next.id);}value={steps,totalSeconds:seconds,execution:'proposal_only'};break;}
        case 'routine':{exact(input,['start','durationsSeconds','breakSeconds']);const a=list(input.durationsSeconds,32).map(x=>int(x,86400)),pause=int(input.breakSeconds,86400);if(pause<0||a.some(x=>x<0))return invalid();const seconds=a.reduce((s,n)=>s+n,0)+pause*(a.length-1);value={totalSeconds:seconds,end:new Date(utcDate(input.start)+seconds*1000).toISOString(),execution:'calculation_only'};break;}
        default:return invalid('ALE_OPERATION_UNSUPPORTED');
      }
      const output=reply??(typeof value==='number'?display(value):JSON.stringify(value));if(output.length>8000)return invalid('ALE_RESULT_LIMIT');
      return {schemaVersion:1,status:'answered',code:'ALE_COMPUTED',operation:op,value,reply:output,limitations:['Numbers use bounded IEEE-754 arithmetic; displayed decimals use 12 significant digits. UTC calculations do not model local time zones or DST. No device action was executed.']};
    }catch(error){return {schemaVersion:1,status:'unavailable',code:error instanceof LogicError?error.code:'ALE_INVALID_INPUT',operation:op,value:null,reply:'The calculation is invalid or unsupported.',limitations:[]};}
  }
}
export interface SensorAuthority {current():{authorized:boolean;deviceId:string;now:number;sample:{deviceId:string;kind:'heart_rate'|'spo2';value:number|null;unit:string;at:number;quality:'valid'|'invalid'}|null}}
/** Host-supplied measurements only: report units/age, never infer diagnosis or fitness scores. */
export function interpretSensor(authority:SensorAuthority):LogicResult{
  const unavailable=():LogicResult=>({schemaVersion:1,status:'unavailable',code:'ALE_SENSOR_UNAVAILABLE',operation:'sensor',value:null,reply:'No authorized current valid measurement is available.',limitations:[]});
  try{
  const c=structuredClone(authority.current()),s=c.sample;
  if(c.authorized!==true||typeof c.deviceId!=='string'||!c.deviceId.trim()||c.deviceId.length>128||!s||s.deviceId!==c.deviceId||!Number.isSafeInteger(c.now)||c.now<0||!Number.isSafeInteger(s.at)||s.at<0||s.at>c.now||c.now-s.at>10000||s.quality!=='valid'||s.value===null||!Number.isFinite(s.value)
    ||!(s.kind==='heart_rate'&&s.unit==='bpm'&&s.value>=0&&s.value<=400||s.kind==='spo2'&&s.unit==='%'&&s.value>=0&&s.value<=100))return unavailable();
  return {schemaVersion:1,status:'answered',code:'ALE_SENSOR_REPORTED',operation:'sensor',value:{kind:s.kind,value:s.value,unit:s.unit,at:s.at},reply:`${s.kind}: ${s.value} ${s.unit}`,limitations:['Reported device measurement only; not a medical diagnosis or clinical validation.']};
  }catch{return unavailable();}
}
