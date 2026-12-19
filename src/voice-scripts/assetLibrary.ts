import {validVoiceAssets} from './assets';
const sources=import.meta.glob<unknown>('../voices/*-Voice/voice-assets.json',{eager:true,import:'default'});
export const VOICE_ASSET_CATALOG=Object.entries(sources).flatMap(([path,value])=>{
 if(!validVoiceAssets(value)||value.review!=='approved'){if(import.meta.env.DEV)console.info(`[voice resources] ${path}: draft or invalid, unavailable for runtime installation`);return [];}
 return [{packId:path.split('/').at(-2)!.replace(/-Voice$/,'').toLowerCase(),manifest:value}];
});
