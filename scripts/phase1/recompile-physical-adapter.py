"""Recompile only an adapter edit in the existing isolated candidate; don't rewrite its sketch.
Preserve the previous source/artifacts and retain the exact official Arduino SDK build profile.
"""
from pathlib import Path
import argparse,hashlib,importlib.util,json,re,shutil,subprocess,zipfile
p=argparse.ArgumentParser();p.add_argument('--firmware-root',required=True,type=Path);p.add_argument('--stage',required=True,type=Path);p.add_argument('--build',required=True,type=Path);p.add_argument('--crypto-library',required=True,type=Path);p.add_argument('--checkpoint',required=True,type=Path);a=p.parse_args()
fw=a.firmware_root.resolve();stage=a.stage.resolve();build=a.build.resolve();sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
if stage==fw or stage.is_relative_to(fw) or fw.is_relative_to(stage) or a.checkpoint.exists():raise ValueError('New checkpoint and isolated candidate required')
old=json.loads((build/'security-candidate-result.json').read_text());assert old['compiled'] and str(stage)==old['stage']
for name,digest in old['factoryInputsPreserved'].items():assert sha(fw/name)==digest
with zipfile.ZipFile(a.checkpoint,'x',zipfile.ZIP_DEFLATED) as z:
 z.write(stage/'Phase1PhysicalInput.cpp','source/Phase1PhysicalInput.cpp')
 for f in build.iterdir():
  if f.is_file() and (f.suffix in ('.elf','.bin','.map') or f.name=='security-candidate-result.json'):z.write(f,'build/'+f.name)
shutil.copyfile(fw/'Phase1PhysicalInput.cpp',stage/'Phase1PhysicalInput.cpp')
for name,digest in old['nativeSources'].items():
 if name!='Phase1PhysicalInput.cpp':assert sha(stage/name)==digest
sketchHash=sha(stage/(fw.name+'.ino'))
spec=importlib.util.spec_from_file_location('factory',fw/'build_firmware.py');factory=importlib.util.module_from_spec(spec);spec.loader.exec_module(factory)
flags='compiler.c.elf.extra_flags=-Wl,--undefined=phase1_bootstrap_check,--undefined=nvs_flash_secure_init_partition,--undefined=nvs_flash_read_security_cfg'
command=['arduino-cli','compile','--jobs','2','--fqbn',factory.FQBN,'--build-path',str(build),'--library',str(a.crypto_library.resolve()),'--build-property','upload.maximum_size=6291456','--build-property',flags,str(stage)]
r=subprocess.run(command,capture_output=True,text=True);print(r.stdout,flush=True);print(r.stderr,flush=True);r.check_returncode()
ram=re.search(r'Global variables use (\d+) bytes',r.stdout);assert ram
assert sha(build/(fw.name+'.ino.partitions.bin'))==old['partitionBinarySha256'] and sha(stage/(fw.name+'.ino'))==sketchHash
for name,digest in old['factoryInputsPreserved'].items():assert sha(fw/name)==digest
result={**old,'appBytes':factory.check_image(build/(fw.name+'.ino.bin'),factory.APP_SIZE,esp_image=True),'staticRamBytes':int(ram[1]),'appSha256':sha(build/(fw.name+'.ino.bin')),'feedbackFixCheckpoint':str(a.checkpoint.resolve()),'nativeSources':{f.name:sha(f) for f in stage.glob('Phase1*') if f.is_file()},'physicalUse':'BLOCKED; GPIO47 configured, roots/secure storage/physical validation absent; live activation remains false'}
(build/'security-candidate-result.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps(result,indent=2))
