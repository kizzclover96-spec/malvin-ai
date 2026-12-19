import { studioEvidence } from '../../../studio/capabilities';
import SophieAttribution from '../../../voices/sophie-Voice/SophieAttribution';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Mic, Play } from 'lucide-react';
import { playSequence } from '../../../studio/audio';
import {speechVoiceProfile} from '../../../voice-scripts/speechProfiles';
import {DEFAULT_AUDIO_COORDINATOR} from '../../../studio/speech/controller';
import { voiceClipKey } from '../../../voice-scripts/clipKey';
import { DEFAULT_VOICE_PACK, VOICE_PACKS } from '../../../voice-scripts/registry';
import { Badge, Button, Card, Field, formatBytes } from '../ui';
import type { PanelProps } from './types';

export default function VoicePanel({ config, clips, update }: PanelProps) {
  const selected = VOICE_PACKS.find((pack) => pack.id === config.identity.voicePackId);
  const dynamic=selected?speechVoiceProfile(selected.id):undefined;
  const playback=useRef<AbortController|null>(null),[notice,setNotice]=useState('');
  useEffect(()=>()=>playback.current?.abort(),[selected?.id,selected?.version]);
  const loaded = useMemo(() => selected ? [...clips.values()].filter((clip) => clip.id.startsWith(`${selected.id}::`)) : [], [clips, selected]);
  const bytes = loaded.reduce((sum, clip) => sum + Math.ceil((clip.adpcm ?? clip.mp3 ?? clip.pcm).byteLength / 4) * 4, 0);
  const preview = selected && (clips.get(voiceClipKey(selected.id, 'hello')) ?? clips.get(voiceClipKey(selected.id, 'understood')));

  useEffect(() => {
    if (selected && selected.version !== config.identity.voicePackVersion) {
      update((c) => ({ ...c, identity: { ...c.identity, voicePackVersion: selected.version } }));
    } else if (!selected && DEFAULT_VOICE_PACK) {
      const pack = VOICE_PACKS.find((voice) => voice.id === DEFAULT_VOICE_PACK)!;
      update((c) => ({ ...c, identity: { ...c.identity, voicePackId: pack.id, voicePackVersion: pack.version, voiceGender: pack.gender } }));
    }
  }, [selected, update]);

  const choose = (id: string) => {
    const pack = VOICE_PACKS.find((voice) => voice.id === id);
    if (pack) update((c) => ({ ...c, identity: { ...c.identity, voicePackId: pack.id, voicePackVersion: pack.version, voiceGender: pack.gender } }));
  };

  return (
    <Card title="Voice" icon={<Mic size={18} />} subtitle="Choose a developer-maintained voice pack. Its recordings are bundled for offline playback on NeuralSpine.">
      <div className="mb-4 rounded-xl bg-[#F5F8FC] p-4 text-sm">
        <strong>{VOICE_PACKS.length} complete wearable packs · Phone speech</strong>
        <p className="mt-1 text-slate-600">{studioEvidence.speech} A matching dynamic voice is not guaranteed by a clip pack.</p>
      </div>
      {VOICE_PACKS.length > 0 ? <>
        <Field label="Choose Voice" hint="Voice packs are installed and updated by Malvin developers.">
          <select value={selected?.id ?? ''} onChange={(event) => choose(event.target.value)} className="w-full rounded-xl border border-[rgba(11,18,32,0.14)] bg-white px-3.5 py-2.5 text-[0.95rem]">
            {!selected && <option value="" disabled>Select a voice</option>}
            {VOICE_PACKS.map((pack) => <option key={pack.id} value={pack.id}>{pack.name}</option>)}
          </select>
        </Field>
        {selected && <>
          <div className="my-4 flex flex-wrap items-center gap-2">
            <Badge tone="ok">{selected.accent} · {selected.gender}</Badge>
            <Badge>Pack {selected.version}</Badge>
            <Badge>{formatBytes(bytes)} aligned audio</Badge>
          </div>
          <p className="mb-4 text-[0.86rem] text-[rgba(11,18,32,0.62)]">{selected.description}</p>
          {selected.id==='sophie'&&<details className="mb-4 text-sm"><summary>Voice credits and licences</summary><SophieAttribution/></details>}
          <Button onClick={() => {if(!preview)return;try{const release=DEFAULT_AUDIO_COORDINATOR.acquire(crypto.randomUUID()),controller=new AbortController();playback.current=controller;void playSequence([preview],1,controller.signal).finally(release).catch(()=>{if(!controller.signal.aborted)setNotice('Voice preview failed.');});}catch{setNotice('Audio is busy. Stop the active audio session before previewing.');}}} disabled={!preview}>
            <Play size={15} /> {preview ? 'Preview selected voice' : 'Loading preview'}
          </Button>
          <p role="status" className="mt-3 text-sm">{notice|| (dynamic?`Dynamic identity profile ${dynamic.version}: ${dynamic.consistency.status}. A compatible local runtime is still required.`:'Matching dynamic synthesis is not configured. No substitute voice will be selected.')}</p>
          <p className="mt-4 text-[0.8rem] leading-relaxed text-[rgba(11,18,32,0.52)]">
            Only this pack is included in a NeuralSpine transfer. {preview?.adpcm ? 'Sophie uses 16 kHz mono IMA ADPCM WAV. Installation requires firmware reporting that decoder.' : preview?.mp3 ? 'Speaker playback requires an MP3 decoder.' : 'Uncompressed clips use 16 kHz mono PCM.'}
          </p>
        </>}
      </> : <div className="rounded-xl bg-[rgba(47,111,224,0.06)] p-4 text-[0.88rem] leading-relaxed text-[rgba(11,18,32,0.72)]">
        No complete developer voice packs are available yet. A pack appears here after its `*-Voice` folder contains every recording from the shared response manifest and passes `npm run validate:voices`.
      </div>}
    </Card>
  );
}
