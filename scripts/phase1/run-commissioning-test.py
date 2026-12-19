"""Only the existing isolated emulator. Consume public evidence from Android's private fixture."""
from pathlib import Path
import sys,subprocess,uuid,base64
out=Path(sys.argv[1]).resolve()
old=Path(__file__).resolve().parents[2]/'.local/system-eval/phase1-completion-20261211'
sys.path.insert(0,str(old))
import emulator as e
e.owned()
package='com.malvin.anthonyconsole'
apk=Path('C:/Users/kizzc/Anthony/android/app/build/outputs/apk')
for name in ['debug/app-debug.apk','androidTest/debug/app-debug-androidTest.apk']:
    e.run(e.adb+['install','-r',apk/name],timeout=120)
classes=','.join(package+'.'+test for test in ['Phase1PrerequisiteCarrierTest','Phase1CompletionTest'])
fixture=subprocess.check_output(['node','--input-type=module','-e',"""
import {makeAimFixtures} from './scripts/lib/aim-sync-fixture.mjs';
const pkg=(await makeAimFixtures({includePackages:true}))[0].package;
process.stdout.write(Buffer.concat([Buffer.from(pkg.sha256,'hex'),Buffer.from(pkg.bytes)]));
"""],timeout=60)
if fixture[32:36]!=b'ANTP' or fixture[:32]!=fixture[-32:]: raise RuntimeError('Invalid synthetic Studio fixture')
subprocess.run([*e.adb,'shell','-T',"run-as "+package+" sh -c 'mkdir -p files && base64 -d > files/phase1-studio.antp'"],input=base64.b64encode(fixture[32:])+b'\n',env=e.env,timeout=20,check=True)
if subprocess.check_output([*e.adb,'exec-out','run-as',package,'cat','files/phase1-studio.antp'],env=e.env,timeout=15)!=fixture[32:]:
    raise RuntimeError('Test fixture delivery failed')
print('Studio synthetic ANTP bytes',len(fixture)-32)
r=e.run(e.adb+['shell','am','instrument','-w','-r','-e','studioDigest',fixture[:32].hex(),'-e','class',classes,package+'.test/androidx.test.runner.AndroidJUnitRunner'],timeout=150,check=False)
(out/'android-run.log').write_text(r.stdout+'\n'+r.stderr)
print(r.stdout[-1000:],flush=True)
if r.returncode or 'OK (9 tests)' not in r.stdout or 'FAILURES!!!' in r.stdout:raise RuntimeError('Android security tests failed')
raw=subprocess.check_output([*e.adb,'exec-out','run-as',package,'cat','files/phase1-public.bin'],env=e.env,timeout=10)
if not (144<len(raw)<=3216 and raw[144:146]==b'\x01\x02'):raise RuntimeError('Missing signed fixture')
(out/'public-test.bin').write_bytes(raw)
approval=subprocess.check_output([*e.adb,'exec-out','run-as',package,'cat','files/phase1-approval.bin'],env=e.env,timeout=10)
if not (263<=len(approval)<=327 and approval[32:40]==b'BOOTINS1'):raise RuntimeError('Missing signed test approval')
(out/'approval-test.bin').write_bytes((len(fixture)-32).to_bytes(4,'big')+fixture[:32]+approval)
remote='/data/local/tmp/alx-wire-'+uuid.uuid4().hex
try:
    e.run(e.adb+['push',out/'commissioning-wire-test',remote])
    e.run(e.adb+['push',out/'public-test.bin',remote+'.bin'])
    e.run(e.adb+['shell','chmod','700',remote])
    e.run(e.adb+['push',out/'approval-test.bin',remote+'.approval'])
    result=e.run(e.adb+['shell',remote,remote+'.bin',remote+'.approval'],check=False)
    print(result.stdout)
    (out/'native-wire.log').write_text(result.stdout+'\n'+result.stderr)
    if result.returncode or 'ANDROID_NATIVE_WIRE=20;' not in result.stdout:raise RuntimeError('Native verification failure')
finally:
    e.run(e.adb+['shell','rm','-f',remote,remote+'.bin',remote+'.approval'],check=False)
