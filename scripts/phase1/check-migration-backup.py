"""Read-only inspection of a full 16 MiB backup. Never reads a device or changes a partition."""
from pathlib import Path
import argparse,hashlib,json
p=argparse.ArgumentParser();p.add_argument('--flash-backup',required=True,type=Path);p.add_argument('--expected-sha256',required=True);p.add_argument('--output',required=True,type=Path);a=p.parse_args()
if a.output.exists():raise ValueError('Refusing existing review output')
image=a.flash_backup.read_bytes();digest=hashlib.sha256(image).hexdigest()
if len(image)!=0x1000000 or digest!=a.expected_sha256.lower():raise ValueError('Backup size or independently recorded checksum mismatch')
regions={'bootloader-and-legacy-state':(0,0x10000),'factory':(0x10000,0x600000),'original-spiffs':(0x610000,0x600000),'proposed-security-tail':(0xC00000,0x10000),'model':(0xC10000,0x3E0000),'coredump':(0xFF0000,0x10000)}
report={'flashBytes':len(image),'sha256':digest,'physicalWrites':False,'migrationAuthorized':False,'regions':{name:{'offset':offset,'bytes':size,'sha256':hashlib.sha256(image[offset:offset+size]).hexdigest()} for name,(offset,size) in regions.items()},'required':'Preserve original partition binary, eFuse read-only inventory and file-level SPIFFS inventory. Extract and rebuild SPIFFS for 0x5F0000 using the matching official tool; verify every file hash and capacity. Never truncate the old filesystem. Raw encrypted backups may not be portable or restorable after irreversible security changes.'}
a.output.write_text(json.dumps(report,indent=2)+'\n');print('Backup verified; migration still requires explicit approval and lossless filesystem validation.')
