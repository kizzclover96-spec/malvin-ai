import {useEffect,useState} from 'react';
import {useInstalledAimConfiguration} from '../aim/session';
import {neuralFrameDefaults,NEURALFRAME_PATTERNS,validNeuralFrame,type NeuralFramePreferences} from '../aim/neuralframe';
import {loadValue,saveValue} from '../storage';
export default function NeuralFrameLighting(){
 const config=useInstalledAimConfiguration();
 const scope=config?JSON.stringify([config.aleXIdentity.ownerAccount.id,config.assistantId]):'unpaired';
 const [p,setP]=useState<NeuralFramePreferences>(neuralFrameDefaults);
 const [status,setStatus]=useState('Loading lighting preferences…'),[ready,setReady]=useState(false);
 useEffect(()=>{
   let active=true;setReady(false);
   const base=config?.extensions.neuralFrame??neuralFrameDefaults();
   void loadValue<unknown>('neuralframe:'+scope).then(saved=>{
     if(active){setP(validNeuralFrame(saved)?saved:base);setReady(true);setStatus('Saved on this phone. Device changes require an authorized connection.');}
   }).catch(()=>{if(active)setStatus('Local preference storage is unavailable.');});
   return()=>{active=false;};
 },[scope,config]);
 async function save(){
   try{await saveValue('neuralframe:'+scope,p);setStatus('Saved on this phone. Live device application is unavailable until an authorized channel is connected.');}
   catch{setStatus('Could not save lighting preferences.');}
 }
 const flags={enabled:'Lighting enabled',rotate:'Rotate animations',voice:'Voice interaction',biometric:'Heartbeat lighting',movement:'Movement feedback',environment:'Environmental feedback',quiet:'Quiet mode',sleep:'Sleep lighting',sleepGlow:'Dim glow during sleep',reducedMotion:'Reduced motion',powerSaving:'Power-saving lighting'} as const;
 return <details className="group" style={{padding:16}}><summary>NeuralFrame lighting</summary>
   <p className="note">The installed LED count and electrical budget need physical validation. Safety signals retain priority.</p>
   <fieldset disabled={!ready} style={{border:0,padding:0,display:'grid',gap:12}}>
     {Object.entries(flags).map(([key,text])=><label key={key}><input type="checkbox" checked={p[key as keyof typeof flags]} onChange={e=>setP({...p,[key]:e.target.checked})}/> {text}</label>)}
     <label>Ambient brightness · {Math.round(p.brightness*100)}%<input type="range" min="0" max="10" value={p.brightness*100} onChange={e=>setP({...p,brightness:Number(e.target.value)/100})}/></label>
     <label>Animation speed · {p.speed}×<input type="range" min=".25" max="2" step=".25" value={p.speed} onChange={e=>setP({...p,speed:Number(e.target.value)})}/></label>
     <label>Ambient animation <select value={p.pattern} onChange={e=>setP({...p,pattern:e.target.value as NeuralFramePreferences['pattern']})}>{NEURALFRAME_PATTERNS.map(name=><option key={name}>{name}</option>)}</select></label>
     <button className="text-button" onClick={()=>void save()}>Save on phone</button>
   </fieldset>
   <p className="note" role="status">{status}</p>
 </details>;
}
