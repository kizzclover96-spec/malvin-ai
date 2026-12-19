import { AISDK_MANIFEST } from '../../../studio/aisdk/manifest';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Bluetooth, Download, FlaskConical, Rocket, Usb } from 'lucide-react';
import { buildPackage, checkCompatibility, toDeviceAssistant, validateConfig, type BuiltPackage } from '../../../studio/package';
import { getLastDeploy, setLastDeploy } from '../../../studio/storage';
import { MockDevice, simulatedInfo } from '../../../studio/transfer/mockDevice';
import { SerialTransport, serialSupported } from '../../../studio/transfer/serial';
import {BleTransport,bleSupported,wirelessInstallationStatus} from '../../../studio/transfer/ble';
import {SimulatedBleTransport} from '../../../studio/transfer/simulatedBle';
import { DeployError, DeviceSession, type Progress } from '../../../studio/transfer/session';
import type { Transport } from '../../../studio/transfer/transport';
import { authorizeMssMode, authorizeOfficialPackageExport } from '../../../studio/supabase';
import { Badge, Button, Card, Field, formatBytes, IssueList, Pill, TextInput } from '../ui';
import type { PanelProps } from './types';
import { projectInstalledManifest, projectionBytes } from '../../../studio/aim/projection';

const download = (name: string, data: BlobPart, type: string) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

const bump = (v: string) => {
  const [a, b, c] = v.split('.').map((n) => Number(n) || 0);
  return `${a}.${b}.${c + 1}`;
};

