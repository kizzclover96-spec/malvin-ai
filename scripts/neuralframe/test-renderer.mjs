import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const module=await WebAssembly.compile(readFileSync('.local/neuralframe/renderer.wasm'))
const instance=await WebAssembly.instantiate(module,{})
const c=instance.exports
c.__wasm_call_ctors?.()
let assertions=0
const check=(actual,expected)=>{assert.equal(actual,expected);assertions++}
const step=(from,to)=>{for(let t=from;t<=to;t+=33)c.tick(t)}
const colors=()=>Array.from({length:16},(_,i)=>c.pixel(i))
c.reset(16,0,100);step(0,1000);check(c.mode(),8)
let rgb=colors();assert(rgb.some(p=>(p>>16)>0)&&rgb.every(p=>(p&65535)===0));assertions++
step(1033,2600);rgb=colors();assert(rgb.some(p=>(p&255)>0));assertions++
step(2633,4400);assert(colors().some(p=>(p>>8&255)>0));assertions++
step(4433,6000);assert(colors().some(p=>(p>>16)>0&&(p&255)>0));assertions++
step(6033,7200);assert(colors().some(p=>(p>>16)>0&&(p&255)>0));assertions++
step(7233,8000);check(c.mode(),9)
c.flag(0,1);step(8033,9000);check(c.mode(),10)
c.flag(1,1);c.tick(9033);check(c.mode(),4)
c.flag(2,1);c.tick(9066);check(c.mode(),3)
c.flag(4,1);c.tick(9099);check(c.mode(),1)
c.event(0,9100);c.flag(2,0);c.flag(4,0);c.tick(9132);check(c.mode(),20)
step(9165,14000);check(c.mode(),4) // Expired installation confirmation cannot reappear.
c.flag(1,0);c.flag(3,1);c.tick(14033);check(c.mode(),5)
c.flag(3,0);c.flag(12,1);c.tick(14066);check(c.mode(),6)
c.flag(12,2);c.tick(14099);check(c.mode(),6)
c.flag(12,3);c.tick(14132);check(c.mode(),6)
c.flag(12,0);c.flag(6,1);c.tick(14165);check(c.mode(),7)
c.flag(6,0);c.flag(7,1);c.flag(9,1);c.tick(14198);check(c.mode(),2)
c.flag(9,0);c.preference(0,0);step(14231,15000);check(colors().some(Boolean),false)
c.flag(4,1);step(15033,16000);check(colors().some(Boolean),true)
c.flag(4,0);c.preference(0,1);c.preference(1,1);step(16033,17000);check(c.mode(),12);check(colors().some(Boolean),false)
c.preference(1,0);step(17033,90000);check(c.mode(),11)
c.preference(2,1);step(90033,92000);const staticPixels=colors();check(new Set(staticPixels).size,1)
check(c.preference(8,.2),0);check(c.preference(9,3),0)
c.reset(68,0,100);c.flag(4,1);step(0,6000);assert(c.current()<=100.001);assertions++
c.reset(200,0,100);check(c.ready(),0);c.tick(33)
c.reset(16,0,100);step(0,1030);const down=colors();c.reset(16,1,100);step(0,1030);check(JSON.stringify(colors()),JSON.stringify(down.reverse()))
c.reset(16,0,100);c.tick(0);check(c.tick(1),0)
c.flag(0,1);step(33,70000);check(c.mode(),11)
c.flag(1,1);const normal=c.normal();step(70033,71000);check(c.normal(),normal)
c.flag(1,0);c.preference(6,0);c.preference(7,5);c.preference(5,0);step(71033,75000);const noBio=JSON.stringify(colors());step(75033,78000);check(JSON.stringify(colors()),noBio)
c.preference(5,1);c.flag(10,1);c.flag(11,60);step(78033,79000);const heartbeat=JSON.stringify(colors());step(79033,79400);assert.notEqual(JSON.stringify(colors()),heartbeat);assertions++
c.flag(10,0);step(79433,82000);const invalidBio=JSON.stringify(colors());step(82033,84000);check(JSON.stringify(colors()),invalidBio)
c.event(8,84000);c.tick(84033);check(c.mode(),11) // Optional posture feedback is off.
c.preference(10,1);c.event(8,84100);c.tick(84133);check(c.mode(),28)
c.flag(2,1);c.tick(84166);check(c.mode(),3)
c.event(11,84200);c.tick(84233);check(c.mode(),31)
c.flag(4,1);c.tick(84266);check(c.mode(),1)
c.flag(4,0);step(84300,88000);check(c.mode(),3)
c.flag(2,0);c.event(1,88000);c.tick(88033);check(c.mode(),21)
step(88066,91000);check(c.mode(),11)
c.reset(0,0,100);check(c.ready(),0)
c.reset(16,0,100);c.flag(0,1);step(0,70000);c.event(2,70000);c.tick(70033);check(c.mode(),22)
c.event(3,73000);c.tick(73033);check(c.mode(),23)
c.event(4,76000);c.tick(76033);check(c.mode(),24)
c.event(5,79000);c.tick(79033);check(c.mode(),25)
c.event(6,82000);c.tick(82033);check(c.mode(),26)
c.event(7,85000);c.tick(85033);check(c.mode(),27)
c.flag(7,1);c.flag(8,1);c.tick(90000);check(c.mode(),35)
assert(c.current()<=100.001);assertions++
console.log(assertions+' native C++ renderer checks passed')
