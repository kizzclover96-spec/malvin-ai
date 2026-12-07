export interface LocalBrowserRecognition extends EventTarget{
  processLocally:boolean;lang:string;interimResults:boolean;maxAlternatives:number;
  onresult:((event:{results:ArrayLike<ArrayLike<{transcript:string;confidence:number}>&{isFinal:boolean}>})=>void)|null;
  onerror:((event:{error:string})=>void)|null;onend:(()=>void)|null;start():void;stop():void;
}
interface OfflineConstructor{new():LocalBrowserRecognition;available?(options:{langs:string[];processLocally:true}):Promise<string>}
/** Fail closed: never substitutes the browser's network recognition service. No auto language download. */
export async function localBrowserRecognizer(language:string):Promise<LocalBrowserRecognition|null>{
  const surface=window as unknown as {SpeechRecognition?:OfflineConstructor;webkitSpeechRecognition?:OfflineConstructor},Ctor=surface.SpeechRecognition??surface.webkitSpeechRecognition;
  if(!Ctor?.available||await Ctor.available({langs:[language],processLocally:true})!=='available')return null;
  const recognition=new Ctor();if(typeof recognition.processLocally!=='boolean')return null;recognition.processLocally=true;recognition.lang=language;recognition.interimResults=false;recognition.maxAlternatives=1;return recognition;
}
