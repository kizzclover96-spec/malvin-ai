"""Optional isolated desktop evaluation. Synthetic licensed-catalog voice, no cloning/user audio."""
import argparse, base64, ctypes, gc, hashlib, json, os, pathlib, re, socket, subprocess, sys, time, wave, zipfile
ROOT=pathlib.Path('.local/speech-eval').resolve()
def offline(*args,**kwargs): raise RuntimeError('Network disabled during speech evaluation')
socket.socket.connect=offline
socket.create_connection=offline
os.environ['HF_HUB_OFFLINE']='1'
def extract(name,directory):
    dest=ROOT/directory;dest.mkdir(exist_ok=True)
    with zipfile.ZipFile(ROOT/name) as z:
        infos=z.infolist()
        if len(infos)>5000 or sum(i.file_size for i in infos)>200_000_000: raise RuntimeError('Archive limits')
        for i in infos:
            target=(dest/i.filename).resolve()
            if not target.is_relative_to(dest) or i.filename.startswith(('/','\\')) or ((i.external_attr>>16)&0o170000)==0o120000: raise RuntimeError('Unsafe archive path')
            if i.is_dir(): target.mkdir(parents=True,exist_ok=True);continue
            data=z.read(i);target.parent.mkdir(parents=True,exist_ok=True)
            if target.exists() and target.read_bytes()!=data: raise RuntimeError('Existing runtime differs')
            if not target.exists(): target.write_bytes(data)
    return dest
def verify():
    specs=json.loads(pathlib.Path('docs/benchmarks/milestone-6-speech-resources.json').read_text())
    for r in specs['resources']:
        b=(ROOT/r['file']).read_bytes()
        if len(b)!=r['bytes'] or hashlib.sha256(b).hexdigest()!=r['sha256']: raise RuntimeError('Resource integrity: '+r['id'])
def peak(handle=None):
    class PMC(ctypes.Structure):
        _fields_=[('cb',ctypes.c_ulong),('PageFaultCount',ctypes.c_ulong),('PeakWorkingSetSize',ctypes.c_size_t),('WorkingSetSize',ctypes.c_size_t),('QuotaPeakPagedPoolUsage',ctypes.c_size_t),('QuotaPagedPoolUsage',ctypes.c_size_t),('QuotaPeakNonPagedPoolUsage',ctypes.c_size_t),('QuotaNonPagedPoolUsage',ctypes.c_size_t),('PagefileUsage',ctypes.c_size_t),('PeakPagefileUsage',ctypes.c_size_t)]
    p=PMC();p.cb=ctypes.sizeof(p)
    h=ctypes.c_void_p(int(handle)) if handle is not None else ctypes.c_void_p(-1)
    return int(p.PeakWorkingSetSize) if ctypes.windll.psapi.GetProcessMemoryInfo(h,ctypes.byref(p),p.cb) else None
def savewav(file,data,rate):
    with wave.open(str(file),'wb') as w:w.setparams((1,2,rate,0,'NONE','not compressed'));w.writeframes(data)
def normalize(text):return re.findall(r"[a-z0-9]+",text.lower())
def edits(a,b):
    row=list(range(len(b)+1))
    for i,x in enumerate(a):
        nxt=[i+1]
        for j,y in enumerate(b):nxt.append(min(nxt[-1]+1,row[j+1]+1,row[j]+(x!=y)))
        row=nxt
    return row[-1]
def score(reference,text):
    a,b=normalize(reference),normalize(text)
    return {'wordErrors':edits(a,b),'referenceWords':len(a),'wer':edits(a,b)/max(1,len(a)),'cer':edits(' '.join(a),' '.join(b))/max(1,len(' '.join(a))),'transcript':text}
