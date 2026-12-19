from pathlib import Path
import argparse,subprocess
p=argparse.ArgumentParser();p.add_argument('--evidence',required=True,type=Path);a=p.parse_args();out=a.evidence.resolve();out.mkdir(parents=True,exist_ok=True);stubs=out/'adapter-stubs';stubs.mkdir(exist_ok=True)
base=Path(__file__).parent.resolve();ndk=Path.home()/'AppData/Local/Android/Sdk/ndk/30.0.16248370/toolchains/llvm/prebuilt/windows-x86_64'
(stubs/'Arduino.h').write_text('#pragma once\n#include <stdint.h>\n#define INPUT_PULLUP 2\n#define INPUT_PULLDOWN 3\nvoid pinMode(int,int);int digitalRead(int);\n')
(stubs/'esp_timer.h').write_text('#pragma once\nlong long esp_timer_get_time();\n')
(stubs/'Phase1SecureBle.h').write_text('#pragma once\n#include "Phase1PhysicalRequest.h"\nvoid phase1GetPhysicalStatus(Phase1PhysicalStatus&);bool phase1QueueNativePhysicalConfirmation(const Phase1PhysicalEvent&);\n')
flags=['--target=x86_64-none-linux-android29','--sysroot='+str(ndk/'sysroot'),'-O1','-std=c++17','-fno-exceptions','-fno-rtti','-I'+str(stubs),'-I'+str(base/'native')]
subprocess.run([str(ndk/'bin/clang++.exe'),*flags,'-static-libstdc++',str(base/'native/Phase1PhysicalInput.cpp'),str(base/'physical-adapter-test.cpp'),'-o',str(out/'physical-adapter-test')],check=True)
print('Compiled actual GPIO/LED adapter with controlled Arduino, timer and native-queue calls; no physical electrical validation.')
