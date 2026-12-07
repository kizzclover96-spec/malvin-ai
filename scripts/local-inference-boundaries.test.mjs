import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// Real cloud handler; synthetic authenticated identity and denied database boundary.
// This does not claim cryptographic Firebase or live Supabase integration.
let handler, providerRequests = 0, reservations = 0;
const policy = { policy_version: 1, base_vins: 1, input_vins_per_1k: 0, output_vins_per_1k: 0 };
const select = {select(){return this;},eq(){return this;},order(){return this;},limit(){return this;},async maybeSingle(){return {data:policy,error:null};}};
globalThis.inferenceBoundaryFixture = {
  authenticatedUser: async () => ({id:'synthetic-mode-02-account'}),
  clientsForRequest: async () => ({admin:{from:()=>select,rpc:async()=>({data:{ok:true},error:null})},user:{rpc:async(name,args)=>{
    assert.equal(name,'alex_reserve_my_cloud_vins');
    assert.deepEqual(Object.keys(args).sort(),['p_estimated_vins','p_request_id']);
    reservations++; return {data:null,error:{code:'42501',message:'connected_mode_required'}};
  }}}),
};
globalThis.Deno={serve:fn=>{handler=fn;},env:{get:name=>name==='GEMINI_API_KEY'?'synthetic-unused-key':undefined}};
const hooks=registerHooks({resolve(specifier,context,next){
  if(specifier==='../_shared/rpc.ts') return {url:'data:text/javascript,'+encodeURIComponent('export const {authenticatedUser,clientsForRequest}=globalThis.inferenceBoundaryFixture;'),shortCircuit:true};
  if(specifier.startsWith('npm:@supabase/supabase-js')) return {url:'data:text/javascript,'+encodeURIComponent('export function createClient(){throw Error("No database connection in this handler boundary fixture")}'),shortCircuit:true};
  return next(specifier,context);
}});
await import('../supabase/functions/alex-cloud-chat/index.ts');hooks.deregister();

test('Actual cloud handler never calls a provider after authoritative reservation denial, regardless of client mode claims',async()=>{
  const savedFetch=globalThis.fetch;
  globalThis.fetch=async()=>{providerRequests++;throw Error('Provider must not be invoked');};
  try {
    for(const modeId of ['spindle_0_2','spindle_0_3']){
      const response=await handler(new Request('https://example.invalid/functions/v1/alex-cloud-chat',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({requestId:crypto.randomUUID(),modeId,assistant:{intelligenceModeId:modeId},messages:[{role:'user',text:'Synthetic unauthorized request'}]})}));
      assert.equal(response.status,402);assert.equal((await response.json()).code,'CLOUD_ALLOWANCE_EXHAUSTED');
    }
    assert.equal(reservations,2);assert.equal(providerRequests,0);
  } finally {globalThis.fetch=savedFetch;}
});
