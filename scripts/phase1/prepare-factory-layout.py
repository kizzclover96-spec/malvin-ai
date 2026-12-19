"""Extract exact Xtensa ABI offsets without executing firmware or touching a device."""
from pathlib import Path
import argparse,json,re,subprocess
p=argparse.ArgumentParser();p.add_argument('--firmware-root',required=True,type=Path);p.add_argument('--output',required=True,type=Path);a=p.parse_args()
if a.output.exists():raise ValueError('Refusing existing layout')
tools=Path.home()/'AppData/Local/Arduino15/packages/esp32/tools/esp-x32/2601/bin';obj=a.output.with_suffix('.o')
subprocess.run([str(tools/'xtensa-esp32s3-elf-g++.exe'),'-std=c++17','-I'+str(a.firmware_root),'-c',str(Path(__file__).with_name('factory-layout.cpp')),'-o',str(obj)],check=True)
symbols=subprocess.check_output([str(tools/'xtensa-esp32s3-elf-nm.exe'),'-S',str(obj)],text=True)
layout={m[2]:int(m[1],16)-1 for m in re.finditer(r'^\w+\s+(\w+)\s+\w\s+alx_layout_(\w+)$',symbols,re.M)}
# m[1] is size; m[2] is symbol suffix. Never guess host struct packing.
assert len(layout)==10 and 3000<layout['recordBytes']<8192
a.output.write_text(json.dumps({'version':1,'target':'esp32s3-xtensa','layout':layout},indent=2)+'\n');print('Prepared target-compiler verified public ABI layout.')
