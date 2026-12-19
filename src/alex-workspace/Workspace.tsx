import {useEffect,useRef,useState,useReducer,type ReactNode} from 'react'
import {createPortal} from 'react-dom'
import {
  ArrowLeft, ArrowUpRight, ArrowRight, ArrowDown, ArrowUp, Circle, Copy, Eraser, Expand, FilePlus2, FolderOpen,
  Frame, Grid2X2, Hand, ImageDown, LayoutDashboard, Minus, MousePointer2, Move, PanelsRightBottom, Pencil,
  Plus, RectangleHorizontal, Redo2, RotateCcw, Save, Settings2, Slash, Square, Terminal, Trash2, Triangle,
  Type, Undo2, X, type LucideIcon
} from 'lucide-react'
import {WorkspaceCanvas,type Tool} from './WorkspaceCanvas'
import {WorkspaceProperties} from './WorkspaceProperties'
import {blank,maxSize,parseProject,type Result,type Project} from './workspaceCommands'
import {download,exportSvg,newton,restore} from './workspaceStorage'
import {bindWorkspace,type AuthorizedWorkspacePort} from './workspaceBridge'
import './workspace.css'

const tools:[Tool,LucideIcon,string][]=[
  ['select',MousePointer2,'Select'],['move',Move,'Move'],['rectangle',RectangleHorizontal,'Rectangle'],
  ['square',Square,'Square'],['circle',Circle,'Circle'],['ellipse',Circle,'Ellipse'],['triangle',Triangle,'Triangle'],
  ['line',Slash,'Line'],['arrow',ArrowUpRight,'Arrow'],['text',Type,'Text'],['path',Pencil,'Freehand'],['eraser',Eraser,'Eraser']
]
function button(title:string,Icon:LucideIcon,click:()=>void,active?:boolean,disabled=false,children?:ReactNode){
  return <button type="button" key={title} aria-label={title} title={title} onClick={click} disabled={disabled}
    aria-pressed={active}><Icon size={17} strokeWidth={1.8}/>{children}</button>
}
export function WorkspaceEntry({scope,port}:{scope:string;port?:AuthorizedWorkspacePort}){
  const key='malvin:workspace:v1:'+scope
  const [{engine,blocked}]=useState(()=>restore(key))
  const [,refresh]=useReducer(v=>v+1,0)
  const [open,setOpen]=useState(false)
  const [tool,setTool]=useState<Tool>('select')
  const [settings,setSettings]=useState(false)
  const [snap,setSnap]=useState(false)
  const [panel,setPanel]=useState(()=>window.innerWidth>740)
  const [consoleOpen,setConsole]=useState(false)
  const [input,setInput]=useState('{"action":"create","object":{"type":"rectangle","x":100,"y":100}}')
  const [result,setResult]=useState('')
  const [activity,setActivity]=useState<string[]>([])
  const [warning,setWarning]=useState(blocked?'Local project unreadable. Autosave paused. Save JSON before leaving.':'')
  const [error,setError]=useState('')
  const file=useRef<HTMLInputElement>(null)
  const dialog=useRef<HTMLDialogElement>(null)
  const canvas=useRef<SVGSVGElement>(null)
  const p=engine.state, index=p.objects.findIndex(o=>o.id===p.selected), none=index<0
  function save(){
    refresh()
    if(blocked)return
    try {localStorage.setItem(key,JSON.stringify(engine.state));setWarning('')}
    catch {setWarning('Autosave failed. Save JSON before leaving.')}
  }
  function run(c:unknown,source='Editor'):Result {
    const reply=engine.execute(c)
    const name=reply.ok&&c&&typeof c==='object'&&'action' in c?String(c.action):'rejected'
    setActivity(lines=>[source+' · '+name,...lines.slice(0,7)])
    setError(reply.ok?'':reply.error)
    if(reply.ok&&!reply.state)save()
    return reply
  }
  useEffect(()=>{
    if(port)return bindWorkspace(port,()=>setOpen(true),command=>run(command,'Bridge'))
  },[port,engine])
  useEffect(()=>{
    if(!open)return
    const node=dialog.current!
    node.showModal()
    const overflow=document.body.style.overflow
    document.body.style.overflow='hidden'
    return ()=>{node.close();document.body.style.overflow=overflow}
  },[open])
  useEffect(()=>{
    if(!warning)return
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true}
    window.addEventListener('beforeunload',warn)
    return ()=>window.removeEventListener('beforeunload',warn)
  },[warning])
  function replace(next:Project){
    if((engine.state.objects.length||warning)&&!confirm('Replace this workspace and its edit history? Save a JSON copy first if needed.'))return
    engine.replace(next);setTool('select');setError('');setResult('');setActivity([]);save()
  }
  function inspect(c:unknown){
    const reply=run(c,'Local test')
    setResult(JSON.stringify(reply,null,2))
    return reply.ok
  }
  function zoom(factor:number){
    const z=Math.min(8,Math.max(.1,p.zoom*factor)),r=z/p.zoom
    const cx=canvas.current!.clientWidth/2,cy=canvas.current!.clientHeight/2
    run({action:'zoom',zoom:z})
    run({action:'pan',x:cx-(cx-p.pan.x)*r,y:cy-(cy-p.pan.y)*r})
  }
  function view(fit=false){
    const items=engine.state.objects
    let x=0,y=0,z=1
    if(fit&&items.length){
      const w=canvas.current!.clientWidth,h=canvas.current!.clientHeight
      const bounds=items.map(o=>{
        const angle=o.rotation*Math.PI/180,c=Math.abs(Math.cos(angle)),s=Math.abs(Math.sin(angle))
        const dx=(o.width*c+o.height*s+o.strokeWidth)/2,dy=(o.height*c+o.width*s+o.strokeWidth)/2
        return [o.x+o.width/2-dx,o.x+o.width/2+dx,o.y+o.height/2-dy,o.y+o.height/2+dy]
      })
      const [l,r,t,b]=[0,1,2,3].map(i=>(i%2?Math.max:Math.min)(...bounds.map(a=>a[i])))
      z=Math.max(.1,Math.min(1.6,(w-76)/(r-l),(h-76)/(b-t)))
      x=(w-(r+l)*z)/2;y=(h-(b+t)*z)/2
    }
    run({action:'zoom',zoom:z});run({action:'pan',x,y})
  }
  function close(){
    if(document.fullscreenElement===document.documentElement)void document.exitFullscreen()
    setSettings(false);setOpen(false)
  }
  function change(action:string){run({action,id:p.selected})}
  const history=(action:string)=>()=>run({action})
  return <>
    <button type="button" className="aw-entry" onClick={()=>setOpen(true)}>
      <LayoutDashboard size={21}/><span>Your Workspace<small>Create · Visualize · Collaborate</small></span><ArrowRight size={16}/>
    </button>
    {open&&createPortal(<dialog ref={dialog} className="aw" aria-label="Ale-X Workspace" onCancel={e=>e.preventDefault()}
      onKeyDown={e=>{
        if(e.target instanceof HTMLInputElement||e.target instanceof HTMLTextAreaElement)return
        const k=e.key.toLowerCase(),ctrl=e.ctrlKey||e.metaKey
        if(ctrl&&k==='z')run({action:e.shiftKey?'redo':'undo'})
        else if(ctrl&&k==='y')run({action:'redo'})
        else if(ctrl&&k==='d'){if(!none)change('duplicate')}
        else if(k==='delete'&&!none)change('delete')
        else if(k==='escape'){setTool('select');setSettings(false);run({action:'select',id:null})}
        else return
        e.preventDefault()
      }}>
      <div className="aw-top">
        {button('Return to Studio',ArrowLeft,close,undefined,false,<b>Studio</b>)}<em/>
        {button('New workspace',FilePlus2,()=>replace(blank()))}
        {button('Open project',FolderOpen,()=>file.current?.click())}
        <input hidden ref={file} type="file" accept=".json,application/json" onChange={async e=>{
          const f=e.target.files?.[0];e.target.value=''
          if(!f)return
          try{
            if(f.size>maxSize*4)throw Error('Project too large')
            replace(parseProject(await f.text()))
          }catch{setError('Invalid or oversized project. Nothing was replaced.')}
        }}/>
        {button('Save project',Save,()=>download(JSON.stringify(p),'json'))}
        {button('Export visible canvas as SVG',ImageDown,()=>exportSvg(canvas.current!))}
        <em/>{button('Undo',Undo2,history('undo'),undefined,!engine.past.length)}
        {button('Redo',Redo2,history('redo'),undefined,!engine.future.length)}
        <strong className="aw-title">Ale-X <span>Workspace</span></strong>
        <div className="aw-spacer"/>
        {button('Toggle grid',Grid2X2,historyGrid,p.grid)}
        <label title="Background colour"><input type="color" aria-label="Background colour" value={p.background} onChange={e=>run({action:'setBackground',color:e.target.value})}/></label>
        {button('Workspace settings',Settings2,()=>setSettings(!settings),settings)}
        {button('Properties panel',PanelsRightBottom,()=>setPanel(!panel),panel)}
        {document.fullscreenEnabled&&button('Fullscreen',Expand,async()=>{
          try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
          catch{setError('Fullscreen is unavailable in this browser.')}
        })}
      </div>
      {settings&&<div className="aw-settings">
        <label><input type="checkbox" checked={snap} onChange={e=>setSnap(e.target.checked)}/> Snap to 24 px grid</label>
        <button onClick={()=>{if(confirm('Clear all objects?'))run({action:'clear'});setSettings(false)}}>Clear canvas</button>
        <small>{warning||'Autosave on · This browser only'}</small>
      </div>}
      <div className="aw-body">
        <div className="aw-tools">{tools.map(([id,Icon,label])=>button(label,Icon,()=>setTool(id),tool===id))}</div>
        <div className="aw-stage">
          <WorkspaceCanvas project={p} tool={tool} run={run} snap={snap} canvas={canvas} done={()=>setTool('select')}/>
          {(error||warning)&&<div className="aw-error" role="alert">{error||warning}{error&&button('Dismiss',X,()=>setError(''))}</div>}
        </div>
        {panel&&<WorkspaceProperties p={p} run={run}/>}
      </div>
      {consoleOpen&&<section className="aw-console">
        <div><h3><Terminal size={14}/> Local test commands <small>No device traffic</small></h3>
          <textarea aria-label="JSON command" spellCheck={false} value={input} onChange={e=>setInput(e.target.value)}/>
          <div className="aw-row"><button className="aw-primary" onClick={()=>{
            try{inspect(JSON.parse(input))}catch{setResult('Invalid JSON. Check your syntax.')}
          }}>Execute</button>
          <button onClick={()=>inspect({action:'getState'})}>Inspect state</button>
          <button onClick={()=>{
            if(p.objects.length&&!confirm('Replace these objects with the Newton diagram? Undo restores them.'))return
            if(inspect(newton())){setTool('select');view(true)}
          }}>Load demonstration</button></div>
        </div>
        <div><h3>Result</h3><pre aria-live="polite">{result||'Run a command to see its result.'}</pre></div>
        <div><h3>Recent activity</h3>{activity.map((line,i)=><div key={i}>{line}</div>)}</div>
      </section>}
      <div className="aw-bottom">
        <div className="aw-row">
          {button('Bring forward',ArrowUp,()=>run({action:'reorder',id:p.selected,direction:'forward'}),undefined,none||index===p.objects.length-1)}
          {button('Send backward',ArrowDown,()=>run({action:'reorder',id:p.selected,direction:'backward'}),undefined,index<1)}
          {button('Duplicate',Copy,()=>change('duplicate'),undefined,none)}
          {button('Delete',Trash2,()=>change('delete'),undefined,none)}
          <small>{p.objects.length} object{p.objects.length===1?'':'s'}</small>
        </div>
        <div className="aw-row">
          {button('Zoom out',Minus,()=>zoom(.8),undefined,p.zoom<=.1)}
          <span>{Math.round(p.zoom*100)}%</span>
          {button('Zoom in',Plus,()=>zoom(1.25),undefined,p.zoom>=8)}
          {button('Pan',Hand,()=>setTool(tool==='pan'?'select':'pan'),tool==='pan')}
          {button('Reset view',RotateCcw,()=>view())}
          {button('Fit content',Frame,()=>view(true),undefined,!p.objects.length)}
        </div>
        <div className="aw-row"><small>Ale-X disconnected</small><i key={activity.join()} className={activity.length?'aw-pulse':''} title={activity[0]||'No commands'}/>
          {button('Command console',Terminal,()=>setConsole(!consoleOpen),consoleOpen, false,<b>Console</b>)}</div>
      </div>
    </dialog>,document.body)}
  </>
  function historyGrid(){run({action:'setGrid',enabled:!p.grid})}
}
