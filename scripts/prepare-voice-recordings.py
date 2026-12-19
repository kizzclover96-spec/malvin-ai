"""Developer-only WAV/M4A -> silence-separated, transcript-labeled speech assets.
Requires a local FFmpeg executable. Never infers words, consent, identity or publication approval.
"""
from pathlib import Path
import argparse,array,hashlib,json,math,shutil,subprocess,tempfile,wave
EMOTIONS={'neutral','happy','excited','calm','concerned','serious','tired','playfully_annoyed','confused','urgent'}
def run(args):
 result=subprocess.run([str(x) for x in args],capture_output=True,timeout=180)
 if result.returncode:raise ValueError('FFmpeg conversion failed: '+result.stderr.decode(errors='replace')[-1000:])
def boundaries(samples,rate=24000):
 # 20ms RMS frames; 500ms silence separates utterances. No speech or transcript prediction.
 step=rate//50;active=[]
 for start in range(0,len(samples),step):
  frame=samples[start:start+step];rms=math.sqrt(sum(v*v for v in frame)/max(1,len(frame)));active.append(rms>250)
 segments=[];begin=None;last=None
 for i,on in enumerate(active):
  if on:
   if begin is None:begin=max(0,i*step-rate//10)
   last=(i+1)*step
  if begin is not None and last is not None and (i+1)*step-last>=rate//2:
   segments.append((begin,min(len(samples),last+rate//10)));begin=last=None
 if begin is not None:segments.append((begin,min(len(samples),last+rate//10)))
 return [(a,b) for a,b in segments if b-a>=rate//10]
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('source',type=Path);p.add_argument('--labels',type=Path,required=True,help='JSON ordered labels with id,kind,transcript,emotion');p.add_argument('--rights',type=Path,required=True,help='JSON identityId,version,license');p.add_argument('--out',type=Path,required=True);p.add_argument('--ffmpeg',default=shutil.which('ffmpeg'));a=p.parse_args()
 if not a.ffmpeg:raise ValueError('Provide --ffmpeg with a trusted local FFmpeg executable')
 if a.source.suffix.lower() not in {'.wav','.m4a'} or not a.source.is_file() or a.source.stat().st_size>500*1024*1024:raise ValueError('Source must be WAV/M4A, at most 500 MiB')
 if a.out.exists():raise ValueError('Refusing to overwrite an existing output directory')
 labels=json.loads(a.labels.read_text(encoding='utf-8'));rights=json.loads(a.rights.read_text(encoding='utf-8'))
 if not isinstance(labels,list) or not labels or len(labels)>1024:raise ValueError('Labels required')
 seen=set()
 import re
 for row in labels:
  if not isinstance(row,dict) or set(row)!={'id','kind','transcript','emotion'} or not isinstance(row['id'],str) or not re.fullmatch('[a-z][a-z0-9_]{0,80}',row['id']) or row['id'] in seen or row['kind'] not in {'functional','identity_reference','emotional_reference','nonverbal'} or not isinstance(row['transcript'],str) or not row['transcript'].strip() or len(row['transcript'])>4000 or row['emotion'] is not None and row['emotion'] not in EMOTIONS or row['kind']=='emotional_reference' and row['emotion'] is None:raise ValueError('Invalid or duplicate label; exact transcripts and expression labels required')
  seen.add(row['id'])
 if not isinstance(rights,dict) or set(rights)!={'identityId','version','license'}:raise ValueError('Explicit identity and rights metadata required')
 l=rights['license']
 if not isinstance(l,dict) or set(l)!={'id','attribution','commercialRedistribution','consentReference','cloningAllowed'} or any(not isinstance(l.get(k),str) or not l[k].strip() for k in ['id','attribution','consentReference']) or any(type(l.get(k)) is not bool for k in ['commercialRedistribution','cloningAllowed']) or not isinstance(rights['identityId'],str) or not rights['identityId'].strip() or not re.fullmatch(r'\d+\.\d+\.\d+',str(rights['version'])):raise ValueError('Invalid licensing metadata')
 with tempfile.TemporaryDirectory(prefix='alex-voice-authoring-') as scratch:
  canonical=Path(scratch)/'continuous.wav';run([a.ffmpeg,'-nostdin','-v','error','-i',a.source,'-t','1800','-ac','1','-ar','24000','-c:a','pcm_s16le',canonical])
  with wave.open(str(canonical)) as w:samples=array.array('h',w.readframes(w.getnframes()))
  spans=boundaries(samples)
  if len(spans)!=len(labels):raise ValueError(f'Silence segmentation produced {len(spans)} clips but {len(labels)} labels supplied. Adjust pauses/labels; no transcript guessing performed.')
  if any(b-a>60*24000 for a,b in spans):raise ValueError('Each segment must be at most 60 seconds')
  # Stage fully, then move into a new developer output. No partially published pack.
  staging=Path(scratch)/'pack';(staging/'assets').mkdir(parents=True);assets=[]
  for row,(start,end) in zip(labels,spans):
   wav=staging/'assets'/(row['id']+'.wav')
   with wave.open(str(wav),'wb') as w:w.setparams((1,2,24000,0,'NONE','not compressed'));w.writeframes(samples[start:end].tobytes())
   file=wav
   if row['kind']=='functional':
    file=wav.with_suffix('.mp3');run([a.ffmpeg,'-nostdin','-v','error','-i',wav,'-ac','1','-ar','24000','-b:a','32k',file]);wav.unlink()
   data=file.read_bytes();assets.append({**row,'file':'assets/'+file.name,'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest(),'format':file.suffix[1:],'durationMs':round((end-start)/24),'provider':None})
  manifest={'schemaVersion':1,**rights,'review':'draft','assets':assets};(staging/'voice-assets.json').write_text(json.dumps(manifest,indent=2),encoding='utf-8')
  (staging/'segmentation.json').write_text(json.dumps({'sourceSha256':hashlib.sha256(a.source.read_bytes()).hexdigest(),'clips':[{'id':r['id'],'startMs':round(x/24),'endMs':round(y/24)} for r,(x,y) in zip(labels,spans)],'transcriptsHumanSupplied':True},indent=2))
  a.out.parent.mkdir(parents=True,exist_ok=True);shutil.copytree(staging,a.out)
 print(f'Prepared {len(assets)} draft resources. Listen, check exact transcripts/rights and approve manually before installation. No voice pack published.')
if __name__=='__main__':main()
