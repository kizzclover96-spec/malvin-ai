import { studioEvidence } from '../../../studio/capabilities';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { FlaskConical, Mic, Play, Send, Volume2 } from 'lucide-react';
import { playSequence } from '../../../studio/audio';
import { evaluateRules, type EngineOutput, type RuleFire } from '../../../studio/engine';
import { toDeviceAssistant } from '../../../studio/package';
import type { DeviceStatus, SensorState, VoiceClip } from '../../../studio/types';
import { Badge, Button, Card, Field, Pill, TextInput, Toggle } from '../ui';
import type { PanelProps } from './types';
import { createStudioIntelligence } from '../../../studio/aic/studio';
import { voiceClipKey } from '../../../voice-scripts/clipKey';
import {localBrowserRecognizer,type LocalBrowserRecognition} from '../../../studio/speech/browser';
import {DEFAULT_AUDIO_COORDINATOR} from '../../../studio/speech/controller';
import {AleXBehavioralEngine,DEFAULT_BEHAVIOR,personalityForPreset} from '../../../studio/behavior/engine';
import {WorkingConversation} from '../../../studio/ami/working';
import {AKE_ROLES} from '../../../studio/ake/types';
import {BEHAVIOR_EVENTS,type BehaviorDecision,type BehaviorInput} from '../../../studio/behavior/types';

interface Line {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  source?: string;
  engine?: EngineOutput;
}

