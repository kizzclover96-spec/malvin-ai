"""Compile an isolated Phase 7 + Phase 1 candidate; never access a serial device or generate keys."""
from pathlib import Path
import argparse,csv,hashlib,importlib.util,json,re,shutil,subprocess

sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
def rows(p):
    with p.open(newline='') as f:
        return {r[0]:(r[1],r[2],int(r[3],0),int(r[4],0),r[5].strip()) for r in csv.reader(f) if r and not r[0].startswith('#')}
def main():
    p=argparse.ArgumentParser(description=__doc__)
    for key in ('firmware-root','phase7-candidate','stage-root','build-dir','crypto-library'):p.add_argument('--'+key,required=True,type=Path)
    a=p.parse_args();fw=a.firmware_root.resolve();old=a.phase7_candidate.resolve();stage=a.stage_root.resolve()/fw.name;build=a.build_dir.resolve();library=a.crypto_library.resolve()
    if stage.exists() or stage==fw or stage.is_relative_to(fw) or fw.is_relative_to(stage):raise ValueError('Use a fresh isolated stage outside the original firmware')
    if build.exists():raise ValueError('Use a fresh candidate build directory; existing artifacts are preserved')
    originals={n:sha(fw/n) for n in ('partitions.csv',fw.name+'.ino','build_firmware.py')}
    assert not (fw/'Phase1FactoryAnchors.h').exists() and not (old/'Phase1FactoryAnchors.h').exists(),'This isolated validation profile must not contain provisioned factory roots'
    assert originals[fw.name+'.ino']=='77012c438012de554a81401a444020c67a8fa9527ef0d1e18d5976b3c1b6202a','Original sketch checkpoint differs'
    layout=Path(__file__).with_name('security-partitions.csv');baseline=rows(fw/'partitions.csv');candidate=rows(layout)
    for n in ('nvs','otadata','factory','model','coredump'):assert candidate[n]==baseline[n],n+' recovery/resource layout changed'
    assert candidate['spiffs'][:3]==baseline['spiffs'][:3] and baseline['spiffs'][3]-candidate['spiffs'][3]==65536
    end=0x9000
    for n,r in candidate.items():
        assert r[2]==end and r[2]%(0x10000 if r[0]=='app' else 4096)==0 and r[3]>0 and r[3]%4096==0,n
        end=r[2]+r[3]
    assert end==0x1000000
    assert candidate['alx_keys'][1]=='nvs_keys' and candidate['alx_keys'][4]=='encrypted' and candidate['alx_secure'][4]==''
    assert sha(fw/'crypto/Phase1Tls13.c')==sha(old/'crypto/Phase1Tls13.c'),'Rebuild private provider before changing its source'
    archive=library/'src/esp32s3/libPhase1Crypto.a'
    if not archive.exists():
        matches=list((library/'src/esp32s3').glob('*.a'));assert len(matches)==1;archive=matches[0]
    provider=json.loads((library.parent/'build-result.json').read_text());assert sha(archive)==provider['archiveSha256'],'Private provider archive drift'
    shutil.copytree(old,stage,ignore=shutil.ignore_patterns('.git','__pycache__'))
    for f in fw.glob('Phase1*'):
        if f.is_file():shutil.copyfile(f,stage/f.name)
    # Candidate-only native composition; preserve the factory sketch byte-for-byte.
    sketch=stage/(fw.name+'.ino');source=sketch.read_text(encoding='utf-8')
    if 'phase1CandidateBegin' not in source:
        source='#include "Phase1NativeApplication.h"\nvoid phase1CandidateBegin();\nvoid phase1BeginPhysicalInput();\nvoid phase1PollPhysicalInput();\nbool phase1CandidateInstallerContext();\nbool phase1CandidateInstallerCapturing();\nvoid phase1CandidateInstallerResponse(const uint8_t*,size_t);\nbool phase1CandidateInstall(Phase1Purpose,const uint8_t*,size_t,uint8_t*,size_t,size_t&);\n'+source
        assert source.count('  bleInit();')==1 and source.count('  phase7Tick();')==1
        source=source.replace('  bleInit();','  phase1BeginPhysicalInput();\n  phase1CandidateBegin();\n  bleInit();').replace('  phase7Tick();','  phase7Tick();\n  phase1PollPhysicalInput();\n  phase1ServiceProtectedApplications();')
        source+='\n'+Path(__file__).with_name('candidate-application-hooks.inc').read_text()
        source+='\n'+Path(__file__).with_name('candidate-installation-hooks.inc').read_text()
        source=source.replace('  Serial.write(frame, len + 8);','  if(phase1CandidateInstallerCapturing())phase1CandidateInstallerResponse(frame,len+8);else Serial.write(frame,len+8);')
        source=source.replace('if (type==MSG_BEGIN || type==MSG_DATA || type==MSG_END || type==MSG_COMMIT || type==MSG_ABORT) {','if (!phase1CandidateInstallerContext() && (type==MSG_BEGIN || type==MSG_DATA || type==MSG_END || type==MSG_COMMIT || type==MSG_ABORT)) {')
        source=source.replace('if (record.length() == (activeSlot >= 0 ? 130 : 65)','if ((!phase1CandidateInstallerCapturing() || phase1CandidateInstallerContext()) && record.length() == (activeSlot >= 0 ? 130 : 65)')
        physicalSpec=importlib.util.spec_from_file_location('physical_candidate',Path(__file__).with_name('physical-candidate.py'));physical=importlib.util.module_from_spec(physicalSpec);physicalSpec.loader.exec_module(physical)
        source=physical.connect(source)
        sketch.write_text(source,encoding='utf-8',newline='\n')
    # Candidate only. Keep the approved factory sketch and installation gates intact.
    for header in ('SophieNumbers.h','SophiePlayback.h','SophieAdpcm.h'):
        shutil.copyfile(fw/header,stage/header)
    marker='void renderTemplateAndSpeak(const String& templ) {'
    if source.count(marker)!=1:raise ValueError('Voice playback hook changed')
    source=source.replace(marker,'#include "SophiePlayback.h"\n'+marker+
        '\n  if(sophieTemplate(templ)){reply("Local voice response requested.");return;}')
    marker='bool validatePackageFile(File& f'
    if source.count(marker)!=1:raise ValueError('Package validation hook changed')
    source=source.replace(marker,'#include "SophieAdpcm.h"\n'+marker)
    marker='  if(found["format"]=="mp3") {'
    if source.count(marker)!=1:raise ValueError('Playback codec hook changed')
    source=source.replace(marker,'''  if(found["format"]=="adpcm_ima_wav") {
    sophieWav::Info info;
    if(sophieWav::inspect(f,off,bytes,info))sophieWav::play(f,info);
    f.close();return;
  }
'''+marker)
    marker='    if(format=="pcm_s16le") audioFormatOk='
    if source.count(marker)!=1:raise ValueError('Installer codec hook changed')
    source=source.replace(marker,'''    if(format=="adpcm_ima_wav") { sophieWav::Info wav; audioFormatOk=(r["rate"]==16000 && r["channels"]==1 && r["bits"]==16 && sophieWav::inspect(f,dataStart+off,size,wav)); }
'''+marker)
    if source.count('if (resources.size() > 256)')!=1:raise ValueError('Resource bound changed')
    source=source.replace('if (resources.size() > 256)','if (resources.size() > 512)')
    marker='  codecs.add("pcm_s16le");'
    if source.count(marker)!=1:raise ValueError('Codec capability hook changed')
    source=source.replace(marker,marker+'\n  codecs.add("adpcm_ima_wav");')
    sketch.write_text(source,encoding='utf-8',newline='\n')
    sharedSpec=importlib.util.spec_from_file_location('shared_voice',Path(__file__).with_name('shared-voice-candidate.py'))
    shared=importlib.util.module_from_spec(sharedSpec);sharedSpec.loader.exec_module(shared)
    source=shared.connect(source,stage)
    nfSpec=importlib.util.spec_from_file_location('neuralframe',Path(__file__).parents[1]/'neuralframe/candidate.py')
    nf=importlib.util.module_from_spec(nfSpec);nfSpec.loader.exec_module(nf)
    source=nf.connect(source,stage)
    sketch.write_text(source,encoding='utf-8',newline='\n')
    shutil.copyfile(fw/'crypto/Phase1Tls13.c',stage/'crypto/Phase1Tls13.c')
    shutil.copyfile(layout,stage/'partitions.csv')
    spec=importlib.util.spec_from_file_location('factory_build',fw/'build_firmware.py');factory=importlib.util.module_from_spec(spec);spec.loader.exec_module(factory)
    core=subprocess.check_output(['arduino-cli','core','list'],text=True);assert re.search(r'^esp32:esp32\s+3\.3\.12(?:\s|$)',core,re.M)
    # Keep the real SDK's encrypted-NVS path linked for validation, even with no factory roots.
    flags='compiler.c.elf.extra_flags=-Wl,--undefined=phase1_bootstrap_check,--undefined=nvs_flash_secure_init_partition,--undefined=nvs_flash_read_security_cfg'
    command=['arduino-cli','compile','--jobs','2','--fqbn',factory.FQBN,'--build-path',str(build),'--library',str(library),'--build-property','upload.maximum_size=6291456','--build-property',flags,str(stage)]
    result=subprocess.run(command,capture_output=True,text=True);print(result.stdout,flush=True);print(result.stderr,flush=True);result.check_returncode()
    tool=Path.home()/'AppData/Local/Arduino15/packages/esp32/hardware/esp32/3.3.12/tools/gen_esp32part.py'
    expected=build/'expected-security-partitions.bin';subprocess.run(['python',str(tool),str(layout),str(expected)],check=True)
    actual=build/(fw.name+'.ino.partitions.bin');assert actual.read_bytes()==expected.read_bytes(),'Partition artifact mismatch'
    binary=build/(fw.name+'.ino.bin');app=factory.check_image(binary,factory.APP_SIZE,esp_image=True);model=factory.check_image(build/'srmodels.bin',factory.MODEL_SIZE)
    ram=re.search(r'Global variables use (\d+) bytes',result.stdout);assert ram
    nm=Path.home()/'AppData/Local/Arduino15/packages/esp32/tools/esp-x32/2601/bin/xtensa-esp32s3-elf-nm.exe'
    symbols=subprocess.check_output([str(nm),'-C','--defined-only',str(build/(fw.name+'.ino.elf'))],text=True)
    for name in ('nvs_flash_secure_init_partition','nvs_flash_read_security_cfg'):assert re.search(r'\bT '+name+r'$',symbols,re.M),name+' missing from final ELF'
    assert re.search(r'NVSEncryptedPartition|aes_crypt_xts',symbols),'SDK encrypted backend not linked'
    (build/'security-symbols.txt').write_text('\n'.join(l for l in symbols.splitlines() if re.search(r'nvs_flash_secure_init|nvs_flash_read_security|NVSEncryptedPartition|aes_crypt_xts',l)))
    assert all(sha(fw/n)==digest for n,digest in originals.items()),'Original firmware/recovery files changed'
    report={'compiled':True,'flashPerformed':False,'efuseProgrammed':False,'productionKeysGenerated':False,'factoryInputsPreserved':originals,'sdk':'Arduino-ESP32 3.3.12 / ESP-IDF 5.5.5','manualEncryptedNvsLinked':True,'runtimeEncryptionTested':False,'rootsConfigured':False,'livePrivilegedOperations':False,'spiffsRawBytes':candidate['spiffs'][3],'spiffsReductionBytes':65536,'keyPartitionBytes':4096,'secureNvsBytes':61440,'appBytes':app,'staticRamBytes':int(ram[1]),'modelBytes':model,'partitionBinarySha256':sha(actual),'appSha256':sha(binary),'stage':str(stage),'physicalUse':'BLOCKED: factory roots, confirmation ingress, trusted-time issuer, secure-boot/flash-encryption provisioning and SPIFFS migration approval required'}
    (build/'security-candidate-result.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report,indent=2))
if __name__=='__main__':main()
