from pathlib import Path
import argparse,sys
p=argparse.ArgumentParser();p.add_argument('--evidence',required=True,type=Path);a=p.parse_args();out=a.evidence.resolve()
old=Path(__file__).resolve().parents[2]/'.local/system-eval/phase1-completion-20261211';sys.path.insert(0,str(old));import emulator as e
e.owned();remote='/data/local/tmp/alex-phase1-prerequisites'
try:
 e.run(e.adb+['push',out/'native-prerequisites-test',remote]);e.run(e.adb+['shell','chmod','700',remote]);r=e.run(e.adb+['shell',remote],timeout=30,check=False)
 (out/'native-test.log').write_text(r.stdout+'\n'+r.stderr);print(r.stdout)
 assert r.returncode==0 and 'NATIVE_PREREQUISITE_CHECKS=32' in r.stdout,'Native test failed; inspect log'
finally:e.run(e.adb+['shell','rm','-f',remote],check=False)
