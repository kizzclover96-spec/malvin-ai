import type {Result} from './workspaceCommands'

export type WorkspaceRequest =
  | {method:'workspace.open'|'workspace.getState'}
  | {method:'workspace.execute';command:unknown}

// No browser transport exists in ADC yet. Only bind inside an existing owner-scoped
// Desktop Bridge session. The transport must authorize every request, including reads.
export interface AuthorizedWorkspacePort {
  subscribeAuthorized(handler:(request:WorkspaceRequest)=>Result):()=>void
}
export function bindWorkspace(port:AuthorizedWorkspacePort,open:()=>void,run:(input:unknown)=>Result){
  return port.subscribeAuthorized(request=>{
    switch(request.method){
      case 'workspace.open':open();return {ok:true}
      case 'workspace.getState':return run({action:'getState'})
      case 'workspace.execute':return run(request.command)
      default:return {ok:false,error:'Unsupported workspace operation'}
    }
  })
}
