"""Offline N16R8 diagnostic window and full-dump comparison. Never opens a device or writes a file."""
import argparse
import hashlib
from pathlib import Path
import struct

START, END, SIZE = 0x10000, 0x3D000, 0x1000000
EXPECTED_APP = '03044f1b2119be8674ddf12855ba4ba88c2148ebeea218d591bad31c396a6a7f'
EXPECTED_LOADER = '84bb365666003b051f564d04380d0cf5d9d85c420ddafe9fc863071b49e49bfc'
def require(ok, message):
    if not ok:
        raise SystemExit('STOP: '+message)
def sha(b):
    return hashlib.sha256(b).hexdigest()
def get(path, length):
    require(path.is_file() and not path.is_symlink() and path.stat().st_size==length,'Unexpected input file')
    data=path.read_bytes()
    require(len(data)==length,'Incomplete read')
    return data

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    for key in ('first','second','copy'):
        parser.add_argument('--'+key,type=Path,required=key!='copy')
    parser.add_argument('--sha256',required=True)
    parser.add_argument('--installed',type=Path)
    parser.add_argument('--restored',type=Path)
    args=parser.parse_args()
    require(not args.first.samefile(args.second),'Identical file paths')
    base=get(args.first,SIZE)
    duplicate=get(args.second,SIZE)
    require(sha(base)==args.sha256.lower() and duplicate==base,'Original reads or independently recorded hash disagree')
    if args.copy:
        require(not args.copy.samefile(args.first) and not args.copy.samefile(args.second)
                and get(args.copy,SIZE)==base,'Recovery copy mismatch')
    require(args.copy or not (args.installed or args.restored),'Separate recovery file required')
    root=Path(__file__).resolve().parents[3]/'.local/p1prep/b-diag'
    image=get(root/'diag.bin',183648)
    require(sha(image)==EXPECTED_APP and base[0x8000:0x8c00]==get(root/'partition_table/partition-table.bin',3072),'Unexpected candidate or partition table')
    require(sha(base[:19968])==EXPECTED_LOADER and base[19968:0x8000]==bytes([255])*(0x8000-19968),'Unreviewed loader')
    require(base[START]==233 and base[START+12:START+14]==image[12:14] and base[START+2:START+4]==image[2:4],'Incompatible application header')
    kind,subtype,offset,capacity=struct.unpack_from('<BBII',base,0x8000+64+2)
    require((kind,subtype,offset,capacity)==(0,0,START,0x600000),'Wrong factory slot')
    span=END-START
    require((len(image)+4095)//4096*4096==span,'Incorrect sector range')
    installed=base[:START]+image.ljust(span,b'\xff')+base[END:]
    restored=installed[:START]+duplicate[START:END]+installed[END:]
    require(len(installed)==SIZE and restored==base,'Rehearsal failed')
    print('RAM rehearsal passed. Original window SHA-256',sha(duplicate[START:END]))
    print('Expected diagnostic dump SHA-256',sha(installed))
    if args.installed:
        require(get(args.installed,SIZE)==installed,'Diagnostic full readback mismatch')
        print('Supplied diagnostic dump matches exactly.')
    if args.restored:
        require(get(args.restored,SIZE)==base,'Restoration full readback mismatch')
        print('Supplied restoration dump matches exactly.')
    print('Offline file comparison only. Physical provenance, independent media, eFuses and authorization require separate review.')
if __name__=='__main__':
    main()
