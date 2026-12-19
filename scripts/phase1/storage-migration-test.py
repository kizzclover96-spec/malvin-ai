from pathlib import Path
import tempfile,runpy,struct,hashlib,subprocess
m=runpy.run_path(str(Path(__file__).with_name('prepare-storage-migration.py')))
tool=Path.home()/'AppData/Local/Arduino15/packages/esp32/tools/mkspiffs/0.2.3/mkspiffs.exe'
with tempfile.TemporaryDirectory() as root:
    d=Path(root)
    folder=d/'files';folder.mkdir()
    (folder/'active.dat').write_bytes(b'synthetic-slot'*160)
    (folder/'current.txt').write_bytes(b'0')
    fs=d/'fixture.bin'
    subprocess.run([tool,'-b','4096','-p','256','-s',str(0x600000),'-c',folder,fs],check=True)
    backup=d/'first.bin';other=d/'second.bin'
    def fixture(layout):
        image=bytearray(b'\xff'*0x1000000)
        table=b''.join(struct.pack('<HBBII16sI',0x50aa,*fields,label.encode(),0) for label,*fields in layout)
        table+=b'\xeb\xeb'+b'\xff'*14+hashlib.md5(table).digest()
        image[0x8000:0x8000+len(table)]=table
        image[0x610000:0xc10000]=fs.read_bytes()
        backup.write_bytes(image);other.write_bytes(image)
        return m['sha'](image)
    def denied(check):
        try:check()
        except ValueError:return
        raise AssertionError('unsafe preflight accepted')
    sha=fixture(m['ORIGINAL'])
    m['migrate'](backup,other,sha,d/'fresh',tool)
    denied(lambda:m['migrate'](backup,backup,sha,d/'dup',tool))
    denied(lambda:m['migrate'](backup,other,'00'*32,d/'hash',tool))
    other.write_bytes(b'broken')
    denied(lambda:m['migrate'](backup,other,sha,d/'broken',tool))
    wrong=fixture(m['ORIGINAL'][:-1])
    denied(lambda:m['migrate'](backup,other,wrong,d/'wrong',tool))
    print('5 storage checks passed: lossless rebuild, duplicate path, incorrect digest, divergent copy, wrong partition layout.')
