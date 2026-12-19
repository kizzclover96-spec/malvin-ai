"""Offline checks for bench outputs and the corresponding nm, objdump and image-info logs."""
import hashlib
from pathlib import Path
import re
import struct
import json

if not __debug__:
    raise RuntimeError("Run without -O")
here=Path(__file__).resolve().parent
repo=here.parents[2]
work=repo/'.local/p1prep'
logs=work/'evidence'
def sha(blob):
    return hashlib.sha256(blob).hexdigest()

def check_no_provisioners(nm,asm,binary):
    # Absolute ROM names alone are not references. Inspect text symbols, direct
    # references and literal pool pointers to ROM programmers.
    functions='\n'.join(re.findall(r'^[\da-f]+ [tTwW] (.+)$',nm,re.M))
    assert not re.search(r'efuse.*(?:write|program|burn|revoke|protect|batch)|secure_boot|flash_encrypt_init|nvs_flash_|phase1|initArduino|spiffs|nimble',functions,re.I)
    for symbol in ('ets_efuse_program','ets_efuse_write_key','ets_efuse_clear_program_registers'):
        addr=int(re.search(r'^([0-9a-f]+) A '+symbol+'$',nm,re.M)[1],16)
        assert struct.pack('<I',addr) not in binary and '<'+symbol+'>' not in asm

def validate(profile, boot):
    build=work/('b-'+profile)
    basename=build/'bootloader/bootloader' if boot else build/profile
    cut=0x8000 if boot else 0x600000
    binary=basename.with_suffix('.bin').read_bytes()
    prefix=profile+('-bootloader-bootloader' if boot else '-'+profile)
    nm,asm,info=[(logs/(prefix+'.'+suffix)).read_text() for suffix in ('nm','asm','image')]
    config=(basename.parent/'config/sdkconfig.h').read_text()
    assert len(binary)<=cut and binary[0]==233 and binary[12:14]==b'\x09\x00'
    assert re.search(r'Checksum: 0x\w+ \(valid\)',info)
    image_hash=re.search(r'Validation hash: ([0-9a-f]{64}) \(valid\)',info)[1]
    end=binary.rfind(bytes.fromhex(image_hash))
    assert end>0 and sha(binary[:end])==image_hash
    if not boot:
        assert sha(basename.with_suffix('.elf').read_bytes()) in info
    if profile=='diag':
        assert not re.search(r'^#define CONFIG_(?:SECURE_BOOT|SECURE_FLASH_ENC_ENABLED|SECURE_SIGNED_APPS|SECURE_ENABLE_SECURE_ROM_DL_MODE|SECURE_DISABLE_ROM_DL_MODE|BOOTLOADER_APP_ANTI_ROLLBACK|EFUSE_VIRTUAL|NVS_ENCRYPTION) 1$',config,re.M)
        check_no_provisioners(nm,asm,binary)
        if not boot:
            assert b'DIAG ONLY / no ownership / no commands' in binary
            assert sha(binary)=='03044f1b2119be8674ddf12855ba4ba88c2148ebeea218d591bad31c396a6a7f'
    else:
        for name in ('SECURE_BOOT_V2_ENABLED','SECURE_FLASH_ENCRYPTION_MODE_RELEASE','SECURE_FLASH_ENCRYPTION_AES128','SECURE_ENABLE_SECURE_ROM_DL_MODE'):
            assert '#define CONFIG_'+name+' 1\n' in config
        assert len(binary)+4096<=cut
        if boot:
            assert re.search(r'call8\s+\w+ <bootloader_before_init>\n.*call8\s+\w+ <bootloader_init>',asm)
            guard=asm.split('<bootloader_before_init>:\n',1)[1].split('\n\n')[0]
            assert 'esp_flash_encryption_enabled' in guard and 'esp_efuse_get_keypurpose_dis_write' in guard
            assert guard.count('<esp_efuse_read_field_bit>')>=3
            assert re.search(r'([a-f0-9]+):\s+\w+\s+nop.n\n.*\bj\s+\1 ',guard)
            assert not re.search(r'call.*<(?:esp_efuse_(?:write|burn|set|batch)|esp_flash_encrypt_init)',guard)
        else:
            assert re.search(r'call8\s+\w+ <phase1BenchReadRoots>',asm)
            assert not re.search(r' [tT] nvs_flash_(?:generate_keys|erase|init)\b',nm)
            hdr=(work/'secured/main/Phase1FactoryAnchors.h').read_text()
            pins=[bytes(int(n,16) for n in re.findall('0x([a-fA-F0-9]{2})',line)) for line in hdr.splitlines() if '[32]' in line]
            assert len(pins)==len(set(pins))==2 and all(len(p)==32 and any(p) and p in binary for p in pins)
            # The linked mbedTLS parser contains NUL-terminated PEM boundary strings.
            # Reject any non-literal marker, including one followed by encoded data.
            assert not re.search(rb'-----BEGIN [^\0\n]{0,40}PRIVATE KEY-----(?!\x00)',binary)
            assert b'BOOTRDN1' not in binary # application control unreachable with closed gate
    return {'size':len(binary),'sha256':sha(binary)}

factory=(logs/'existing-qio.bin').read_bytes()
assert sha(factory)=='84bb365666003b051f564d04380d0cf5d9d85c420ddafe9fc863071b49e49bfc'
check_no_provisioners((logs/'factory-loader.nm').read_text(),(logs/'factory-loader.asm').read_text(),factory)
assert (here/'diagnostic.c').read_bytes()==(work/'diag/main/diagnostic.c').read_bytes()
assert (here/'guard.c').read_bytes()==(work/'secured/bootloader_components/benchguard/guard.c').read_bytes()
assert sha((work/'b-secured/partition_table/partition-table.bin').read_bytes())=='2e0ef609aae4462ba620181c98b83bbcb3fb643c645e4ecfad0aa6131666609d'
link=(work/'secured/main/Phase1SecureBle.cpp').read_text()
for gate in ('APPLICATION','BOOTSTRAP'):
    assert 'constexpr bool PHASE1_LIVE_'+gate+'_ACTIVATION=false;' in link
assert (here/'revision.inc').read_text().strip() in link
print(json.dumps({p+('-boot' if b else '-app'):validate(p,b) for p in ['diag','secured'] for b in [False,True]},indent=2))
