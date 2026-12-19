"""Compile request-bound button/controller tests using the cached native crypto objects."""
from pathlib import Path
import argparse,subprocess
p=argparse.ArgumentParser();p.add_argument('--evidence',required=True,type=Path);a=p.parse_args();out=a.evidence.resolve();out.mkdir(parents=True,exist_ok=True)
studio=Path(__file__).resolve().parents[2];old=studio/'.local/system-eval/phase1-completion-20261211';fw=Path('C:/Users/kizzc/AleX_NeuralSpine_v9_0');ndk=Path.home()/'AppData/Local/Android/Sdk/ndk/30.0.16248370/toolchains/llvm/prebuilt/windows-x86_64'
flags=['--target=x86_64-none-linux-android29','--sysroot='+str(ndk/'sysroot'),'-O1','-ffunction-sections','-fdata-sections','-std=c++17','-fno-exceptions','-fno-rtti','-I'+str(Path(__file__).with_name('native')),'-I'+str(fw),'-I'+str(old)]
for name in ('physical-control-test','commissioning-wire-test'):
 obj=out/(name+'.o');subprocess.run([str(ndk/'bin/clang++.exe'),*flags,'-c',str(Path(__file__).with_name(name+'.cpp')),'-o',str(obj)],check=True)
 objects=[obj]+[f for f in (old/'native-verifier-build').glob('*.o') if f.name not in ('NativeVerifier.o','NativeHooks.o')]
 subprocess.run([str(ndk/'bin/clang++.exe'),'--target=x86_64-none-linux-android29','--sysroot='+str(ndk/'sysroot'),'-static-libstdc++','-Wl,--gc-sections',*[str(o) for o in objects],'-o',str(out/name)],check=True)
print('Compiled real bootstrap verifier/controller with controlled clock, entropy and store; no physical GPIO/NVS evidence.')
