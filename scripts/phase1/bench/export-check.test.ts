import { checkExport } from './export-check.ts';
const device='a'.repeat(32), uid='synthetic-owner', digest='c'.repeat(64), now=1800000000000;
function fixture(){
  return {
    entry:{device,owner:'b'.repeat(32),firebaseUid:uid,revoked:false},
    state:{active:true,receiptDigest:'e'.repeat(64),revoked:false},
    receipt:{completed_at:new Date(now-1).toISOString(),user_id:uid,package_sha256:digest,
      assistant_id:'assistant',mode_id:'basic',policy_version:1,status:'completed'},
    registry:{user_id:uid,assistant_id:'assistant',status:'active'},
    policy:{enabled:true,mode_id:'basic',policy_version:1}
  };
}
type Fixture=ReturnType<typeof fixture>;
function check(f:Fixture){
  return checkExport(device,uid,digest,[f.entry],{version:1,floor:now-50,devices:{[device]:f.state}},
    f.receipt,f.registry,f.policy,now);
}
Deno.test('Matching reviewed owner, committed device, fresh official export',()=>{
  const ok=check(fixture());
  if(ok.sha256!==digest||ok.device!==device||ok.assistantId!=='assistant')throw Error('Incorrect scope');
});
const mutations:Record<string,(f:Fixture)=>void>={
  owner:f=>f.entry.firebaseUid+='x',revoked:f=>f.state.revoked=true, inactive:f=>f.state.active=false,
  missingReceipt:f=>f.state.receiptDigest='', device:f=>f.entry.device+='x',
  stale:f=>f.receipt.completed_at=new Date(now-120000).toISOString(),
  future:f=>f.receipt.completed_at=new Date(now+1).toISOString(), time:f=>f.receipt.completed_at='',
  digest:f=>f.receipt.package_sha256+='x', foreign:f=>f.receipt.user_id+='x',
  pending:f=>f.receipt.status='authorized', archived:f=>f.registry.status='archived',
  wrongAssistant:f=>f.registry.assistant_id+='x', wrongRegistry:f=>f.registry.user_id+='x',
  disabled:f=>f.policy.enabled=false, policy:f=>f.policy.policy_version++, mode:f=>f.policy.mode_id='spindle_0_3'
};
for(const [name,mutate] of Object.entries(mutations))Deno.test('Reject '+name,()=>{
  const f=fixture();mutate(f);
  try{check(f);}catch{return;}
  throw Error('Accepted unconfirmed export');
});
