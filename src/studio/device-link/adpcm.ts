// Independently reset IMA ADPCM blocks: 16kHz mono, 256 PCM samples -> 132 bytes.
// Algorithm implementation is original Malvin code; no audio codec dependency.
const steps=[7,8,9,10,11,12,13,14,16,17,19,21,23,25,28,31,34,37,41,45,50,55,60,66,73,80,88,97,107,118,130,143,157,173,190,209,230,253,279,307,337,371,408,449,494,544,598,658,724,796,876,963,1060,1166,1282,1411,1552,1707,1878,2066,2272,2499,2749,3024,3327,3660,4026,4428,4871,5358,5894,6484,7132,7845,8630,9493,10442,11487,12635,13899,15289,16818,18500,20350,22385,24623,27086,29794,32767];
const indices=[-1,-1,-1,-1,2,4,6,8];
export const AUDIO_LIMITS={sampleRate:16000,samplesPerBlock:256,blockBytes:132,maximumSamples:480000,window:4,packetBytes:152,maximumBytes:247500} as const;
function update(code:number,predictor:number,index:number){const step=steps[index];let delta=step>>3;if(code&1)delta+=step>>2;if(code&2)delta+=step>>1;if(code&4)delta+=step;return {predictor:Math.max(-32768,Math.min(32767,predictor+(code&8?-delta:delta))),index:Math.max(0,Math.min(88,index+indices[code&7]))};}
export function encodeIma(pcm:Int16Array):Uint8Array{
 if(!(pcm instanceof Int16Array)||pcm.length<1||pcm.length>AUDIO_LIMITS.maximumSamples)throw Error('AUDIO_LIMIT');const output=new Uint8Array(Math.ceil(pcm.length/256)*132),view=new DataView(output.buffer);
 for(let start=0,at=0;start<pcm.length;start+=256,at+=132){let predictor=pcm[start],index=0;view.setInt16(at,predictor,true);
  for(let i=1;i<256;i++){const value=pcm[Math.min(start+i,pcm.length-1)],step=steps[index];let diff=value-predictor,code=diff<0?8:0;diff=Math.abs(diff);if(diff>=step){code|=4;diff-=step;}if(diff>=step>>1){code|=2;diff-=step>>1;}if(diff>=step>>2)code|=1;({predictor,index}=update(code,predictor,index));const n=i-1;output[at+4+(n>>1)]|=code<<((n&1)*4);}
 }return output;
}
export function decodeIma(input:Uint8Array,samples:number):Int16Array{
 if(!(input instanceof Uint8Array)||!Number.isSafeInteger(samples)||samples<1||samples>AUDIO_LIMITS.maximumSamples||input.length!==Math.ceil(samples/256)*132)throw Error('AUDIO_LIMIT');const out=new Int16Array(samples),v=new DataView(input.buffer,input.byteOffset,input.byteLength);
 for(let at=0,start=0;at<input.length;at+=132,start+=256){let predictor=v.getInt16(at,true),index=input[at+2];if(index>88||input[at+3]!==0||(input[at+131]&240)!==0)throw Error('ADPCM_BLOCK_INVALID');out[start]=predictor;for(let i=1;i<256&&start+i<samples;i++){const n=i-1,code=(input[at+4+(n>>1)]>>((n&1)*4))&15;({predictor,index}=update(code,predictor,index));out[start+i]=predictor;}}
 return out;
}