TEXTS=[('greeting','Hello Ale-X, are you ready?'),('arithmetic','Calculate five plus seven.'),('device','Turn on the light.'),('sensor','What is my heart rate?'),('battery','The battery level is forty two percent.'),('repeat','Repeat the last command.')]
def tts(cancel=False):
    import numpy as np
    from piper_tts import PiperVoice,SynthesisConfig
    start=time.perf_counter();voice=PiperVoice.load(ROOT/'en_US-hifi_tts_92-medium.onnx',use_cuda=False);load=(time.perf_counter()-start)*1000
    if cancel:
        print('MODEL_READY',flush=True)
        for chunk in voice.synthesize(('This is an authorized cancellation evaluation. '*100),SynthesisConfig()):pass
        return
    corpus=ROOT/'corpus';corpus.mkdir(exist_ok=True);rows=[];cases=[]
    for name,text in TEXTS+[('repeat_identity',TEXTS[0][1]),('rate_variant',TEXTS[0][1])]:
        start=time.perf_counter();first=None;parts=[];rate=0
        for chunk in voice.synthesize(text,SynthesisConfig(length_scale=1/1.15 if name=='rate_variant' else 1.0)):
            if first is None:first=(time.perf_counter()-start)*1000
            rate=chunk.sample_rate;parts.append(chunk.audio_int16_bytes)
        elapsed=(time.perf_counter()-start)*1000;data=b''.join(parts);samples=np.frombuffer(data,dtype='<i2').astype(np.float32)/32768;duration=len(samples)/rate
        savewav(corpus/(name+'.wav'),data,rate)
        # Explicit bounded linear resampling for STT evaluation input only.
        pcm=np.interp(np.arange(int(duration*16000))*rate/16000,np.arange(len(samples)),samples)
        pcm=np.clip(np.rint(pcm*32767),-32768,32767).astype('<i2')
        savewav(corpus/(name+'-16k.wav'),pcm.tobytes(),16000)
        rows.append({'id':name,'text':text,'timeToFirstAudioMs':first,'totalMs':elapsed,'durationSeconds':duration,'realTimeFactor':elapsed/1000/duration,'bytes':len(data),'sampleRate':rate,'peak':float(np.max(np.abs(samples))),'rms':float(np.sqrt(np.mean(samples*samples)))})
        if name not in ['repeat_identity','rate_variant']:cases.append({'id':name,'reference':text,'file':name+'-16k.wav','condition':'synthetic_clean'})
    # Deterministic noise at 10 dB SNR, truncation and repeated commands are explicit stress cases.
    with wave.open(str(corpus/'device-16k.wav'),'rb') as w:base=np.frombuffer(w.readframes(w.getnframes()),dtype='<i2').astype(np.float32)/32768
    rng=np.random.default_rng(42);noise=rng.normal(size=len(base));noise*=np.sqrt(np.mean(base*base)/10)/np.sqrt(np.mean(noise*noise));noisy=np.clip(np.rint((base+noise)*32767),-32768,32767).astype('<i2')
    savewav(corpus/'noisy.wav',noisy.tobytes(),16000);cases.append({'id':'noisy_10db','reference':TEXTS[2][1],'file':'noisy.wav','condition':'synthetic_noise_10db'})
    savewav(corpus/'incomplete.wav',(np.rint(base[:len(base)//2]*32767).astype('<i2')).tobytes(),16000);cases.append({'id':'incomplete','reference':TEXTS[2][1],'file':'incomplete.wav','condition':'deliberate_truncation_reference_is_full_phrase'})
    savewav(corpus/'repeated.wav',np.concatenate([np.rint(base*32767).astype('<i2'),np.zeros(8000,dtype='<i2'),np.rint(base*32767).astype('<i2')]).tobytes(),16000);cases.append({'id':'repeated','reference':TEXTS[2][1]+' '+TEXTS[2][1],'file':'repeated.wav','condition':'repeated_synthetic_command'})
    savewav(corpus/'silence.wav',bytes(32000),16000);cases.append({'id':'silence','reference':'','file':'silence.wav','condition':'silence_hallucination_probe'})
    (corpus/'cases.json').write_text(json.dumps(cases,indent=2));return {'engine':'piper-tts-1.9.0','voice':'hifi_tts_92','modelLoadMs':load,'cases':rows,'peakWorkingSetBytes':peak(),'nativeEmotionsValidated':False,'voiceConsistency':'same catalog speaker used; no perceptual/Spine identity validation'}
def recognize(which):
    corpus=ROOT/'corpus';cases=json.loads((corpus/'cases.json').read_text());rows=[];load=0
    if which=='vosk':
        from vosk import Model,KaldiRecognizer,SetLogLevel
        SetLogLevel(-1);directory=extract('vosk-model-small-en-us-0.15.zip','vosk');start=time.perf_counter();model=Model(str(directory/'vosk-model-small-en-us-0.15'));load=(time.perf_counter()-start)*1000
    else:
        directory=extract('whisper-bin-Win32.zip','whisper');executables=list(directory.rglob('whisper-cli.exe'))
        if len(executables)!=1:raise RuntimeError('Expected one whisper-cli.exe')
    for case in cases:
        path=corpus/case['file']
        with wave.open(str(path),'rb') as w:pcm=w.readframes(w.getnframes());duration=w.getnframes()/w.getframerate()
        start=time.perf_counter();observed=0
        if which=='vosk':
            recognizer=KaldiRecognizer(model,16000);pieces=[]
            for offset in range(0,len(pcm),8000):
                if recognizer.AcceptWaveform(pcm[offset:offset+8000]):pieces.append(json.loads(recognizer.Result()).get('text',''))
            pieces.append(json.loads(recognizer.FinalResult()).get('text',''));text=' '.join(pieces).strip()
        else:
            output=corpus/('whisper-'+case['id']);command=[str(executables[0]),'-m',str(ROOT/'ggml-tiny.en-q5_1.bin'),'-f',str(path),'-l','en','-t','4','-otxt','-of',str(output),'-nt','-np']
            p=subprocess.Popen(command,stdout=subprocess.PIPE,stderr=subprocess.PIPE,creationflags=0x08000000)
            while p.poll() is None:
                observed=max(observed,peak(p._handle) or 0)
                if time.perf_counter()-start>45:p.kill();raise RuntimeError('Whisper timeout')
                time.sleep(.02)
            out,err=p.communicate()
            if p.returncode:raise RuntimeError('Whisper failed: '+err.decode(errors='replace')[-1000:])
            text=pathlib.Path(str(output)+'.txt').read_text(encoding='utf-8-sig').strip()
        elapsed=(time.perf_counter()-start)*1000;row={**case,**score(case['reference'],text),'wallMs':elapsed,'durationSeconds':duration,'realTimeFactor':elapsed/1000/duration}
        if which=='whisper':row['observedPeakWorkingSetBytes']=observed
        rows.append(row)
    clean=[r for r in rows if r['condition']=='synthetic_clean'];return {'engine':which,'modelLoadMs':load,'cases':rows,'cleanAggregateWer':sum(r['wordErrors'] for r in clean)/sum(r['referenceWords'] for r in clean),'peakWorkingSetBytes':peak() if which=='vosk' else max(r.get('observedPeakWorkingSetBytes',0) for r in rows),'scope':'synthetic single-speaker English, not physical microphone/accent robustness'}
if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('job',choices=['tts','vosk','whisper','cancel-worker','recognize-json','speak-json']);args=parser.parse_args();verify()
    if args.job in ['recognize-json','speak-json']:
        value=json.loads(sys.stdin.read(2_000_000))
        if args.job=='recognize-json':
            from vosk import Model,KaldiRecognizer,SetLogLevel
            SetLogLevel(-1);directory=extract('vosk-model-small-en-us-0.15.zip','vosk');model=Model(str(directory/'vosk-model-small-en-us-0.15'));recognizer=KaldiRecognizer(model,16000);data=base64.b64decode(value['pcm'],validate=True)
            if not data or len(data)>960000 or len(data)%2:raise RuntimeError('PCM limit')
            recognizer.AcceptWaveform(data);result={'text':json.loads(recognizer.FinalResult()).get('text','')}
        else:
            from piper_tts import PiperVoice,SynthesisConfig
            text=value['text']
            if not isinstance(text,str) or not text or len(text)>1200:raise RuntimeError('Text limit')
            voice=PiperVoice.load(ROOT/'en_US-hifi_tts_92-medium.onnx',use_cuda=False);data=b'';rate=0
            for chunk in voice.synthesize(text,SynthesisConfig()):
                data+=chunk.audio_int16_bytes;rate=chunk.sample_rate
                if len(data)>5760000:raise RuntimeError('Output limit')
            result={'pcm':base64.b64encode(data).decode(),'rate':rate}
    else:result=tts(args.job=='cancel-worker') if args.job in ['tts','cancel-worker'] else recognize(args.job)
    if result is not None:print(json.dumps(result),flush=True)
