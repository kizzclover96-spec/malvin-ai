import {parseProject, WorkspaceEngine} from './workspaceCommands'
export function restore(key:string) {
  const engine=new WorkspaceEngine()
  try {
    const saved=localStorage.getItem(key)
    if(saved!==null)engine.replace(parseProject(saved))
    return {engine,blocked:false}
  } catch {return {engine,blocked:true}}
}
export function download(data:string,format:'json'|'svg'){
  const url=URL.createObjectURL(new Blob([data],{type:format==='svg'?'image/svg+xml':'application/json'}))
  const link=document.createElement('a')
  link.download='Ale-X-Workspace.'+format
  link.href=url
  link.click()
  setTimeout(()=>URL.revokeObjectURL(url),5000)
}
export function exportSvg(canvas:SVGSVGElement){
  const svg=canvas.cloneNode(true) as SVGSVGElement
  svg.querySelectorAll('[data-ui]').forEach(n=>n.remove())
  svg.removeAttribute('class')
  svg.setAttribute('width',String(canvas.clientWidth))
  svg.setAttribute('height',String(canvas.clientHeight))
  svg.style.cursor=''
  download(new XMLSerializer().serializeToString(svg),'svg')
}
export function newton(){
  const mass=5, force=20
  const label=(id:string,text:string,x:number,y:number,width:number,fontSize:number,fill='#edf2ff')=>
    ({id,name:text,type:'text',x,y,text,fontSize,fill,width,height:fontSize+10})
  return {action:'batch',commands:[{action:'clear'},...[
    label('heading',"Newton’s Second Law",50,38,450,32),
    {type:'rectangle',name:'Mass',id:'mass',x:52,y:142,width:155,height:104,fill:'#3657bb'},
    label('mass-label',mass+' kg',100,174,90,26),
    {type:'arrow',name:'Applied force',id:'force',x:210,y:194,width:212,height:.1,stroke:'#ffb971',strokeWidth:5},
    label('force-label',force+' N',277,138,100,24,'#ffb971'),
    label('formula','F = m × a',52,300,175,27),
    label('acceleration','a = '+force+' ÷ '+mass+' = '+force/mass+' m/s²',242,300,295,25,'#57d9bf'),
  ].map(object=>({action:'create',object})),{action:'select',id:null}]}
}
