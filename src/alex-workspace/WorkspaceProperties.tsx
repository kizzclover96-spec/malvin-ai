import type {Command,Item,Project} from './workspaceCommands'
import {Layers,Settings2} from 'lucide-react'

function Property({label,value,commit}:{label:string;value:string|number;commit:(v:string|number)=>void}){
  const numeric=typeof value==='number'
  return <label>{label}<input key={value} type={numeric?'number':'text'} step={numeric?'any':undefined}
    defaultValue={value} onKeyDown={e=>{
      if(e.key==='Escape'){e.currentTarget.value=String(value);e.currentTarget.blur()}
      if(e.key==='Enter')e.currentTarget.blur()
    }} onBlur={e=>{
      const v=e.currentTarget.value
      if(v!==String(value)&&(!numeric||v.trim()))commit(numeric?Number(v):v)
      e.currentTarget.value=String(value)
    }}/></label>
}
export function WorkspaceProperties({p,run}:{p:Project;run:(c:Command)=>void}){
  const o=p.objects.find(o=>o.id===p.selected)
  function edit(key:keyof Item,label:string){
    if(!o)return
    const value=o[key]
    if(typeof value==='number'||typeof value==='string')return <Property label={label} value={value}
      commit={v=>run({action:'update',id:o.id,properties:{[key]:v}})}/>
  }
  return <section className="aw-inspect">
    <h3><Settings2 size={15}/> Properties</h3>
    {o?<div className="aw-fields" key={o.id}>
      <div className="aw-wide aw-meta"><strong>{o.type}</strong><span title={o.id}>{o.id}</span></div>
      <div className="aw-wide">{edit('name','Object name')}</div>
      {o.type==='text'&&<div className="aw-wide">{edit('text','Text content')}</div>}
      {edit('x','X')}{edit('y','Y')}{edit('width','Width')}{edit('height','Height')}
      {edit('rotation','Rotation °')}{edit('opacity','Opacity · 0–1')}
      {(['fill','stroke'] as const).map(k=><label key={k}>{k==='fill'?'Fill':'Stroke'}
        <input type="color" value={o[k]} disabled={k==='fill'&&['path','line','arrow'].includes(o.type)}
          onChange={e=>run({action:'update',id:o.id,properties:{[k]:e.target.value}})}/></label>)}
      {edit('strokeWidth','Stroke width')}{o.type==='text'&&edit('fontSize','Font size')}
    </div>:<p>Select a shape or text to edit its appearance and position.</p>}
    <h3><Layers size={15}/> Objects <small>{p.objects.length}</small></h3>
    {!p.objects.length&&<p>Choose a tool, then click or drag on the canvas to begin.</p>}
    {p.objects.slice().reverse().map(v=><button type="button" className="aw-layer" key={v.id} title={v.id}
      aria-pressed={p.selected===v.id} onClick={()=>run({action:'select',id:v.id})}>
      <i style={{background:['line','path','arrow'].includes(v.type)?v.stroke:v.fill}}/><span>{v.name}</span><small>{v.type}</small></button>)}
  </section>
}