export default function TestPanel({ config, clips, accountId }: PanelProps) {
  const assistant = useMemo(() => toDeviceAssistant(config), [config]);
  const [behaviorEnabled,setBehaviorEnabled]=useState(true),[cyclesEnabled,setCyclesEnabled]=useState(false);
  const [humorEnabled,setHumorEnabled]=useState(true),[sarcasmEnabled,setSarcasmEnabled]=useState(false);
  const [behaviorDecision,setBehaviorDecision]=useState<BehaviorDecision|null>(null);
  const [behaviorEvent,setBehaviorEvent]=useState<BehaviorInput['event']>('greeting');
  const behavior=useMemo(()=>{
    const epoch=crypto.randomUUID(),roleId=AKE_ROLES.find(r=>r===config.role.id)??'personal-companion';
    const current=()=>({ownerId:accountId,assistantId:config.id,epoch,modeId:config.intelligenceModeId,roleId,utcOffsetMinutes:-new Date().getTimezoneOffset()});
    const working=new WorkingConversation(()=>({ownerId:accountId,assistantId:config.id,authorizationEpoch:epoch}));
    const personality=personalityForPreset(config.identity.personality);
    if(!humorEnabled)personality.humor=0;
    personality.sarcasmTolerance=sarcasmEnabled?.4:0;
    const engine=new AleXBehavioralEngine({current},personality,{...DEFAULT_BEHAVIOR,enabled:behaviorEnabled,cyclesEnabled,banter:humorEnabled&&sarcasmEnabled});
    return {engine,working,stamp:()=>epoch,onDecision:setBehaviorDecision};
  },[accountId,config.id,config.role.id,config.intelligenceModeId,config.identity.personality,behaviorEnabled,cyclesEnabled,humorEnabled,sarcasmEnabled]);
  const intelligence = useMemo(() => createStudioIntelligence(config, assistant, accountId,behavior), [config, assistant, accountId,behavior]);
  useEffect(()=>{setBehaviorDecision(null);return()=>{behavior.engine.reset();behavior.working.clear();};},[behavior]);
  const requestController = useRef<AbortController | null>(null);
  useEffect(() => () => requestController.current?.abort(), [intelligence]);
  const [lines, setLines] = useState<Line[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [listening, setListening] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState('');

  const [hrOn, setHrOn] = useState(true);
  const [hr, setHr] = useState(76);
  const [spo2On, setSpo2On] = useState(false);
  const [spo2, setSpo2] = useState(97);
  const [status, setStatus] = useState<DeviceStatus>({ sensorsOk: true, heartRateSensorOk: true });
  const [events, setEvents] = useState<RuleFire[]>([]);

  const lastIntent = useRef<string | null>(null);
  const variant = useRef(0);
  const fired = useRef<Record<string, number>>({});
  const nextId = useRef(1);
  const recognition = useRef<LocalBrowserRecognition | null>(null);
  const audioRelease=useRef<(()=>void)|null>(null);
  const recognitionRequest=useRef<AbortController|null>(null);
  const playbackRequest=useRef<AbortController|null>(null);

  useEffect(() => () => {playbackRequest.current?.abort();recognitionRequest.current?.abort();recognitionRequest.current=null;recognition.current?.stop();recognition.current=null;audioRelease.current?.();audioRelease.current=null;}, [intelligence]);

  const sensors: SensorState = { heart_rate: hrOn ? hr : null, spo2: spo2On ? spo2 : null };

  const speakReply = (text: string) => {
    if(text)setVoiceNotice('Dynamic speech matching the selected voice is not configured. The text reply remains available; no substitute voice was used.');
  };

  const speak = (text: string, engine?: EngineOutput) => {
    const recorded = engine?.speech.map((part) => clips.get(voiceClipKey(config.identity.voicePackId, part.key)))
      .filter((clip): clip is VoiceClip => !!clip) ?? [];
    if (engine && recorded.length === engine.speech.length && recorded.length > 0) {
      try{const release=DEFAULT_AUDIO_COORDINATOR.acquire(crypto.randomUUID()),controller=new AbortController();playbackRequest.current=controller;void playSequence(recorded,config.identity.speakingSpeed,controller.signal).finally(()=>{release();if(playbackRequest.current===controller)playbackRequest.current=null;}).catch(()=>{if(!controller.signal.aborted)setVoiceNotice('Selected voice playback failed.');});}catch{setVoiceNotice('Audio is busy. Stop listening or playback before trying again.');}
      return;
    }
    speakReply(text);
  };

  const checkRules = (s: SensorState) => {
    const hits = evaluateRules(assistant, s, status, Date.now(), fired.current);
    if (hits.length) setEvents((e) => [...hits, ...e].slice(0, 6));
  };

  const submitText = async (value: string, source: 'text' | 'voice' = 'text') => {
    const text = value.trim();
    if (!text || busy) return;
    setInput('');
    setVoiceNotice('');
    const userLine: Line = { id: nextId.current++, role: 'user', text };
    setLines((l) => [...l, userLine]);

    setBusy(true);
    const controller = new AbortController();
    requestController.current = controller;
    try {
      const output = await intelligence.run({
        requestId: crypto.randomUUID(), source,
        input: { text, sensors, status, lastIntent: lastIntent.current, variant: variant.current++ },
        allowCloud: config.intelligenceModeId === 'spindle_0_3',
        history: [...lines, userLine].map(line => ({ role: line.role, text: line.text })),
      }, controller.signal);
      if (controller.signal.aborted) return;
      behavior.working.observe(text.slice(0,500));
      const event:BehaviorInput['event']=output.status!=='answered'?'failure':/^(hi|hello|hey)[!.]?$/i.test(text)?'greeting':'ordinary';
      setBehaviorDecision(behavior.engine.evaluate({event,safety:false,acknowledged:false,working:behavior.working.snapshot()}));
      if (output.engineOutput?.matched) lastIntent.current = output.engineOutput.matched;
      const usage = output.cloudUsage;
      const replySource = usage ? `Cloud · ${usage.model ?? 'AI'} · ${usage.vins} Cloud Vins used · ${usage.remaining} remaining`
        : output.engineOutput?.matched ? 'Browser commands' : output.layer === 'local_reasoning' ? 'Desktop reasoning' : `Browser · ${output.code ?? output.layer}`;
      setLines(current => [...current, { id: nextId.current++, role: 'assistant', text: output.reply, source: replySource, engine: output.engineOutput }]);
      if (autoSpeak) speak(output.reply, output.engineOutput);
    } finally { setBusy(false); }
  };

  const send = (e: FormEvent) => {
    e.preventDefault();
    void submitText(input);
  };

  const toggleListening = async () => {
    if(recognitionRequest.current){recognitionRequest.current.abort();recognitionRequest.current=null;recognition.current?.stop();recognition.current=null;audioRelease.current?.();audioRelease.current=null;setListening(false);return;}
    if (recognition.current) {
      recognition.current.stop();
      return;
    }
    const language = config.profile.language.trim().toLowerCase();
    const languageCodes: Record<string, string> = { english: 'en-US', german: 'de-DE', french: 'fr-FR', spanish: 'es-ES', italian: 'it-IT', portuguese: 'pt-PT', dutch: 'nl-NL' };
    if(config.intelligenceModeId==='basic'){setVoiceNotice('Basic requires the installed bounded offline command recognizer. Browser dictation is not used as a substitute.');return;}
    const request=new AbortController();recognitionRequest.current=request;let release:(()=>void)|undefined;
    const finish=()=>{release?.();if(recognitionRequest.current===request){recognitionRequest.current=null;recognition.current=null;audioRelease.current=null;setListening(false);}};
    let speech:LocalBrowserRecognition|null;
    try{release=DEFAULT_AUDIO_COORDINATOR.acquire(crypto.randomUUID());audioRelease.current=release;setListening(true);setVoiceNotice('Checking installed offline recognition…');speech=await localBrowserRecognizer(languageCodes[language]??(language.includes('-')?language:'en-US'));}
    catch{finish();if(!request.signal.aborted)setVoiceNotice('Offline recognition could not initialize, or audio is busy.');return;}
    if(request.signal.aborted){finish();return;}
    if(!speech){finish();setVoiceNotice('An approved offline recognizer/language is not installed in this browser. Network recognition was not started.');return;}
    speech.onresult = (event) => {
      const result=event.results[0],transcript=result?.[0]?.transcript?.trim();
      if(request.signal.aborted)return;
      if(result?.isFinal===true&&transcript&&result[0].confidence>=.85){speech?.stop();finish();void submitText(transcript,'voice');}
      else setVoiceNotice('Speech was incomplete or uncertain. Please try again.');
    };
    speech.onerror = (event) => setVoiceNotice(event.error === 'not-allowed' ? 'Microphone access was blocked. Allow microphone access in your browser settings.' : `Voice input stopped: ${event.error}.`);
    speech.onend = finish;
    recognition.current = speech;
    setVoiceNotice('Listening… speak your message.');
    setListening(true);
    try{speech.start();}catch{finish();setVoiceNotice('Offline microphone recognition failed to start.');}
  };

  return (
    <>
      <Card title="Test your assistant" icon={<FlaskConical size={18} />} subtitle={studioEvidence.preview}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#F5F8FC] px-4 py-3">
          <div>
            <div className="text-[0.88rem] font-semibold">Spoken replies</div>
            <div className="text-[0.78rem] text-[rgba(11,18,32,0.58)]">Selected-pack recordings play when every response part is available. No substitute voice is used.</div>
          </div>
          <Toggle checked={autoSpeak} onChange={setAutoSpeak} label="Speak replies automatically" />
        </div>
        <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
          <div className="flex min-h-[420px] flex-col rounded-2xl border border-[rgba(11,18,32,0.08)] bg-[#F5F8FC]">
            <div className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
              {lines.length === 0 && (
                <p className="py-10 text-center text-[0.88rem] text-[rgba(11,18,32,0.5)]">
                  Try “hello”, “what’s my heart rate?”, “who am I?” or “turn on haptics”.
                  {config.intelligence === 'connected' && ' Local answers are preferred. Cloud responses require backend authorization.'}
                  {config.intelligence !== 'basic' && ' Desktop model preview requires a separately configured local runtime; models are not bundled or transferred to NeuralSpine.'}
                </p>
              )}
              {lines.map((l) => (
                <div key={l.id} className={`flex ${l.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-[0.92rem] ${l.role === 'user' ? 'bg-[#2F6FE0] text-white' : 'border border-[rgba(11,18,32,0.08)] bg-white'}`}>
                    <div>{l.text}</div>
                    {l.role === 'assistant' && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[0.72rem] text-[rgba(11,18,32,0.55)]">
                        <span>{l.source}</span>
                        {l.engine?.matched && <Pill>{l.engine.matched}</Pill>}
                        {l.engine && l.engine.score > 0 && <span>match {(l.engine.score * 100).toFixed(0)}%</span>}
                        {l.engine && l.engine.reason !== 'matched' && l.engine.reason !== 'followup' && <Badge tone="warn">{l.engine.reason}</Badge>}
                        {l.engine?.actions.map((a, i) => <Badge key={i} tone="info">{a.type}{a.value ? `: ${a.value}` : ''}</Badge>)}
                        {l.engine && (() => {
                          return (
                            <button type="button" onClick={() => speak(l.text, l.engine)}
                              className="ml-auto inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold text-[#2F6FE0] hover:bg-[rgba(47,111,224,0.08)]"
                              title="Play this reply aloud">
                              <Volume2 size={12} /> Speak
                            </button>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                </div>
              ))}
              {busy && <p className="text-[0.82rem] text-[rgba(11,18,32,0.5)]">Processing…</p>}
            </div>
            <form onSubmit={send} className="flex gap-2 border-t border-[rgba(11,18,32,0.08)] bg-white p-3">
              <TextInput value={input} onChange={(e) => setInput(e.target.value)} placeholder={`Say something to ${config.identity.name || 'your assistant'}…`} aria-label="Message" />
              <Button type="button" aria-label={listening ? 'Stop listening' : 'Speak to Ale-X'} title={listening ? 'Stop listening' : 'Speak to Ale-X'} onClick={toggleListening} variant={listening ? 'primary' : 'secondary'}><Mic size={16} /></Button>
              <Button type="submit" variant="primary" disabled={busy || !input.trim()}><Send size={16} /> Send</Button>
            </form>
            {voiceNotice && <p role="status" className="border-t border-[rgba(11,18,32,0.06)] bg-white px-3 pb-3 text-[0.78rem] text-[rgba(11,18,32,0.6)]">{voiceNotice} Voice recognition availability and network requirements depend on your browser.</p>}
          </div>

          <div className="space-y-4 rounded-2xl border border-[rgba(11,18,32,0.08)] p-4">
            <h4 className="malvin-display text-[0.95rem] font-semibold">Simulated sensors</h4>
            <Toggle checked={hrOn} onChange={(v) => { setHrOn(v); if (v) checkRules({ ...sensors, heart_rate: hr }); }} label="Heart rate reading" description={hrOn ? 'The sensor has a reading.' : 'No reading: Ale-X must say it is unavailable.'} />
            <Field label={`Heart rate: ${hr} BPM`}>
              <input type="range" min={40} max={200} value={hr} disabled={!hrOn} className="w-full accent-[#2F6FE0]"
                onChange={(e) => { const v = Number(e.target.value); setHr(v); checkRules({ ...sensors, heart_rate: v }); }} />
            </Field>
            <Toggle checked={spo2On} onChange={setSpo2On} label="Blood oxygen reading" description="Off matches the current firmware, which cannot measure it yet." />
            <Field label={`Blood oxygen: ${spo2}%`}>
              <input type="range" min={85} max={100} value={spo2} disabled={!spo2On} onChange={(e) => setSpo2(Number(e.target.value))} className="w-full accent-[#2F6FE0]" />
            </Field>
            <Toggle checked={status.heartRateSensorOk} onChange={(v) => setStatus((s) => ({ ...s, heartRateSensorOk: v, sensorsOk: v }))} label="Heart rate sensor online" />

            {config.intelligence !== 'basic' && (
              <div className="border-t border-[rgba(11,18,32,0.07)] pt-3">
                <h4 className="malvin-display mb-2 text-[0.88rem] font-semibold">Rule events</h4>
                {events.length === 0 ? (
                  <p className="text-[0.8rem] text-[rgba(11,18,32,0.5)]">Move the heart rate past a rule threshold to see it fire.</p>
                ) : (
                  <ul className="space-y-1.5 text-[0.8rem]">
                    {events.map((ev, i) => (
                      <li key={i} className="rounded-lg bg-[rgba(47,111,224,0.07)] px-2.5 py-1.5">
                        <strong>{ev.rule.name}</strong> · {ev.rule.action}{ev.say ? `: “${ev.say.reply}”` : ` (${ev.rule.param})`}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>
      </Card>
      <Card title="Behavior preview" subtitle="Temporary local style only. Learning remains gated until transfer, phone pairing and local memory initialization.">
        <div className="space-y-3">
          <Toggle label="Simulated expressions" checked={behaviorEnabled} onChange={setBehaviorEnabled} description="Changes communication style; never processing speed, accuracy or permissions." />
          <Toggle label="Time-dependent style" checked={cyclesEnabled} onChange={setCyclesEnabled} description="Optional local-time cycle. No biological fatigue or genuine emotions are implied." />
          <Toggle label="Allow gentle humor" checked={humorEnabled} onChange={setHumorEnabled} />
          <Toggle label="Allow mild banter" checked={sarcasmEnabled} onChange={setSarcasmEnabled} description="Off by default. Failed commands and recognition errors never trigger blame." />
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Preview context"><select aria-label="Behavior preview context" className="rounded-lg border border-slate-300 bg-white p-2 text-slate-900" value={behaviorEvent} onChange={e=>setBehaviorEvent(e.target.value as BehaviorInput['event'])}>{BEHAVIOR_EVENTS.map(event=><option key={event} value={event}>{event.replaceAll('_',' ')}</option>)}</select></Field>
            <Button onClick={()=>setBehaviorDecision(behavior.engine.evaluate({event:behaviorEvent,safety:false,acknowledged:false,working:behavior.working.snapshot()}))}>Preview style</Button>
            <Button onClick={()=>{behavior.engine.reset();behavior.working.clear();setBehaviorDecision(null);}}>Reset behavior</Button>
          </div>
          {behaviorDecision&&<div role="status" className="rounded-xl bg-slate-100 p-3 text-sm text-slate-800"><strong>{behaviorDecision.expression} · {behaviorDecision.tone}</strong><p>{behaviorDecision.reasons.join(' · ')||'Stable personality defaults'}</p><p>Speech expression is metadata. Native expressive synthesis and visual rendering are not validated.</p></div>}
        </div>
      </Card>
      <p className="flex items-center gap-2 px-1 text-[0.8rem] text-[rgba(11,18,32,0.5)]">
        <Play size={12} /> The speaker button plays response recordings bundled from the selected developer voice pack when they are available.
      </p>
    </>
  );
}
