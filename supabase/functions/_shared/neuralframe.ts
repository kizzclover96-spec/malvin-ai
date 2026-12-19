export const NEURALFRAME_PATTERNS=['aurora','neural_pulse','ocean_flow','spectrum_drift','dual_flow','heartbeat','quiet_presence','intelligence_wave'] as const;
export interface NeuralFramePreferences {
 version:1;enabled:boolean;brightness:number;speed:number;pattern:typeof NEURALFRAME_PATTERNS[number];
 rotate:boolean;voice:boolean;biometric:boolean;movement:boolean;environment:boolean;quiet:boolean;sleep:boolean;sleepGlow:boolean;reducedMotion:boolean;powerSaving:boolean;
}
export const neuralFrameDefaults=():NeuralFramePreferences=>({version:1,enabled:true,brightness:.06,speed:1,pattern:'aurora',rotate:true,voice:true,biometric:false,movement:false,environment:false,quiet:false,sleep:false,sleepGlow:false,reducedMotion:false,powerSaving:false});
export function validNeuralFrame(p:unknown):p is NeuralFramePreferences{
 if(!p||typeof p!=='object'||Array.isArray(p))return false;
 const v=p as Record<string,unknown>,base=neuralFrameDefaults(),keys=Object.keys(base);
 return Object.keys(v).length===keys.length&&keys.every(k=>k in v)&&v.version===1&&
   typeof v.brightness==='number'&&Number.isFinite(v.brightness)&&v.brightness>=0&&v.brightness<=.1&&
   typeof v.speed==='number'&&Number.isFinite(v.speed)&&v.speed>=.25&&v.speed<=2&&
   NEURALFRAME_PATTERNS.some(p=>p===v.pattern)&&keys.filter(k=>typeof base[k as keyof typeof base]==='boolean').every(k=>typeof v[k]==='boolean');
}
export function neuralFrameFrame(p:NeuralFramePreferences){
 if(!validNeuralFrame(p))throw Error('Invalid lighting preferences');
 const flags=['enabled','rotate','voice','biometric','movement','environment','quiet','sleep','sleepGlow','reducedMotion','powerSaving'] as const;
 return Uint8Array.from([2,1,Math.round(p.brightness*100),Math.round(p.speed*100),NEURALFRAME_PATTERNS.indexOf(p.pattern),...flags.map(k=>Number(p[k]))]);
}
