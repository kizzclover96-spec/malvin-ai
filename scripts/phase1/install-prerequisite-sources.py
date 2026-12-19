"""Copy reviewed additive native prerequisites; never edit original factory sketch/partitions."""
from pathlib import Path
import argparse,hashlib,shutil
p=argparse.ArgumentParser();p.add_argument('--firmware-root',required=True,type=Path);a=p.parse_args();fw=a.firmware_root.resolve()
originals={n:hashlib.sha256((fw/n).read_bytes()).hexdigest() for n in ('partitions.csv',fw.name+'.ino','build_firmware.py')}
for source in Path(__file__).with_name('native').glob('*'):
 if source.suffix in ('.h','.cpp'):shutil.copyfile(source,fw/source.name)
assert all(hashlib.sha256((fw/n).read_bytes()).hexdigest()==v for n,v in originals.items())
print('Additive native prerequisites copied; original factory/recovery inputs preserved.')
