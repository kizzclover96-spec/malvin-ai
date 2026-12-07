// Reuse the unchanged MSS transaction and append three focused runtime checks.
// Only the explicitly named local container is accessible; no production URL.
import {readFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
const source=await readFile('supabase/tests/mss_hardening.sql','utf8');
const ending=/select \* from finish\(\);\s*rollback;\s*$/;
if(!ending.test(source))throw Error('MSS fixture ending changed; inspect before running');
const additional=`
-- Preserve the valid advanced security fixture, but save ordinary mode 0.02.
insert into public.alex_user_configs(user_id,intelligence_mode_id,intelligence_mode_version)
values('mss-totp-runtime-fixture','spindle_0_2','1.0.0')
on conflict(user_id) do update set intelligence_mode_id='spindle_0_2';
select set_config('request.jwt.claim.sub','mss-totp-runtime-fixture',true);
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claims',jsonb_build_object('sub','mss-totp-runtime-fixture','role','authenticated','iss','https://securetoken.google.com/malvin-df21d','auth_time',1700000001,'email_verified',true,'firebase',jsonb_build_object('sign_in_provider','password'))::text,true);
set local role authenticated;
select is(public.mss_resolve_session()->>'sessionId','00000000-0000-4000-8000-000000000201','cloud isolation fixture resolves the existing correctly bound MSS session');
select ok((public.mss_authorize_mode('spindle_0_3','00000000-0000-4000-8000-000000000201','ongoing')->>'authorized')::boolean,'advanced security clearance is genuinely valid before mode isolation test');
select throws_ok($$select public.alex_reserve_my_cloud_vins('00000000-0000-4000-8000-000000000250',10)$$,'42501','connected_mode_required','saved Spindle 0.02 cannot reserve remote AI even with advanced security clearance');
reset role;
select * from finish();
rollback;
`;
const sql='set search_path=public,extensions;\n'+source.replace(ending,()=>additional);
const docker=process.env.MALVIN_DOCKER || 'C:/Users/kizzc/AppData/Local/Programs/DockerDesktop/resources/bin/docker.exe';
const result=spawnSync(docker,['exec','-i','malvin-db-final','psql','-X','-v','ON_ERROR_STOP=1','-U','postgres','-d','postgres','-At'],{input:sql,encoding:'utf8',timeout:60000,maxBuffer:2e6});
const out=result.stdout||'';
const count=out.split(/\r?\n/).filter(x=>/^ok \d+\b/.test(x)).length;
if(result.status!==0||/^not ok/m.test(out)||count!==86||!/^1\.\.86$/m.test(out)||!/^ROLLBACK$/m.test(out)){
  console.error(out);console.error(result.stderr);throw Error('Extended local MSS mode-isolation regression failed');
}
console.log('PASS 86/86 SQL assertions: unchanged MSS 83 plus three mode-isolation checks, authenticated role, final rollback observed.');
