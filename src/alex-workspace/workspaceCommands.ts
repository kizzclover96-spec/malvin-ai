export const types = ['rectangle','square','circle','ellipse','triangle','line','arrow','text','path'] as const
export type Shape = typeof types[number]
export type Point = {x:number, y:number}
export type Item = Point & {
  id:string; type:Shape; name:string; width:number; height:number; rotation:number
  fill:string; stroke:string; strokeWidth:number; opacity:number; fontSize:number; text:string
  flipX:boolean; flipY:boolean; points:Point[]
}
export type Project = {
  version:1; objects:Item[]; selected:string|null; zoom:number; pan:Point; background:string; grid:boolean
}
export type Result = {ok:true; id?:string; ids?:string[]; state?:Project} | {ok:false; error:string}
export const blank = ():Project => ({version:1,objects:[],selected:null,zoom:1,pan:{x:0,y:0},background:'#181b21',grid:true})
export const maxSize = 1_500_000
type RecordData = Record<string,unknown>
function record(v:unknown, allowed?:string[]):RecordData {
  if (!v || typeof v!=='object' || Array.isArray(v) || Object.getPrototypeOf(v)!==Object.prototype) throw Error('Expected a JSON object')
  if (allowed && Object.keys(v).some(k=>!allowed.includes(k))) throw Error('Unexpected property')
  return v as RecordData
}
function number(v:unknown,min=-100000,max=100000) {
  if (typeof v!=='number'|| !Number.isFinite(v)||v<min||v>max) throw Error('Expected a number from '+min+' to '+max)
  return v
}
function string(v:unknown,max=96) {
  if(typeof v!=='string'||v.length>max) throw Error('Expected text up to '+max+' characters')
  return v
}
function id(v:unknown) {
  if (typeof v!=='string'|| !/^[a-zA-Z0-9_-]{1,96}$/.test(v)) throw Error('Invalid object ID')
  return v
}
function color(v:unknown) {
  if(typeof v!=='string'||!/^#[0-9a-f]{6}$/i.test(v)) throw Error('Use #rrggbb colours')
  return v
}
function bool(v:unknown) {
  if(typeof v!=='boolean') throw Error('Expected true or false')
  return v
}
function point(v:unknown, normalized=false):Point {
  const p=record(v,['x','y'])
  return normalized ? {x:number(p.x,0,1),y:number(p.y,0,1)} : {x:number(p.x),y:number(p.y)}
}
const fields='id name type x y width height rotation fill stroke strokeWidth opacity fontSize text flipX flipY points'.split(' ')
export function makeItem(value:unknown):Item {
  const v=record(value,fields)
  const type=types.find(t=>t===v.type)
  if(!type) throw Error('Unknown object type')
  const label=type==='text', line=['line','arrow','path'].includes(type)
  const base={id:crypto.randomUUID(), name:type[0].toUpperCase()+type.slice(1),x:80,y:80,
    width:label?200:120,height:label?32:line?1:80,rotation:0,fill:label?'#f3f6ff':'#587dea',
    stroke:line?'#84caff':'#b0c5ff',strokeWidth:label?0:line?3:1,opacity:1,
    text:'Text',fontSize:24,flipX:false,flipY:false,points:[],...v}
  if(!string(base.name).trim()) throw Error('Give the object a name')
  const square=type==='square'||type==='circle'
  const width=number(square && v.width===undefined ? base.height : base.width,0.1,50000)
  const height=number(square && v.height===undefined ? width : base.height,0.1,50000)
  if(square && width!==height) throw Error('Use equal dimensions for circles and squares')
  if (!Array.isArray(base.points)||base.points.length>3000||(type==='path'?base.points.length<2:base.points.length!==0))
    throw Error('Only paths accept points. Use 2–3000 normalized x/y pairs.')
  return {type,id:id(base.id),name:base.name,width,height,x:number(base.x),y:number(base.y),rotation:number(base.rotation,-3600,3600),
    fill:color(base.fill),stroke:color(base.stroke),strokeWidth:number(base.strokeWidth,0,100),opacity:number(base.opacity,0,1),
    text:string(base.text,2048),fontSize:number(base.fontSize,1,512),flipX:bool(base.flipX),flipY:bool(base.flipY),
    points:base.points.map(p=>point(p,true))}
}
function check(p:Project) {
  if(p.objects.length>500 || JSON.stringify(p).length>maxSize) throw Error('Workspace size limit reached')
  const ids=new Set(p.objects.map(o=>o.id))
  if(ids.size!==p.objects.length) throw Error('Duplicate object ID')
  if(p.selected!==null&&!ids.has(p.selected)) throw Error('Unknown selection')
}
export function parseProject(json:string):Project {
  if(json.length>maxSize) throw Error('Project too large')
  const v=record(JSON.parse(json),Object.keys(blank()))
  if(v.version!==1||!Array.isArray(v.objects)||v.objects.length>500) throw Error('Invalid project version or objects')
  const p:Project={version:1,objects:v.objects.map(o=>{id(record(o).id);return makeItem(o)}),
    selected:v.selected===null?null:id(v.selected),zoom:number(v.zoom,.1,8),pan:point(v.pan),background:color(v.background),grid:bool(v.grid)}
  check(p)
  return p
}
const args = {
  create:'object',update:'id properties',move:'id x y',resize:'id width height',rotate:'id rotation',rename:'id name',
  select:'id',duplicate:'id',delete:'id',clear:'',reorder:'id direction',zoom:'zoom',pan:'x y',setBackground:'color',
  setGrid:'enabled',batch:'commands',getState:'',undo:'',redo:''
}
export type Action=keyof typeof args
export type Command={action:Action} & RecordData
function command(input:unknown):Command {
  const c=record(input)
  if(typeof c.action!=='string'||!Object.hasOwn(args,c.action)) throw Error('Unknown command')
  const keys=args[c.action as Action].split(' ').filter(Boolean)
  record(c,['action',...keys])
  if(keys.some(k=>!Object.hasOwn(c,k))) throw Error('Expected fields: '+keys.join(', '))
  return c as Command
}
function apply(p:Project,c:Command):string|undefined {
  switch(c.action){
    case 'create': {
      const o=makeItem(c.object)
      if(p.objects.some(a=>a.id===o.id)) throw Error('Duplicate object ID')
      p.objects.push(o);return p.selected=o.id
    }
    case 'clear':p.objects=[];p.selected=null;return
    case 'select':if(c.id===null){p.selected=null;return} break
    case 'zoom':p.zoom=number(c.zoom,.1,8);return
    case 'pan':p.pan=point({x:c.x,y:c.y});return
    case 'setGrid':p.grid=bool(c.enabled);return
    case 'setBackground':p.background=color(c.color);return
    case 'getState':case 'undo':case 'redo':case 'batch':throw Error('History, inspection and nested batches are not batch edits')
  }
  const key=id(c.id), i=p.objects.findIndex(o=>o.id===key)
  if(i<0) throw Error('Object not found: '+key)
  const o=p.objects[i]
  let patch:RecordData
  switch(c.action){
    case 'select':return p.selected=o.id
    case 'delete':p.objects.splice(i,1);if(p.selected===key)p.selected=null;return key
    case 'duplicate':return apply(p,{action:'create',object:{...o,id:crypto.randomUUID(),name:o.name.slice(0,90)+' copy',x:o.x+16,y:o.y+16}})
    case 'reorder':{
      if(c.direction!=='forward'&&c.direction!=='backward') throw Error('Use forward or backward')
      const target=i+(c.direction==='forward'?1:-1)
      if(target<0||target>=p.objects.length) throw Error('Already at edge')
      p.objects.splice(i,1);p.objects.splice(target,0,o);return key
    }
    case 'update':patch=record(c.properties,fields.filter(k=>k!=='id'&&k!=='type'));break
    case 'move':patch={x:c.x,y:c.y};break
    case 'resize':patch={width:c.width,height:c.height};break
    case 'rename':patch={name:c.name};break
    case 'rotate':patch={rotation:c.rotation};break
    default:throw Error('Unsupported action')
  }
  if(!Object.keys(patch).length) throw Error('Empty edit')
  if(o.type==='circle'||o.type==='square'){
    if('width' in patch && !('height' in patch)) patch={...patch,height:patch.width}
    if('height' in patch && !('width' in patch)) patch={...patch,width:patch.height}
  }
  p.objects[i]=makeItem({...o,...patch})
  return key
}

export class WorkspaceEngine {
  state=blank()
  past:Project[]=[]
  future:Project[]=[]
  replace(p:Project){this.state=p;this.past=[];this.future=[]}
  execute(input:unknown):Result {
    try {
      const c=command(input)
      if(c.action==='getState') return {ok:true,state:structuredClone(this.state)}
      if(c.action==='undo'||c.action==='redo'){
        const [from,to]=c.action==='undo'?[this.past,this.future]:[this.future,this.past]
        const previous=from.pop()
        if(!previous) throw Error('Nothing to '+c.action)
        to.push(this.state);this.state=previous;return {ok:true}
      }
      const p={...this.state,objects:[...this.state.objects]}
      const ids:string[]=[]
      if(c.action==='batch'){
        if(!Array.isArray(c.commands)||!c.commands.length||c.commands.length>100) throw Error('Use 1–100 commands')
        for(const sub of c.commands){
          const key=apply(p,command(sub))
          if(key) ids.push(key)
        }
      } else {
        const key=apply(p,c)
        if(key) ids.push(key)
      }
      check(p)
      if(!['select','zoom','pan'].includes(c.action)){
        this.past.push(this.state);if(this.past.length>60)this.past.shift()
        this.future=[]
      }
      this.state=p
      return c.action==='batch'?{ok:true,ids}:{ok:true,id:ids[0]}
    } catch(e){return {ok:false,error:e instanceof Error?e.message:'Invalid command'}}
  }
}
