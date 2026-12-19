import {neuralFrameDefaults,NEURALFRAME_PATTERNS,type NeuralFramePreferences} from '../../supabase/functions/_shared/neuralframe';
export default function NeuralFrameSettings({value,onChange}:{value?:NeuralFramePreferences;onChange:(p:NeuralFramePreferences)=>void}){
 const p=value??neuralFrameDefaults();
 const flags={enabled:'Lighting enabled',rotate:'Rotate animations',voice:'Voice interaction',biometric:'Heartbeat from valid measurements',movement:'Movement feedback',environment:'Environmental feedback',quiet:'Quiet mode',sleep:'Sleep mode',sleepGlow:'Dim glow during sleep',reducedMotion:'Reduced motion',powerSaving:'Power-saving lighting'} as const;
 return <details className="my-4 rounded-xl border border-slate-200 bg-white p-4"><summary className="font-semibold">NeuralFrame lighting</summary>
   <p className="my-3 text-sm text-slate-600">Saved with your local Ale-X configuration for supported candidate firmware. Physical lighting awaits the installed LED count and electrical validation. Safety alerts retain priority.</p>
   <div className="grid gap-3 sm:grid-cols-2">{Object.entries(flags).map(([key,text])=><label key={key} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={p[key as keyof typeof flags]} onChange={e=>onChange({...p,[key]:e.target.checked})}/>{text}</label>)}
   <label>Ambient brightness · {Math.round(p.brightness*100)}%<input aria-label="Ambient brightness" type="range" min="0" max="10" value={p.brightness*100} onChange={e=>onChange({...p,brightness:Number(e.target.value)/100})}/></label>
   <label>Animation speed · {p.speed}×<input aria-label="Animation speed" type="range" min=".25" max="2" step=".25" value={p.speed} onChange={e=>onChange({...p,speed:Number(e.target.value)})}/></label>
   <label>Ambient animation<select className="ml-2 border p-1" value={p.pattern} onChange={e=>onChange({...p,pattern:e.target.value as NeuralFramePreferences['pattern']})}>{NEURALFRAME_PATTERNS.map(name=><option key={name} value={name}>{name.replace(/_/g,' ')}</option>)}</select></label>
   </div>
 </details>
}
