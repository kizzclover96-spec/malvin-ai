# Explicit developer setup for free official tools; never downloads language-model weights.
from pathlib import Path
import xml.etree.ElementTree as ET,hashlib,zipfile,json,os,subprocess,argparse
parser=argparse.ArgumentParser();parser.add_argument('--artifacts-root',default='.local/system-eval/phase5-20261210');parser.add_argument('--sdk-root',default=str(Path(os.environ['LOCALAPPDATA'])/'Android/Sdk'));args=parser.parse_args();base=Path(args.artifacts_root).resolve();base.mkdir(parents=True,exist_ok=True);sdk=Path(args.sdk_root).resolve()
def download(url,file,checksum=None,algorithm='sha1'):
 if not file.exists():
  subprocess.run(['node',str(Path(__file__).with_name('download-official-inference-tool.mjs')),url,str(file)],check=True,timeout=900,creationflags=subprocess.CREATE_NO_WINDOW)
 h=hashlib.new(algorithm)
 with file.open('rb') as f:
  while data:=f.read(1024*1024):h.update(data)
 if checksum:assert h.hexdigest()==checksum,'Official package checksum mismatch: '+file.name
 return {'url':url,'bytes':file.stat().st_size,algorithm:h.hexdigest()}
def unpack(file,target,prefix=''):
 assert not target.exists(),'Refusing to overwrite '+str(target)
 target.mkdir(parents=True)
 with zipfile.ZipFile(file) as z:
  for info in z.infolist():
   name=info.filename
   if prefix:
    assert name.startswith(prefix);name=name[len(prefix):]
   if not name:continue
   out=(target/name).resolve();assert out.is_relative_to(target.resolve())
   if info.is_dir():out.mkdir(parents=True,exist_ok=True)
   else:
    out.parent.mkdir(parents=True,exist_ok=True)
    with z.open(info) as src,out.open('wb') as dst:
     while chunk:=src.read(1024*1024):dst.write(chunk)
report={}
ndk=sdk/'ndk/30.0.16248370'
report['ndk']=download('https://dl.google.com/android/repository/android-ndk-r30-windows.zip',base/'android-ndk-r30-windows.zip','9bf167a1985fa7d4a036186b78f702eab9179408')
if not ndk.exists():unpack(base/'android-ndk-r30-windows.zip',ndk,'android-ndk-r30/')
print('Verified official NDK r30',flush=True)
download('https://dl.google.com/android/repository/repository2-1.xml',base/'android-repository.xml');tree=ET.fromstring((base/'android-repository.xml').read_bytes())
package=next(x for x in tree if x.tag.endswith('remotePackage') and x.attrib.get('path')=='cmake;3.22.1')
archive=next(x for x in package.iter('archive') if x.findtext('host-os')=='windows');complete=archive.find('complete');url='https://dl.google.com/android/repository/'+complete.findtext('url');checksum=complete.findtext('checksum')
report['cmake']=download(url,base/'cmake-3.22.1-windows.zip',checksum)
cmake=sdk/'cmake/3.22.1'
if not cmake.exists():unpack(base/'cmake-3.22.1-windows.zip',cmake)
print('Verified official CMake/Ninja',flush=True)
commit='1579b02545274244eb159d204218d8dfab37baf0'
report['llamaSource']=download('https://codeload.github.com/ggml-org/llama.cpp/zip/'+commit,base/'llama-source.zip',algorithm='sha256')
source=base/'llama-source'
if not source.exists():unpack(base/'llama-source.zip',source,'llama.cpp-'+commit+'/')
report['llamaCommit']=commit
(base/'native-tools.json').write_text(json.dumps(report,indent=2));print(json.dumps(report,indent=2))
