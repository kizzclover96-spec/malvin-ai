# Rebuilds the verified native provider. No model downloads, deployment or device access.
from pathlib import Path
import subprocess,shutil,json,hashlib,os,argparse,zipfile
parser=argparse.ArgumentParser();parser.add_argument('--phone-root',required=True);parser.add_argument('--artifacts-root',default='.local/system-eval/phase5-20261210');parser.add_argument('--sdk-root',default=str(Path(os.environ['LOCALAPPDATA'])/'Android/Sdk'));args=parser.parse_args();base=Path(args.artifacts_root).resolve();sdk=Path(args.sdk_root).resolve();phone=Path(args.phone_root).resolve()
cmake=sdk/'cmake/3.22.1/bin/cmake.exe';ninja=sdk/'cmake/3.22.1/bin/ninja.exe';ndk=sdk/'ndk/30.0.16248370';source=base/'llama-source'
assert (source/'include/llama.h').is_file() and (ndk/'source.properties').is_file()
archive=base/'llama-source.zip';assert hashlib.sha256(archive.read_bytes()).hexdigest()=='67a9a937ba5b4545e480368cdd0a700cecdc61cd043b3d35ccdaf9aede3922af'
with zipfile.ZipFile(archive) as pinned:
 for entry in pinned.infolist():
  if not entry.is_dir():
   relative=entry.filename.split('/',1)[1];assert (source/relative).read_bytes()==pinned.read(entry),relative
results=[]
env={**os.environ,'GIT_CEILING_DIRECTORIES':str(base)}
for abi,variant in [('x86_64','baseline'),('x86_64','avx2'),('arm64-v8a','baseline')]:
 build=base/'native-build'/abi;build.mkdir(parents=True,exist_ok=True)
 library='alex_local_avx2' if variant=='avx2' else 'alex_local'
 args=[cmake,'-S',phone/'android/app/src/main/cpp/phase5','-B',build,'-G','Ninja','-DCMAKE_BUILD_TYPE=Release',f'-DLLAMA_SOURCE_DIR={source}',f'-DCMAKE_MAKE_PROGRAM={ninja}',f'-DCMAKE_TOOLCHAIN_FILE={ndk}/build/cmake/android.toolchain.cmake',f'-DANDROID_ABI={abi}','-DANDROID_PLATFORM=android-28','-DANDROID_STL=c++_static',f'-DALEX_LIBRARY_NAME={library}']+[f'-DGGML_{flag}={"ON" if variant=="avx2" else "OFF"}' for flag in ['SSE42','AVX','AVX2','FMA','F16C','BMI2']]
 with (base/f'native-{abi}-{variant}.log').open('w',encoding='utf-8') as log:
  subprocess.run([str(x) for x in args],stdout=log,stderr=subprocess.STDOUT,check=True,timeout=120,env=env)
  subprocess.run([str(cmake),'--build',str(build),'--target',library,'-j','4'],stdout=log,stderr=subprocess.STDOUT,check=True,timeout=1200,env=env)
 out=phone/'android/app/src/main/jniLibs'/abi/f'lib{library}.so';out.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(build/f'lib{library}.so',out)
 subprocess.run([str(ndk/'toolchains/llvm/prebuilt/windows-x86_64/bin/llvm-strip.exe'),'--strip-unneeded',str(out)],check=True,timeout=60)
 # Keep native runtime license in the application, not only in the build cache.
 licenses=phone/'android/app/src/main/assets/phase5-licenses';licenses.mkdir(parents=True,exist_ok=True);shutil.copyfile(source/'LICENSE',licenses/'llama.cpp-MIT.txt')
 for name in ['ggml/LICENSE']:
  if (source/name).is_file():shutil.copyfile(source/name,licenses/'ggml-MIT.txt')
 result={'abi':abi,'variant':variant,'bytes':out.stat().st_size,'sha256':hashlib.sha256(out.read_bytes()).hexdigest()};results.append(result);print(json.dumps(result),flush=True)
(base/'native-build.json').write_text(json.dumps({'pinnedCommit':'1579b02545274244eb159d204218d8dfab37baf0','ndk':'30.0.16248370','abis':results},indent=2))
