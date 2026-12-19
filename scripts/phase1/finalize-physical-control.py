"""Capture the GPIO47 software checkpoint without credentials or physical provisioning."""
from pathlib import Path
import hashlib,json,re,subprocess,zipfile
studio=Path(__file__).resolve().parents[2];fw=Path('C:/Users/kizzc/AleX_NeuralSpine_v9_0');e=studio/'.local/system-eval/phase1-gpio47-20261212';build=studio/'.local/system-eval/phase1-prerequisites-20261211/build-03';sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
previous={'.local/system-eval/phase1-completion-20261211/phase1-completion-source-checkpoint.zip':'8c2f0e8bec44b9de4cbd27af167382c7b2385338e6f7aea6b6e81cfb4caed0a0','.local/system-eval/phase1-prerequisites-20261211/source-final-checkpoint.zip':'7a73e9e753fc07afbf5389a34b353422ccb58f8bdd9d21bd105663d53f2bf189'}
for name,digest in previous.items():assert sha(studio/name)==digest
result=json.loads((build/'security-candidate-result.json').read_text());assert result['compiled'] and result['physicalConfirmation']['gpio']==47 and not result['livePrivilegedOperations']
for name,digest in result['factoryInputsPreserved'].items():assert sha(fw/name)==digest
for name,digest in result['nativeSources'].items():assert sha(fw/name)==digest,(name,'Root and final candidate diverged')
assert sha(build/(fw.name+'.ino.bin'))==result['appSha256']
source=(fw/'Phase1SecureBle.cpp').read_text();assert 'constexpr bool PHASE1_LIVE_BOOTSTRAP_ACTIVATION=false;' in source and 'constexpr bool PHASE1_LIVE_APPLICATION_ACTIVATION=false;' in source
assert not (fw/'Phase1FactoryAnchors.h').exists() and '#define ALEX_PHASE1_CONFIRM_GPIO 47' in (fw/'Phase1PhysicalInputConfig.h').read_text()
assert 'PHYSICAL_CONTROL_CHECKS=37' in (e/'native-test.log').read_text() and 'FAIL' not in (e/'native-test.log').read_text()
assert 'PHYSICAL_ADAPTER_CHECKS=17' in (e/'adapter-test.log').read_text() and 'FAIL' not in (e/'adapter-test.log').read_text()
assert 'NATIVE_PREREQUISITE_CHECKS=32' in (e/'regression/native-test.log').read_text() and 'FAIL' not in (e/'regression/native-test.log').read_text()
gpio=json.loads((e/'gpio-combined-audit.json').read_text());assert not gpio['conflicts'] and gpio['sourceFilesChecked']>=60
stage=Path(result['stage']);sketch=(stage/(fw.name+'.ino')).read_text(encoding='utf-8');start=sketch.index('void ledUpdate() {');stop=sketch.index('//  AUDIO',start);led=sketch[start:stop]
assert led.index('if (distressActive)')<led.index('phase1PhysicalLedFeedback')<led.index('callState == CALL_RINGING')
nm=Path.home()/'AppData/Local/Arduino15/packages/esp32/tools/esp-x32/2601/bin/xtensa-esp32s3-elf-nm.exe';symbols=subprocess.check_output([str(nm),'-C','--defined-only',str(build/(fw.name+'.ino.elf'))],text=True)
for name in ('nvs_flash_secure_init_partition','nvs_flash_read_security_cfg'):assert re.search(r'\bT '+name+r'$',symbols,re.M)
files={'studio/ALEX_PHASE_1_COMPLETION_REPORT.md':studio/'ALEX_PHASE_1_COMPLETION_REPORT.md'}
for f in (studio/'scripts/phase1').rglob('*'):
 if f.is_file() and '__pycache__' not in f.parts:files['studio/'+f.relative_to(studio).as_posix()]=f
for f in fw.glob('Phase1*'):
 if f.is_file():files['firmware/'+f.name]=f
files['candidate/'+fw.name+'.ino']=stage/(fw.name+'.ino');files['candidate/partitions.csv']=stage/'partitions.csv'
for name,f in files.items():
 content=f.read_text(encoding='utf-8');assert not re.search(r'(?m)^-----BEGIN (?:EC |RSA |ENCRYPTED )?PRIVATE KEY-----\s*$',content),name
 # Preserve inherited factory-sketch whitespace; check the new source/hooks themselves.
 if name!='candidate/'+fw.name+'.ino':assert all(line==line.rstrip() for line in content.splitlines()),'Trailing whitespace: '+name
for repo in (studio,fw):subprocess.run(['git','-C',str(repo),'diff','--check'],check=True,capture_output=True)
checkpoint=e/'source-final-checkpoint.zip'
with zipfile.ZipFile(checkpoint,'x',zipfile.ZIP_DEFLATED) as z:
 for name,f in sorted(files.items()):z.write(f,name)
audit={'date':'2026-12-12','status':'GPIO47 software integrated; live activation disabled; physical validation pending','tests':{'nativeController':37,'nativeAdapter':17,'regression':32,'total':86,'physicalElectricalValidation':False},'gpio':gpio,'firmware':result,'sdkNvsSymbolsVerified':True,'emergencyLedPriorityVerified':True,'previousCheckpointsPreserved':previous,'sourceFiles':{name:sha(f) for name,f in sorted(files.items())},'checkpoint':{'path':str(checkpoint),'sha256':sha(checkpoint),'files':len(files)},'flashPerformed':False,'efuseProgrammed':False,'deploymentPerformed':False}
(e/'final-audit.json').write_text(json.dumps(audit,indent=2)+'\n');print(json.dumps({key:audit[key] for key in ('status','tests','checkpoint')},indent=2))
