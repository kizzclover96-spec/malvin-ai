"""Incrementally validate final prerequisite edits in an already compiled isolated candidate.
Preserves the preceding source/artifacts first; never touches a device or original factory inputs.
"""
from pathlib import Path
import argparse,hashlib,importlib.util,json,re,shutil,subprocess,zipfile
p=argparse.ArgumentParser();p.add_argument('--firmware-root',required=True,type=Path);p.add_argument('--stage',required=True,type=Path);p.add_argument('--build',required=True,type=Path);p.add_argument('--crypto-library',required=True,type=Path);p.add_argument('--checkpoint',required=True,type=Path);a=p.parse_args()
fw=a.firmware_root.resolve();stage=a.stage.resolve();build=a.build.resolve();sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
if stage==fw or stage.is_relative_to(fw) or fw.is_relative_to(stage) or a.checkpoint.exists():raise ValueError('Isolated stage and new checkpoint required')
old=json.loads((build/'security-candidate-result.json').read_text());assert old['compiled'] and str(stage)==old['stage']
for name,digest in old['factoryInputsPreserved'].items():assert sha(fw/name)==digest
assert not (stage/'Phase1FactoryAnchors.h').exists() and not (fw/'Phase1FactoryAnchors.h').exists()
with zipfile.ZipFile(a.checkpoint,'x',zipfile.ZIP_DEFLATED) as z:
 for f in stage.glob('Phase1*'):
  if f.is_file():z.write(f,'source/'+f.name)
 z.write(stage/(fw.name+'.ino'),'source/'+fw.name+'.ino')
 for f in build.iterdir():
  if f.is_file() and (f.suffix in ('.elf','.bin','.map') or f.name=='security-candidate-result.json'):z.write(f,'build/'+f.name)
for f in fw.glob('Phase1*'):
 if f.is_file() and (not (stage/f.name).exists() or sha(f)!=sha(stage/f.name)):shutil.copyfile(f,stage/f.name)
sketch=stage/(fw.name+'.ino');source=sketch.read_text(encoding='utf-8');marker='// Isolated candidate only: original factory sketch is not edited.'
assert source.count(marker)==1
source=source[:source.index(marker)]+Path(__file__).with_name('candidate-application-hooks.inc').read_text()+'\n'+Path(__file__).with_name('candidate-installation-hooks.inc').read_text()
physicalSpec=importlib.util.spec_from_file_location('physical_candidate',Path(__file__).with_name('physical-candidate.py'));physical=importlib.util.module_from_spec(physicalSpec);physicalSpec.loader.exec_module(physical)
source=physical.connect(source)
sketch.write_text(source,encoding='utf-8',newline='\n')
spec=importlib.util.spec_from_file_location('factory',fw/'build_firmware.py');factory=importlib.util.module_from_spec(spec);spec.loader.exec_module(factory)
flags='compiler.c.elf.extra_flags=-Wl,--undefined=phase1_bootstrap_check,--undefined=nvs_flash_secure_init_partition,--undefined=nvs_flash_read_security_cfg'
command=['arduino-cli','compile','--jobs','2','--fqbn',factory.FQBN,'--build-path',str(build),'--library',str(a.crypto_library.resolve()),'--build-property','upload.maximum_size=6291456','--build-property',flags,str(stage)]
r=subprocess.run(command,capture_output=True,text=True);print(r.stdout,flush=True);print(r.stderr,flush=True);r.check_returncode()
app=factory.check_image(build/(fw.name+'.ino.bin'),factory.APP_SIZE,esp_image=True);ram=re.search(r'Global variables use (\d+) bytes',r.stdout);assert ram
assert sha(build/(fw.name+'.ino.partitions.bin'))==old['partitionBinarySha256']
for name,digest in old['factoryInputsPreserved'].items():assert sha(fw/name)==digest
result={**old,'appBytes':app,'staticRamBytes':int(ram[1]),'appSha256':sha(build/(fw.name+'.ino.bin')),'precedingCheckpoint':str(a.checkpoint.resolve()),'finalPrerequisiteRefresh':True,'nativeSources':{f.name:sha(f) for f in stage.glob('Phase1*') if f.is_file()},'physicalConfirmation':{'gpio':47,'mode':'INPUT_PULLUP','activeLow':True,'enrollmentHoldMs':3000,'revocationHoldMs':5000,'physicalTested':False},'physicalUse':'BLOCKED; no trusted roots or secure storage provisioned; live bootstrap and application activation remain false'}
(build/'security-candidate-result.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps(result,indent=2))
