import {useRef,useState,type RefObject,type PointerEvent} from 'react'
import {makeItem,type Command,type Item,type Point,type Project,type Shape} from './workspaceCommands'

export type Tool=Shape|'select'|'move'|'eraser'|'pan'
type Drag={start:Point; pointer:number; mode:Tool|'resize'; original?:Item; path:Point[]; project:Project}
const round=(n:number)=>Math.round(n*10)/10
function shape(o:Item){
  const {width:w,height:h}=o
  switch(o.type){
    case 'circle':case 'ellipse':return <ellipse cx={w/2} cy={h/2} rx={w/2} ry={h/2}/>
    case 'triangle':return <polygon points={[w/2,0,w,h,0,h].join(' ')}/>
    case 'path':return <polyline fill="none" points={o.points.map(p=>p.x*w+','+p.y*h).join(' ')}/>
    case 'text':return <text fontFamily="Arial, sans-serif" fontSize={o.fontSize} y={h/2} dominantBaseline="central"
      textLength={o.text.length*o.fontSize*.53>w?w:undefined} lengthAdjust="spacingAndGlyphs" xmlSpace="preserve">{o.text}</text>
    case 'line':case 'arrow':{
      const dx=o.flipX?-w:w,dy=o.flipY?-h:h,l=Math.hypot(w,h),a=Math.min(l*.4,9+o.strokeWidth*2)
      return <g transform={'translate('+(o.flipX?w:0)+' '+(o.flipY?h:0)+') rotate('+Math.atan2(dy,dx)*180/Math.PI+')'}>
        <line x2={l}/>{o.type==='arrow'&&<polygon fill={o.stroke} points={[l,0,l-a,-a*.5,l-a,a*.5].join(' ')}/>}
      </g>
    }
    default:return <rect width={w} height={h}/>
  }
}
function draw(d:Drag,end:Point):Item {
  const x=d.start.x,y=d.start.y,dx=end.x-x,dy=end.y-y
  if(d.original){
    const o=d.original
    if(d.mode==='resize')return {...o,width:Math.max(1,o.width+dx),height:['square','circle'].includes(o.type)?Math.max(1,o.width+dx):Math.max(1,o.height+dy)}
    return {...o,x:round(o.x+dx),y:round(o.y+dy)}
  }
  const type=d.mode as Shape
  const obj=makeItem({type,x,y,...(type==='path'?{points:[{x:0,y:0},{x:1,y:1}]}:{})})
  if(type==='path'){
    const xs=d.path.map(p=>p.x),ys=d.path.map(p=>p.y)
    obj.x=Math.min(...xs);obj.y=Math.min(...ys)
    obj.width=Math.max(1,Math.max(...xs)-obj.x);obj.height=Math.max(1,Math.max(...ys)-obj.y)
    obj.points=d.path.map(p=>({x:(p.x-obj.x)/obj.width,y:(p.y-obj.y)/obj.height}))
    if(obj.points.length===1)obj.points.push(obj.points[0])
    return obj
  }
  if(Math.abs(dx)+Math.abs(dy)<4)return obj
  const locked=type==='circle'||type==='square'
  obj.width=Math.max(.1,Math.abs(dx),locked?Math.abs(dy):0)
  obj.height=locked?obj.width:Math.max(.1,Math.abs(dy))
  obj.x=dx<0?x-obj.width:x;obj.y=dy<0?y-obj.height:y
  obj.flipX=dx<0;obj.flipY=dy<0
  return obj
}
export function WorkspaceCanvas({project:p,tool,snap,run,done,canvas}:{
  project:Project;tool:Tool;snap:boolean;run:(c:Command)=>void;done:()=>void;canvas:RefObject<SVGSVGElement|null>
}){
  const drag=useRef<Drag|null>(null)
  const [preview,setPreview]=useState<Item|null>(null)
  const [offset,setOffset]=useState<Point|null>(null)
  const pan=offset??p.pan,z=p.zoom
  const objects=preview?p.objects.some(o=>o.id===preview.id)?p.objects.map(o=>o.id===preview.id?preview:o):[...p.objects,preview]:p.objects
  const selected=preview??objects.find(o=>o.id===p.selected)
  function pos(e:PointerEvent<SVGSVGElement>){
    const b=e.currentTarget.getBoundingClientRect()
    const coord=(n:number)=>Math.max(-100000,Math.min(100000,snap&&tool!=='pan'&&tool!=='path'?Math.round(n/24)*24:round(n)))
    return {x:coord((e.clientX-b.left-p.pan.x)/z),y:coord((e.clientY-b.top-p.pan.y)/z)}
  }
  function start(e:PointerEvent<SVGSVGElement>){
    if(drag.current||e.button!==0)return
    const target=e.target as Element
    const key=target.closest('[data-object]')?.getAttribute('data-object')
    const hit=p.objects.find(o=>o.id===key)
    if(tool==='eraser'){if(hit)run({action:'delete',id:key});return}
    const edit=tool==='select'||tool==='move'
    if(edit&&!hit){run({action:'select',id:null});return}
    if(edit&&hit&&hit.id!==p.selected)run({action:'select',id:hit.id})
    const point=pos(e)
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current={start:point,pointer:e.pointerId,mode:edit&&target.hasAttribute('data-resize')?'resize':edit?'move':tool,
      original:edit?hit:undefined,path:[point],project:p}
  }
  function cancel(){drag.current=null;setPreview(null);setOffset(null)}
  function motion(e:PointerEvent<SVGSVGElement>,finish=false){
    const d=drag.current
    if(!d||e.pointerId!==d.pointer)return
    if(d.project.objects.length!==p.objects.length||d.original&&!p.objects.includes(d.original))return cancel()
    const end=pos(e)
    if(d.mode==='pan'){
      const delta={x:p.pan.x+(end.x-d.start.x)*z,y:p.pan.y+(end.y-d.start.y)*z}
      if(!finish)return setOffset(delta)
      run({action:'pan',...delta})
    }else{
      if(d.mode==='path'&&d.path.length<3000)d.path.push(end)
      const o=draw(d,end)
      if(!finish)return setPreview(o)
      if(!d.original){run({action:'create',object:o});done()}
      else if(d.start.x!==end.x||d.start.y!==end.y){
        run(d.mode==='resize'?{action:'resize',id:o.id,width:o.width,height:o.height}:{action:'move',id:o.id,x:o.x,y:o.y})
      }
    }
    cancel()
  }
  return <svg ref={canvas} aria-label="Workspace canvas" className="aw-canvas" style={{background:p.background,cursor:tool==='pan'?'grab':tool==='select'?'default':tool==='move'?'move':'crosshair'}}
      onPointerDown={start} onPointerMove={e=>motion(e)} onPointerUp={e=>motion(e,true)} onLostPointerCapture={cancel} onPointerCancel={cancel}>
    {p.grid&&<g data-ui=""><defs><pattern id="aw-dots" x={pan.x} y={pan.y} width={24*z} height={24*z} patternUnits="userSpaceOnUse">
      <circle cx={1} cy={1} r={Math.min(1,z*2)} fill="#8794ab" opacity=".38"/></pattern></defs>
      <rect width="100%" height="100%" fill="url(#aw-dots)"/></g>}
    <g transform={'translate('+pan.x+' '+pan.y+') scale('+z+')'}>
      {objects.map(o=><g key={o.id} data-object={o.id} transform={'translate('+o.x+' '+o.y+') rotate('+o.rotation+' '+o.width/2+' '+o.height/2+')'}
        fill={o.fill} stroke={o.stroke} strokeWidth={o.strokeWidth} opacity={o.opacity} strokeLinejoin="round" strokeLinecap="round">
        {shape(o)}
        {['line','arrow','path','text'].includes(o.type)&&<g data-ui="" stroke="transparent" fill="transparent" strokeWidth={Math.max(o.strokeWidth,12/z)}>
          {o.type==='text'?<rect width={o.width} height={o.height}/>:shape(o)}</g>}
      </g>)}
      {selected&&<g data-ui="" data-object={selected.id} transform={'translate('+selected.x+' '+selected.y+')'}>
        <rect width={selected.width} height={selected.height} transform={'rotate('+selected.rotation+' '+selected.width/2+' '+selected.height/2+')'}
          fill="none" stroke="#90b9ff" strokeWidth={1.6/z} strokeDasharray={5/z+' '+3/z} pointerEvents="none"/>
        {selected.rotation===0&&<rect data-resize="" x={selected.width-5/z} y={selected.height-5/z} width={10/z} height={10/z}
          fill="#ffffff" stroke="#477cf3" strokeWidth={2/z} style={{cursor:'nwse-resize'}}/>}
      </g>}
    </g>
  </svg>
}
