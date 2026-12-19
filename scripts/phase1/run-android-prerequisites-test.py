from pathlib import Path
import argparse,sys
p=argparse.ArgumentParser();p.add_argument('--evidence',required=True,type=Path);a=p.parse_args();out=a.evidence.resolve();out.mkdir(parents=True,exist_ok=True)
old=Path(__file__).resolve().parents[2]/'.local/system-eval/phase1-completion-20261211';sys.path.insert(0,str(old));import emulator as e
e.owned();apk=Path('C:/Users/kizzc/Anthony/android/app/build/outputs/apk')
e.run(e.adb+['install','-r',apk/'debug/app-debug.apk'],timeout=90);e.run(e.adb+['install','-r',apk/'androidTest/debug/app-debug-androidTest.apk'],timeout=90)
r=e.run(e.adb+['shell','am','instrument','-w','-r','-e','class','com.malvin.anthonyconsole.Phase1PrerequisiteCarrierTest','com.malvin.anthonyconsole.test/androidx.test.runner.AndroidJUnitRunner'],timeout=90,check=False)
(out/'android-guards.log').write_text(r.stdout+'\n'+r.stderr);print(r.stdout)
assert r.returncode==0 and 'OK (4 tests)' in r.stdout and 'FAILURES!!!' not in r.stdout and 'INSTRUMENTATION_FAILED' not in r.stdout,'Native Android guard test failure'
