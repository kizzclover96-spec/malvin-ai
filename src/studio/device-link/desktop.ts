export const ADC_PERMISSIONS=['keyboardTextEntry','mouseNavigation','browserSearch','applicationShortcuts','mediaPresentation','multiStepWorkflows'] as const;
export type AdcPermission=typeof ADC_PERMISSIONS[number];
export type DesktopCommand={operation:'text';text:string}|{operation:'move';dx:number;dy:number}|{operation:'click';button:'left'|'right'}|{operation:'shortcut';name:'select_all'|'copy'|'paste'|'undo'}|{operation:'media';name:'play_pause'|'next'|'previous'|'mute'}|{operation:'presentation';name:'next'|'previous'|'start'|'end'}|{operation:'launch';applicationId:string}|{operation:'search';query:string};
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
export function desktopCommand(x:unknown):DesktopCommand{
 if(!obj(x))throw Error('DESKTOP_COMMAND_INVALID');const keys=Object.keys(x).sort().join();
 if(x.operation==='text'&&keys==='operation,text'&&typeof x.text==='string'&&x.text.length>0&&x.text.length<=500&&!/[\u0000-\u0008\u000b-\u001f]/.test(x.text))return {operation:'text',text:x.text};
 if(x.operation==='move'&&keys==='dx,dy,operation'&&Number.isInteger(x.dx)&&Number.isInteger(x.dy)&&Math.abs(Number(x.dx))<=100&&Math.abs(Number(x.dy))<=100)return {operation:'move',dx:Number(x.dx),dy:Number(x.dy)};
 if(x.operation==='click'&&keys==='button,operation'&&(x.button==='left'||x.button==='right'))return {operation:'click',button:x.button};
 if(x.operation==='shortcut'&&keys==='name,operation'&&(x.name==='select_all'||x.name==='copy'||x.name==='paste'||x.name==='undo'))return {operation:'shortcut',name:x.name};
 if(x.operation==='media'&&keys==='name,operation'&&(x.name==='play_pause'||x.name==='next'||x.name==='previous'||x.name==='mute'))return {operation:'media',name:x.name};
 if(x.operation==='presentation'&&keys==='name,operation'&&(x.name==='next'||x.name==='previous'||x.name==='start'||x.name==='end'))return {operation:'presentation',name:x.name};
 if(x.operation==='launch'&&keys==='applicationId,operation'&&typeof x.applicationId==='string'&&/^[a-z][a-z0-9-]{0,40}$/.test(x.applicationId))return {operation:'launch',applicationId:x.applicationId};
 if(x.operation==='search'&&keys==='operation,query'&&typeof x.query==='string'&&x.query.trim()&&x.query.length<=200&&!/[\u0000-\u001f]/.test(x.query))return {operation:'search',query:x.query};
 throw Error('DESKTOP_COMMAND_INVALID');
}
export function desktopPermission(command:DesktopCommand):AdcPermission{return command.operation==='text'?'keyboardTextEntry':command.operation==='move'||command.operation==='click'?'mouseNavigation':command.operation==='search'?'browserSearch':command.operation==='media'||command.operation==='presentation'?'mediaPresentation':'applicationShortcuts';}
export function desktopModeAllows(mode:string,command:DesktopCommand){return ['basic','spindle_0_2','spindle_0_3'].includes(mode)&&(mode!=='basic'||!['launch','search'].includes(command.operation));}
export interface DesktopReceipt {requestId:string;acknowledged:boolean;executed:boolean;physical:boolean;code:string}
export interface DesktopPort {availability():Promise<{connected:boolean;platform:string;privileged:false;capabilities:string[]}>;execute(requestId:string,command:DesktopCommand,signal:AbortSignal):Promise<DesktopReceipt>;stop():Promise<void>}
export const unavailableDesktop:DesktopPort={availability:async()=>({connected:false,platform:'unavailable',privileged:false,capabilities:[]}),execute:async()=>{throw Error('PHASE1_AUTHENTICATION_UNAVAILABLE');},stop:async()=>{}};
