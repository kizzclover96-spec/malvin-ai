import test from 'node:test'
import assert from 'node:assert/strict'
import {WorkspaceEngine,parseProject,types} from './workspaceCommands.ts'
import {bindWorkspace} from './workspaceBridge.ts'

test('all tools, stable IDs and round trip',()=>{
  const e=new WorkspaceEngine()
  for(const type of types){
    const r=e.execute({action:'create',object:{type,...(type==='path'?{points:[{x:0,y:0},{x:1,y:1}]}:{})}})
    assert.ok(r.ok && r.id)
  }
  assert.equal(new Set(e.state.objects.map(o=>o.id)).size,9)
  assert.deepEqual(parseProject(JSON.stringify(e.state)),e.state)
  const copy=e.execute({action:'getState'}).state
  copy.objects.length=0
  assert.equal(e.state.objects.length,9)
})
test('batch commits once and rolls back fully on failure',()=>{
  const e=new WorkspaceEngine()
  const create={action:'create',object:{type:'rectangle',id:'box'}}
  for(const invalid of [create,{action:'delete',id:'missing'},{action:'clear',extra:true},{action:'undo'},{action:'run'}]){
    assert.equal(e.execute({action:'batch',commands:[create,invalid]}).ok,false)
    assert.equal(e.state.objects.length,0)
    assert.equal(e.past.length,0)
  }
  const ops=[create,{action:'move',id:'box',x:200,y:40},{action:'resize',id:'box',width:200,height:140},
    {action:'rotate',id:'box',rotation:20},{action:'rename',id:'box',name:'Test'},{action:'update',id:'box',properties:{opacity:.4}}]
  assert.ok(e.execute({action:'batch',commands:ops}).ok)
  assert.equal(e.past.length,1)
  e.execute({action:'undo'});assert.equal(e.state.objects.length,0)
  e.execute({action:'redo'})
  const o=e.state.objects[0]
  assert.deepEqual([o.x,o.y,o.width,o.height,o.rotation,o.name,o.opacity],[200,40,200,140,20,'Test',.4])
})
test('invalid input and hostile projects fail before rendering',()=>{
  const e=new WorkspaceEngine()
  for(const object of [{type:'script'},{type:'path'},{type:'circle',width:1,height:2},{type:'line',x:Infinity},{type:'rectangle',onload:'x'},
    {type:'text',fill:'url(https://example.invalid)'},{type:'square',opacity:-1},{type:'triangle',id:'bad id'}]){
    assert.equal(e.execute({action:'create',object}).ok,false)
    assert.throws(()=>parseProject(JSON.stringify({...e.state,objects:[{id:'one',...object}]})))
  }
  assert.throws(()=>parseProject('{"version":1,"objects":null}'))
})
test('layer and viewport commands',()=>{
  const e=new WorkspaceEngine()
  const doIt=c=>{const r=e.execute(c);assert.ok(r.ok);return r.id}
  const id=doIt({action:'create',object:{type:'circle'}})
  const copy=doIt({action:'duplicate',id})
  doIt({action:'reorder',id,direction:'forward'})
  assert.equal(e.state.objects[0].id,copy)
  doIt({action:'select',id});doIt({action:'delete',id})
  assert.equal(e.state.selected,null)
  doIt({action:'clear'})
  doIt({action:'setGrid',enabled:false});doIt({action:'setBackground',color:'#112233'})
  doIt({action:'pan',x:12,y:32});doIt({action:'zoom',zoom:2})
  assert.deepEqual(e.state,{version:1,objects:[],selected:null,grid:false,background:'#112233',pan:{x:12,y:32},zoom:2})
})
test('isolated adapter contract routes only Workspace operations',()=>{
  const e=new WorkspaceEngine()
  let handler,opened=false
  const stop=bindWorkspace({subscribeAuthorized(fn){handler=fn;return ()=>{handler=null}}},()=>{opened=true},c=>e.execute(c))
  handler({method:'workspace.open'});assert.ok(opened)
  assert.equal(handler({method:'desktop.click'}).ok,false)
  assert.ok(handler({method:'workspace.execute',command:{action:'create',object:{type:'text'}}}).ok)
  assert.equal(handler({method:'workspace.getState'}).state.objects.length,1)
  stop();assert.equal(handler,null)
})
