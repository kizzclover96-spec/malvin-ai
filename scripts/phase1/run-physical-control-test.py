from pathlib import Path
import argparse,sys
p=argparse.ArgumentParser();p.add_argument('--evidence',required=True,type=Path);p.add_argument('--adapter',action='store_true');a=p.parse_args();out=a.evidence.resolve();name='physical-adapter-test' if a.adapter else 'physical-control-test'
old=Path(__file__).resolve().parents[2]/'.local/system-eval/phase1-completion-20261211';sys.path.insert(0,str(old));import emulator as e
e.owned();remote='/data/local/tmp/alex-gpio47-request-test'
try:
 e.run(e.adb+['push',out/name,remote]);e.run(e.adb+['shell','chmod','700',remote]);r=e.run(e.adb+['shell',remote],timeout=30,check=False)
 (out/('adapter-test.log' if a.adapter else 'native-test.log')).write_text(r.stdout+'\n'+r.stderr);print(r.stdout)
 assert r.returncode==0 and ('PHYSICAL_ADAPTER_CHECKS=' if a.adapter else 'PHYSICAL_CONTROL_CHECKS=') in r.stdout and 'FAIL' not in r.stdout,'Native physical-control test failure'
finally:e.run(e.adb+['shell','rm','-f',remote],check=False)
