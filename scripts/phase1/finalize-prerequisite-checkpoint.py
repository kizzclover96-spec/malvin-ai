"""Capture source and measured evidence only; never includes operator credentials or manufacturing inputs."""
from pathlib import Path
import hashlib,json,re,subprocess,zipfile
studio=Path(__file__).resolve().parents[2];e=studio/'.local/system-eval/phase1-prerequisites-20261211';fw=Path('C:/Users/kizzc/AleX_NeuralSpine_v9_0');phone=Path('C:/Users/kizzc/Anthony')
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
previous=studio/'.local/system-eval/phase1-completion-20261211/phase1-completion-source-checkpoint.zip'
assert sha(previous)=='8c2f0e8bec44b9de4cbd27af167382c7b2385338e6f7aea6b6e81cfb4caed0a0'
result=json.loads((e/'build-03/security-candidate-result.json').read_text());assert result['compiled'] and result['finalPrerequisiteRefresh'] and not result['livePrivilegedOperations']
assert sha(e/'build-03/AleX_NeuralSpine_v9_0.ino.bin')==result['appSha256']
for name,digest in result['factoryInputsPreserved'].items():assert sha(fw/name)==digest
for name,digest in result['nativeSources'].items():assert sha(fw/name)==digest,(name,'Root and final compiled candidate diverged')
assert not (fw/'Phase1FactoryAnchors.h').exists() and not (fw/'Phase1PhysicalInputConfig.h').exists()
assert 'constexpr bool PHASE1_LIVE_APPLICATION_ACTIVATION=false;' in (fw/'Phase1SecureBle.cpp').read_text()
log=(e/'authority-final-tests.log').read_text(encoding='utf-8');assert 'tests 12' in log and 'pass 12' in log and 'fail 0' in log
assert 'NATIVE_PREREQUISITE_CHECKS=32' in (e/'native/native-test.log').read_text() and 'FAIL' not in (e/'native/native-test.log').read_text()
assert 'OK (4 tests)' in (e/'android-guards.log').read_text() and 'BUILD SUCCESSFUL' in (e/'android-final-build.log').read_text()
assert json.loads((e/'authority-type-result.json').read_text())['exitCode']==0
files={}
for f in (studio/'scripts/phase1').rglob('*'):
 if f.is_file() and '__pycache__' not in f.parts:files['studio/'+f.relative_to(studio).as_posix()]=f
files['studio/ALEX_PHASE_1_COMPLETION_REPORT.md']=studio/'ALEX_PHASE_1_COMPLETION_REPORT.md'
for f in fw.glob('Phase1*'):
 if f.is_file():files['firmware/'+f.name]=f
files['firmware/crypto/Phase1Tls13.c']=fw/'crypto/Phase1Tls13.c'
for name in ('Phase1TlsSession.java','Phase1GattTransport.java','Phase1InstallationApproval.java'):
 path=Path('android/app/src/main/java/com/malvin/anthonyconsole')/name;files['phone/'+path.as_posix()]=phone/path
path=Path('android/app/src/androidTest/java/com/malvin/anthonyconsole/Phase1PrerequisiteCarrierTest.java');files['phone/'+path.as_posix()]=phone/path
for name,f in files.items():
 content=f.read_text(encoding='utf-8')
 assert not re.search(r'(?m)^-----BEGIN (?:EC |RSA |ENCRYPTED )?PRIVATE KEY-----\s*$',content),name
 assert all(line==line.rstrip() for line in content.splitlines()),'Trailing whitespace: '+name
for repo in (studio,phone,fw):subprocess.run(['git','-C',str(repo),'diff','--check'],check=True,capture_output=True)
checkpoint=e/'source-final-checkpoint.zip'
with zipfile.ZipFile(checkpoint,'x',zipfile.ZIP_DEFLATED) as z:
 for name,f in sorted(files.items()):z.write(f,name)
audit={'date':'2026-12-11','status':'software prerequisite checkpoint; live activation disabled; physical integration not ready','newChecks':{'authorityUnit':11,'authorityHttpAndManufacturing':1,'nativeCpp':32,'nativeAndroidGuards':4,'total':48},'firmware':result,'androidBuild':True,'denoCheck':True,'gitDiffChecks':True,'precedingSourceCheckpointPreserved':sha(previous),'checkpoint':{'path':str(checkpoint),'sha256':sha(checkpoint),'files':len(files)},'sourceFiles':{name:sha(f) for name,f in sorted(files.items())},'physicalActionsPerformed':False,'productionDeployment':False,'operatorSecretsIncluded':False}
(e/'final-audit.json').write_text(json.dumps(audit,indent=2)+'\n');print(json.dumps({key:audit[key] for key in ('status','newChecks','checkpoint')},indent=2))
