import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { modeEvidence } from '../src/studio/capabilities.ts';
import { canReport, readSnapshot, applyPreferences, preferencesFor, preferenceKey } from '../src/studio/accountPreferences.ts';
import { CORE_OPERATIONAL_POLICY } from '../src/studio/operations.ts';
const device_control = { enabled: false, operatingSystem:'windows',keyboardLayout:'en_us_qwerty',sessionTimeoutMinutes:10,
  permissions:{keyboardTextEntry:false,mouseNavigation:false,browserSearch:false,applicationShortcuts:false,mediaPresentation:false,multiStepWorkflows:false},
  requireAdditionalConfirmation:true,requireVerbalAuthorization:true };
const saved = { uid:'fixture-A', preferences:{intelligence_mode_id:'basic',intelligence_mode_version:'1.0.0',role_id:null,role_version:null,vin_policy_version:1,device_control},consent:null };
const read = data => readSnapshot(data,'fixture-A',()=>undefined);
test('account preferences fail closed on identity, role, mode, age of schema and control mismatches',()=>{
  assert.throws(()=>read({...saved,uid:'fixture-B'}));
  for (const patch of [{role_id:'unknown'}, {intelligence_mode_id:'unknown'}, {vin_policy_version:2},
    {device_control:{...device_control,requireAdditionalConfirmation:false}},{device_control:{...device_control,sessionTimeoutMinutes:120}},
    {device_control:{...device_control,permissions:{}}}]) {
    assert.throws(()=>read({...saved,preferences:{...saved.preferences,...patch}}));
  }
});
test('retrieval preserves local identity, role settings, profile and security boundaries',()=>{
  const local={id:'local',role:{settingsByRole:{private:'local'}},profile:{preferredName:'local'},ownership:{verified:false}};
  const {preferences}=read(saved);
  const next=applyPreferences(local,preferences);
  assert.equal(next.ownership,local.ownership); assert.equal(next.id,local.id);
  assert.equal(next.profile,local.profile); assert.equal(next.role.settingsByRole,local.role.settingsByRole);
  assert.equal(preferenceKey(preferencesFor(next)),preferenceKey(preferences));
  assert.doesNotMatch(JSON.stringify(preferencesFor(next)),/private|profile|ownership|analyticsConsent/);
});
test('analytics requires affirmative local and confirmed consent',()=>{
  for (const a of [null,'unset','granted','denied']) for (const b of [null,'unset','granted','denied']) {
    assert.equal(canReport(a,b),a==='granted'&&b==='granted');
  }
  assert.equal(read(saved).decision,'unset');
  assert.throws(()=>read({...saved,consent:{status:'granted'}}));
});
test('capability status follows the existing routing policy without opening live features',()=>{
  for (const policy of CORE_OPERATIONAL_POLICY.modeRouting) {
    const rows=modeEvidence(policy.modeId,false);
    assert.equal(rows.some(r=>r.id==='ALR'),policy.allowSmartphoneOffline);
    assert.equal(rows.some(r=>r.id==='AWI'),policy.allowSmartphoneOffline);
    assert.equal(rows.find(r=>r.id==='cloud').state,policy.allowMalvinCloud?'Backend offline':'Mode restricted');
    assert.equal(rows.find(r=>r.id==='ADC').state,'Security locked');
    assert.equal(new Set(rows.map(r=>r.id)).size,rows.length);
  }
});
const phone='../Anthony/src/intelligence/runtime.ts';
test('every engine registered in the sibling phone runtime has Studio evidence',{skip:!existsSync(phone)},()=>{
  const ids=[...readFileSync(phone,'utf8').matchAll(/this\.register\('([A-Z]+)'/g)].map(m=>m[1]);
  assert.ok(ids.length>=10);
  const rows=modeEvidence('spindle_0_2',true);
  for(const id of ids) assert.ok(rows.some(row=>row.id===id),id);
});
test('cloud readiness exits before reservation or provider calls and still authenticates',()=>{
  const src=readFileSync('supabase/functions/alex-cloud-chat/index.ts','utf8');
  const start=src.indexOf("body.action === 'configuration'");
  assert.ok(start>src.indexOf('await authenticatedUser(request)')&&start<src.indexOf('alex_reserve_my_cloud_vins'));
  const check=src.slice(start,src.indexOf('if (!Array.isArray(body.messages)'));
  assert.match(check,/return json/); assert.doesNotMatch(check,/fetch\(|\.rpc\(/);
});
