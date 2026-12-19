"""Offline preflight only. Never opens a device. Reject mismatched or unsafe SPIFFS trees."""
import argparse, hashlib, json, os, re, struct, subprocess
from pathlib import Path

def require(test, message):
    if not test: raise ValueError(message)

def sha(data):
    return hashlib.sha256(data).hexdigest()

def inspect_table(image, expected):
    table=image[0x8000:0x9000]
    entries=[]
    for i in range(0,0xc00,32):
        row=table[i:i+32]
        if row[:2]==b'\xeb\xeb':
            require(row[2:16]==b'\xff'*14 and hashlib.md5(table[:i]).digest()==row[16:], 'Invalid partition checksum')
            require(entries==expected and table[i+32:0xc00]==b'\xff'*(0xc00-i-32),'Unexpected original partition layout')
            return
        magic,kind,sub,offset,size,label,flags=struct.unpack('<HBBII16sI',row)
        require(magic==0x50aa and not flags,'Unknown, corrupt or encrypted layout')
        entries.append((label.rstrip(b'\0').decode('ascii'),kind,sub,offset,size))
    raise ValueError('Missing partition checksum')

ORIGINAL=[('nvs',1,2,0x9000,0x5000),('otadata',1,0,0xe000,0x2000),
          ('factory',0,0,0x10000,0x600000),('spiffs',1,130,0x610000,0x600000),
          ('model',1,130,0xc10000,0x3e0000),('coredump',1,3,0xff0000,0x10000)]

def migrate(backup, duplicate, expected, out, tool):
    require(backup.resolve()!=duplicate.resolve() and not backup.samefile(duplicate),'Independent backup files required')
    source=backup.read_bytes()
    require(len(source)==0x1000000 and sha(source)==expected.lower() and duplicate.read_bytes()==source,'Backup mismatch')
    inspect_table(source, ORIGINAL)
    version=subprocess.check_output([tool,'--version'],stderr=subprocess.STDOUT,text=True,timeout=10)
    require(all(x in version for x in ('arduino-esp32','SPIFFS_OBJ_NAME_LEN: 32','SPIFFS_OBJ_META_LEN: 4','SPIFFS_USE_MAGIC_LENGTH: 1')),'Mismatched filesystem tool')
    out.mkdir(exist_ok=False)
    out=out.resolve()
    tool=tool.resolve()
    def run(size,*args):
        p=subprocess.run([tool,'-b','4096','-p','256','-s',str(size),*args],cwd=out,capture_output=True,timeout=90)
        require(p.returncode==0 and not p.stderr.strip(),'SPIFFS tool error or warning')
        return p.stdout.decode('ascii')
    def extract(path,size,folder):
        before=sha(path.read_bytes())
        listing={}
        for line in run(size,'-l',path).splitlines():
            match=re.fullmatch(r'(\d+)\s+/([A-Za-z0-9._/-]{1,30})',line)
            require(match,'Invalid file entry or mount error')
            name=match[2]
            for part in name.split('/'):
                require(part and not part.endswith('.') and not re.fullmatch(r'(?i)(con|prn|aux|nul|com\d|lpt\d)(\..*)?',part),'Unsafe file name')
            require(name.lower() not in listing and int(match[1])<=size,'Ambiguous file name or size')
            listing[name.lower()]=int(match[1])
        require(listing and sum(listing.values())<=size,'Empty/unreadable or over-capacity filesystem requires manual review')
        folder.mkdir()
        # Windows mkspiffs prefixes the extraction directory with "./".
        run(size,'-u',folder.name,path)
        require(sha(path.read_bytes())==before,'Image modified during extraction')
        files={}
        for p in folder.rglob('*'):
            require(not p.is_symlink() and not p.is_junction() and p.resolve().is_relative_to(folder.resolve()),'Unexpected link')
            if p.is_file():
                name=p.relative_to(folder).as_posix()
                require(listing.get(name.lower())==p.stat().st_size,'Extraction differs from listing')
                files[name]=sha(p.read_bytes())
        require(len(files)==len(listing),'Missing extracted files')
        return files
    original=out/'source-spiffs.bin'
    original.write_bytes(source[0x610000:0xc10000])
    files=extract(original,0x600000,out/'original')
    target=out/'candidate-spiffs.bin'
    run(0x5f0000,'-c',out/'original',target)
    require(target.stat().st_size==0x5f0000 and extract(target,0x5f0000,out/'verified')==files,'Rebuilt file inventory changed')
    require(backup.read_bytes()==source==duplicate.read_bytes(),'Backup changed during preflight')
    report=dict(backupSha256=sha(source),candidateSha256=sha(target.read_bytes()),files=files,
                migratedOnDevice=False,activationAuthorized=False,requiresPhysicalMountValidation=True)
    (out/'verified-inventory.json').write_text(json.dumps(report,indent=2))
    print('Offline SPIFFS round trip passed for',len(files),'files. No physical writes authorized.')

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    for arg in ['backup','duplicate','out','tool']:parser.add_argument('--'+arg,type=Path,required=True)
    parser.add_argument('--sha256',required=True)
    args=parser.parse_args()
    require(args.out.is_absolute() and not args.out.resolve().is_relative_to(Path(__file__).resolve().parents[2]),'Use a new private subdirectory outside source')
    migrate(args.backup,args.duplicate,args.sha256,args.out,args.tool)
