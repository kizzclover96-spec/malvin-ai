// Validation only: fixed local Docker target; transactional existing SQL suites.
import {readFile,readdir,mkdir,writeFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
const report={schemaVersion:1,scope:'Local SQL regression and Edge type checks only, no deployment or live Firebase authentication',generatedAt:new Date().toISOString(),sql:[],edge:[]};
const docker=process.env.MALVIN_DOCKER||'C:/Users/kizzc/AppData/Local/Programs/DockerDesktop/resources/bin/docker.exe';
const deno=process.env.MALVIN_DENO||'C:/Users/kizzc/AppData/Local/Microsoft/WinGet/Packages/DenoLand.Deno_Microsoft.Winget.Source_8wekyb3d8bbwe/deno.exe';
try{
  for(const [file,expected] of [['admin_step_up.sql',18],['mss_hardening.sql',83],['account_isolation.sql',64]]){
    const source=await readFile('supabase/tests/'+file,'utf8');if(!/rollback;\s*$/i.test(source))throw Error('SQL fixture lost rollback');
    const result=spawnSync(docker,['exec','-i','malvin-db-final','psql','-X','-v','ON_ERROR_STOP=1','-U','postgres','-d','postgres','-At'],{input:'set search_path=public,extensions;\n'+source,encoding:'utf8',timeout:60000,maxBuffer:2e6});
    const out=result.stdout||'',passed=out.split(/\r?\n/).filter(l=>/^ok \d+\b/.test(l)).length;
    const ok=result.status===0&&!/^not ok/m.test(out)&&passed===expected&&new RegExp('^1\\.\\.'+expected+'$','m').test(out)&&/^ROLLBACK$/m.test(out);
    report.sql.push({file,expected,passed,exitCode:result.status,rollback:/^ROLLBACK$/m.test(out),ok});
    if(!ok){console.error(result.error?.code??result.stderr);console.error(out);throw Error('SQL regression failed: '+file);}console.log(`PASS ${file}: ${passed}/${expected}, rollback observed`);
  }
  const inspection=spawnSync(docker,['exec','-i','malvin-db-final','psql','-X','-v','ON_ERROR_STOP=1','-U','postgres','-d','postgres','-At'],{input:"select jsonb_build_object('publicTables',(select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r'),'rlsTables',(select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relrowsecurity),'remainingSyntheticAccounts',(select count(*) from public.malvin_accounts where firebase_uid like '%fixture%' or firebase_uid like 'firebase:acct-%' or firebase_uid like 'synthetic-%'),'availableMavMethods',(select count(*) from public.mav_verification_methods where approved or availability_status='available'));",encoding:'utf8',timeout:15000,maxBuffer:100000});
  if(inspection.status!==0)throw Error('Local post-regression inspection failed');
  report.postChecks=JSON.parse(inspection.stdout.trim());
  if(report.postChecks.publicTables!==32||report.postChecks.rlsTables!==32||report.postChecks.remainingSyntheticAccounts!==0||report.postChecks.availableMavMethods!==0)throw Error('Local invariant check failed');
  console.log('PASS 32/32 RLS, zero synthetic accounts, no enabled MAV methods');
  const dirs=(await readdir('supabase/functions',{withFileTypes:true})).filter(d=>d.isDirectory()&&!d.name.startsWith('_'));
  if(dirs.length!==10)throw Error('Expected ten Edge entry points; inspect inventory');
  for(const d of dirs){const file=path.join('supabase/functions',d.name,'index.ts');const result=spawnSync(deno,['check','--no-lock','--node-modules-dir=none',file],{encoding:'utf8',timeout:60000,maxBuffer:2e6});
    report.edge.push({function:d.name,exitCode:result.status,ok:result.status===0});if(result.status!==0){console.error(result.error?.code??result.stderr);throw Error('Edge type check failed: '+d.name);}console.log('PASS Deno '+d.name);}
  report.passed=true;
}catch(error){report.passed=false;report.failure=error.message;process.exitCode=1;console.error(error.message);}
finally{await mkdir('docs/benchmarks',{recursive:true});await writeFile('docs/benchmarks/milestone-8-backend-checks.json',JSON.stringify(report,null,2)+'\n');}