export default function DeployPanel({ config, update, markInstalled, clips, device, setDevice, accountId, backendReady, go }: PanelProps) {
  const issues = useMemo(() => validateConfig(config), [config]);
  const errors = issues.filter((i) => i.level === 'error');

  const [built, setBuilt] = useState<{ pkg: BuiltPackage; sig: string } | null>(null);
  const [building, setBuilding] = useState(false);
  const [buildError, setBuildError] = useState<string | null>(null);
  const [exportRequestId, setExportRequestId] = useState(() => crypto.randomUUID());

  const sig = useMemo(
    () => JSON.stringify([toDeviceAssistant(config), config.packageVersion, config.id, [...clips.keys()].sort(), [...clips.values()].reduce((n, c) => n + (c.mp3?.byteLength ?? c.pcm.byteLength), 0)]),
    [config, clips],
  );
  const stale = !!built && built.sig !== sig;
  const phoneProjection = useMemo(() => {
    if (!built) return null;
    try { return {bytes: projectionBytes(projectInstalledManifest(built.pkg.manifest)).length, error: ''}; }
    catch { return {bytes: 0, error: 'Phone projection unavailable; the existing ANTP package is unchanged.'}; }
  }, [built]);

  const sessionRef = useRef<DeviceSession | null>(null);
  const mockRef = useRef<MockDevice | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const alive=useRef(true);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;abortRef.current?.abort();void sessionRef.current?.close().catch(()=>{});};},[]);
  const [via, setVia] = useState<string | null>(null);
  const [linkKind,setLinkKind]=useState<Transport['kind']|null>(null);
  const [connecting, setConnecting] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const [failure, setFailure] = useState<{ message: string; details: string[] } | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const last = getLastDeploy(accountId);

  const note = (m: string) => setLog((l) => [...l.slice(-30), `${new Date().toLocaleTimeString()}  ${m}`]);

  const build = async () => {
    setBuilding(true);
    setBuildError(null);
    try {
      const clearance = await authorizeMssMode(config.intelligenceModeId);
      if (!clearance.authorized) {
        const missing = clearance.requirements.filter((item) => item.required && !item.complete).map((item) => item.label).join(', ');
        throw new Error(`Malvin has not authorized this mode. Complete: ${missing || 'the security clearance checks'}.`);
      }
      setBuilt({ pkg: await buildPackage(config, clips), sig });
      setExportRequestId(crypto.randomUUID());
    } catch (e) {
      setBuildError(e instanceof Error ? e.message : 'Could not build the package.');
    } finally {
      setBuilding(false);
    }
  };

  const compat = built && device && !stale ? checkCompatibility(built.pkg.manifest, device, built.pkg.bytes.length, built.pkg.sha256) : null;

  const connect = async (kind: 'ble' | 'serial' | 'simulated') => {
    setFailure(null);
    setSuccess(null);
    setConnecting(true);
    await sessionRef.current?.close().catch(() => {});
    sessionRef.current = null;

    let transport: Transport;
    if (kind === 'serial') transport = new SerialTransport();
    else if(kind==='ble')transport=new BleTransport();
    else {
      mockRef.current ??= new MockDevice(simulatedInfo());
      transport = new SimulatedBleTransport(mockRef.current);
    }

    try {
      const s = await DeviceSession.connect(transport, (p) => note(p.message));
      if(!alive.current){await s.close();return;}
      sessionRef.current = s;
      setDevice(s.info);
      setVia(transport.label);
      setLinkKind(transport.kind);
      note(`Connected: ${s.info.hw}, firmware ${s.info.fw}.`);
    } catch (e) {
      setDevice(null);
      setVia(null);
      setLinkKind(null);
      const msg = e instanceof Error ? e.message : 'Could not connect.';
      // Cancelling the browser's device picker is not an error worth shouting about.
      if (!/cancel|no port selected|chooser/i.test(msg)) setFailure({ message: msg, details: e instanceof DeployError ? e.details : [] });
    } finally {
      setConnecting(false);
    }
  };

  const disconnect = async () => {
    await sessionRef.current?.close().catch(() => {});
    sessionRef.current = null;
    setDevice(null);
    setVia(null);
    setLinkKind(null);
    note('Disconnected.');
  };

  const install = async () => {
    const s = sessionRef.current;
    if (!s || !built || stale) return;
    if(linkKind==='ble'){setFailure({message:wirelessInstallationStatus().message,details:[]});return;}
    setFailure(null);
    setSuccess(null);
    setInstalling(true);
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      const authorizedBytes = await authorizeOfficialPackageExport(built.pkg.bytes, config.intelligenceModeId, exportRequestId);
      const done = await s.install({ ...built.pkg, bytes: authorizedBytes }, {
        signal: ac.signal,
        onProgress: (p) => { setProgress(p); if (p.stage !== 'send') note(p.message); },
      });
      setDevice({ ...s.info });
      if(linkKind!=='simulated'){
        markInstalled(s.info);
        setLastDeploy({ at: Date.now(), via: via ?? 'device', packageVersion: done.packageVersion, sha256: done.sha256 }, accountId);
      }
      setSuccess(linkKind==='simulated'?`Simulated BLE installation verified: ${done.packageVersion}. No physical device or ownership state changed.`:`Installed version ${done.packageVersion} and confirmed by the device.`);
    } catch (e) {
      const err = e instanceof DeployError ? e : null;
      setFailure({ message: err?.message ?? (e instanceof Error ? e.message : 'Install failed.'), details: err?.details ?? [] });
      note(`Failed: ${err?.code ?? 'error'}. Your previous assistant is unchanged.`);
    } finally {
      setInstalling(false);
      abortRef.current = null;
    }
  };

  const downloadAuthorized = async (name: string, type: string, manifest = false) => {
    if (!built) return;
    setBuildError(null);
    try {
      const official = await authorizeOfficialPackageExport(built.pkg.bytes, config.intelligenceModeId, exportRequestId);
      if (manifest) download(name, JSON.stringify(built.pkg.manifest, null, 2), type);
      else download(name, official as BlobPart, type);
    } catch (error) {
      setBuildError(error instanceof Error ? error.message : 'Malvin did not authorize this export.');
    }
  };

  const pct = progress && progress.total ? Math.round((progress.sent / progress.total) * 100) : 0;
  const canInstall = linkKind!=='ble' && !!device && !!built && !stale && !!compat?.ok && !installing && errors.length === 0;

  return (
    <>
      <Card title="1 · Build the package" icon={<Rocket size={18} />} subtitle="Your settings, commands and the selected developer voice pack in one file the device can verify.">
        <div className="mb-4 grid gap-4 sm:grid-cols-[180px_auto]">
          <Field label="Package version">
            <TextInput value={config.packageVersion} onChange={(e) => update((c) => ({ ...c, packageVersion: e.target.value.trim() }))} />
          </Field>
          <div className="flex items-end"><Button small onClick={() => update((c) => ({ ...c, packageVersion: bump(c.packageVersion) }))}>Bump patch</Button></div>
        </div>

        <IssueList issues={issues} empty="No problems found." />
        <div className="mt-4 space-y-1 text-[0.8rem] text-slate-600">
          <p><strong>Official export</strong> · {backendReady ? 'Account connected. MSS approval still required.' : 'Account service unavailable.'}</p>
          <p><strong>AIM v{AISDK_MANIFEST.contracts.aim}</strong> · Phone sync v{AISDK_MANIFEST.contracts.configurationSync} tested in simulation. Live ownership verification pending.</p>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Button variant="primary" onClick={build} disabled={building || errors.length > 0}>{building ? 'Building…' : built && !stale ? 'Rebuild' : 'Build package'}</Button>
          {errors.length > 0 && <span className="text-[0.82rem] text-[#B03030]">Fix the errors above first.</span>}
          {stale && <Badge tone="warn">Settings changed since the last build. Build again.</Badge>}
        </div>
        {buildError && <p role="alert" className="mt-3 text-[0.85rem] text-[#B03030]">{buildError}</p>}
        {buildError && /Malvin|MSS|clearance|security/i.test(buildError) && <Button small onClick={() => go('intelligence')}>Open AI mode security clearance</Button>}

        {built && (
          <div className="mt-5 rounded-xl bg-[#F5F8FC] p-4 text-[0.85rem]">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="ok">Valid</Badge>
              <span><strong>{formatBytes(built.pkg.bytes.length)}</strong> personalized package · version <Pill>{built.pkg.manifest.packageVersion}</Pill> · {built.pkg.sharedVoice ? `${formatBytes(built.pkg.sharedVoice.bytes.length)} shared voice library, transferred only if missing` : `${formatBytes(built.pkg.manifest.resources.reduce((sum,item)=>sum+item.size,0))} embedded audio`}</span>
            </div>
            <p className="mt-2 text-[rgba(11,18,32,0.6)]">
              Needs: {built.pkg.manifest.requires.capabilities.map((c) => <Pill key={c}>{c}</Pill>)} · integrity <Pill>{built.pkg.sha256.slice(0, 12)}…</Pill>
            </p>
            <div className="mt-3 grid gap-2 rounded-lg border border-[rgba(11,18,32,0.08)] bg-white p-3 text-[0.78rem] sm:grid-cols-2">
              <p><strong>NeuralSpine storage needed:</strong> {formatBytes(built.pkg.bytes.byteLength)} (exact ANTP file size)</p>
              <p><strong>App resources:</strong> supplied by the smartphone app separately; universal datasets are not copied into this personalized package.</p>
              <p className="sm:col-span-2"><strong>Phone configuration projection:</strong> {phoneProjection?.error || `${formatBytes(phoneProjection?.bytes ?? 0)} of metadata; excludes owner profiles, saved replies, audio payloads and security records. Authenticated device retrieval is still required.`}</p>
              <p className="sm:col-span-2">{device ? <>Connected firmware reports <strong>{formatBytes(device.storage.free)}</strong> free of its <strong>{formatBytes(device.storage.max)}</strong> configuration storage.</> : 'Connect NeuralSpine to compare the exact package size with its reported free configuration storage.'} The ESP flash chip’s advertised total capacity is not used as the available configuration-space figure.</p>
            </div>
            <details className="mt-3 rounded-lg border border-[rgba(11,18,32,0.08)] p-3">
              <summary className="cursor-pointer text-[0.82rem] font-semibold">Package manifest audit · included, missing and dependencies</summary>
              <div className="mt-3 space-y-2">
                {built.pkg.manifest.resourceAudit.map((item) => <div key={item.id} className="grid gap-1 border-t border-[rgba(11,18,32,0.06)] pt-2 text-[0.76rem] sm:grid-cols-[1.2fr_auto_auto_auto_2fr]">
                  <strong>{item.id}</strong><span>{item.destination}</span><span>{item.status}</span><span>{item.sizeBytes === null ? '—' : formatBytes(item.sizeBytes)}</span><span>{item.detail}</span>
                </div>)}
              </div>
            </details>
            {built.pkg.missing.length > 0 && (
              <p className="mt-2 text-[#7A500F]">{built.pkg.missing.length} configured response phrase{built.pkg.missing.length === 1 ? ' has' : 's have'} no developer recording in this pack. Offline responses without a matching identifier will remain silent.</p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <Button small onClick={() => void downloadAuthorized(`${config.identity.name.toLowerCase().replace(/\W+/g, '-') || 'assistant'}-${built.pkg.manifest.packageVersion}.antp`, 'application/octet-stream')}>
                <Download size={14} /> Download package
              </Button>
              <Button small onClick={() => void downloadAuthorized('manifest.json', 'application/json', true)}>
                <Download size={14} /> Download manifest (JSON)
              </Button>
            </div>
            <p className="mt-2 text-[0.78rem] text-[rgba(11,18,32,0.5)]">The package contains the personal details you marked “store on the device”. Keep the file private.</p>
          </div>
        )}
      </Card>

      <Card title="2 · Connect your device" icon={<Bluetooth size={18} />} subtitle="Bluetooth is the intended primary package route. USB remains available for diagnostics, recovery and fallback.">
        <div className="flex flex-wrap gap-3">
          <Button onClick={()=>connect('ble')} disabled={connecting||installing||!bleSupported()}><Bluetooth size={16}/> Bluetooth diagnostics</Button>
          <Button onClick={() => connect('serial')} disabled={connecting || installing || !serialSupported()}><Usb size={16} /> USB cable</Button>
          <Button variant="ghost" onClick={() => connect('simulated')} disabled={connecting || installing}><FlaskConical size={16} /> Simulated BLE install</Button>
          {device && <Button variant="danger" onClick={disconnect} disabled={installing}>Disconnect</Button>}
        </div>
        <p className="mt-3 text-[0.8rem] text-[rgba(11,18,32,0.65)]">{wirelessInstallationStatus().message} Bluetooth discovery requires a supported browser and HTTPS/loopback; no physical installation can be authorized by browser flags. Simulated installs never activate owner memory.</p>
        {!serialSupported() && (
          <p className="mt-3 text-[0.8rem] text-[rgba(11,18,32,0.55)]">
            USB is the fallback installation and recovery route. Use a compatible desktop browser for USB; the simulated BLE installer works without physical hardware. Live package writes remain subject to native owner authorization.
          </p>
        )}
        {serialSupported() && <p className="mt-3 text-[0.8rem] text-[rgba(11,18,32,0.55)]">USB remains available for diagnostics and fallback. Personalized BLE installation is the intended primary route once native security requirements are satisfied.</p>}
        {connecting && <p className="mt-3 text-[0.85rem] text-[rgba(11,18,32,0.6)]">Waiting for the device… choose it in the browser prompt.</p>}

        {device && (
          <div className="mt-5 rounded-xl bg-[#F5F8FC] p-4 text-[0.85rem]">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="ok">Connected via {via}</Badge>
              <span><Pill>{device.hw}</Pill> firmware <Pill>{device.fw}</Pill></span>
            </div>
            <p className="mt-2 text-[rgba(11,18,32,0.65)]">
              Supports {device.caps.map((c) => <Pill key={c}>{c}</Pill>)} · speaker {device.audio.out ? 'yes' : 'no'} · microphone {device.audio.in ? 'yes' : 'no'} · {formatBytes(device.storage.free)} free
            </p>
            <p className="mt-2 text-[rgba(11,18,32,0.65)]">
              Installed: {device.installed ? <>version <Pill>{device.installed.packageVersion}</Pill></> : 'no assistant yet'}
              {last && <span className="text-[rgba(11,18,32,0.45)]"> · last install from this browser {new Date(last.at).toLocaleString()}</span>}
            </p>
          </div>
        )}
        {failure && !installing && !device && (
          <div role="alert" className="mt-4 rounded-xl bg-[rgba(209,67,67,0.07)] p-4 text-[0.85rem] text-[#8F2A2A]">{failure.message}</div>
        )}
      </Card>

      <Card title="3 · Install" subtitle="The device checks, verifies and only then switches over. If anything fails, your current assistant keeps working.">
        {!device && <p className="text-[0.88rem] text-[rgba(11,18,32,0.55)]">Connect a device first.</p>}
        {device && !built && <p className="text-[0.88rem] text-[rgba(11,18,32,0.55)]">Build a package first.</p>}
        {device && stale && <p className="text-[0.88rem] text-[#7A500F]">Your settings changed. Build the package again before installing.</p>}

        {compat && (
          <div className="mb-4 space-y-2">
            {compat.blockers.map((b, i) => <p key={i} className="rounded-xl bg-[rgba(209,67,67,0.07)] px-3 py-2 text-[0.85rem] text-[#8F2A2A]">{b}</p>)}
            {compat.warnings.map((w, i) => <p key={i} className="rounded-xl bg-[rgba(183,121,31,0.09)] px-3 py-2 text-[0.85rem] text-[#7A500F]">{w}</p>)}
            {compat.ok && compat.warnings.length === 0 && <p className="text-[0.85rem] text-[#0A7A55]">Compatible with this device.</p>}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" onClick={install} disabled={!canInstall}><Rocket size={16} /> {installing ? 'Installing…' : 'Install on device'}</Button>
          {installing && <Button onClick={() => abortRef.current?.abort()}>Cancel</Button>}
        </div>

        {(installing || progress) && (
          <div className="mt-4">
            <div className="h-2.5 overflow-hidden rounded-full bg-[rgba(11,18,32,0.08)]" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded-full bg-[#2F6FE0] transition-all" style={{ width: `${progress?.stage === 'done' ? 100 : pct}%` }} />
            </div>
            <p className="mt-2 text-[0.82rem] text-[rgba(11,18,32,0.6)]">{progress?.message}</p>
          </div>
        )}
        {success && <p className="mt-4 rounded-xl bg-[rgba(14,159,110,0.09)] px-3 py-2 text-[0.88rem] font-medium text-[#0A7A55]">{success}</p>}
        {failure && device && (
          <div role="alert" className="mt-4 rounded-xl bg-[rgba(209,67,67,0.07)] p-4 text-[0.85rem] text-[#8F2A2A]">
            <p className="font-semibold">{failure.message}</p>
            {failure.details.length > 0 && <ul className="mt-1 list-disc pl-5">{failure.details.map((d, i) => <li key={i}>{d}</li>)}</ul>}
            <p className="mt-1 text-[0.8rem]">If confirmation failed, reconnect and inspect the installed state before retrying. Verification failures preserve the previous active package.</p>
          </div>
        )}
        {log.length > 0 && (
          <pre className="mt-4 max-h-44 overflow-auto rounded-xl bg-[#0B1220] p-3 font-mono text-[0.72rem] leading-relaxed text-[#C9D6F2]">{log.join('\n')}</pre>
        )}
      </Card>
    </>
  );
}
