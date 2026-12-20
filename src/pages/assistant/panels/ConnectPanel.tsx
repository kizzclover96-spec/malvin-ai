import { useEffect, useRef, useState } from 'react';
import { Copy, Download, KeyRound, Link2, RefreshCw, ShieldCheck } from 'lucide-react';
import { Badge, Button, Card, Field, TextInput, Select } from '../ui';
import type { PanelProps } from './types';
import {
  createMalvinConnection,
  generateMalvinAbp,
  getMalvinConnectRegistry,
  listMalvinConnections,
  rotateMalvinConnection,
  updateMalvinConnection,
  updateMalvinConnectionPermission,
  type MalvinApplication,
  type MalvinConnection,
} from '../../../studio/supabase';
import { createAbpDraft } from '../../../studio/abp';
import { canonicalJson } from '../../../studio/abp-contract';
import './ConnectPanel.css';
import { digitalActivationMessage } from '../../../studio/digitalActivation';
import { activateAleXDigital, getDigitalActivationStatus, type DigitalActivationStatus } from '../../../studio/supabase';
import { rolePack } from '../../../roles/registry';

export default function ConnectPanel({ accountId, backendReady, config }: PanelProps) {
  const [activation, setActivation] = useState<DigitalActivationStatus | null>(null);
  const [activating, setActivating] = useState(false);
  const activationRequest = useRef<{ key: string; id: string } | null>(null);
  const contextKey = `${accountId}:${config.id}:${config.intelligenceModeId}`;
  const currentContext = useRef(contextKey);
  currentContext.current = contextKey;
  useEffect(() => {
    setActivation(null);
    setCreatedSecret(null);
    const controller = new AbortController();
    if (backendReady) void getDigitalActivationStatus(accountId, config.id, controller.signal)
      .then(result => { if (!controller.signal.aborted) setActivation(result); })
      .catch(error => { if (!controller.signal.aborted) setMessage(digitalActivationMessage(error)); });
    return () => controller.abort();
  }, [accountId, config.id, config.intelligenceModeId, backendReady]);

  const activate = async () => {
    if (activating) return;
    if (activationRequest.current?.key !== contextKey) activationRequest.current = { key: contextKey, id: crypto.randomUUID() };
    setActivating(true);
    setMessage('');
    try {
      const result = await activateAleXDigital(accountId, config.id, config.intelligenceModeId, activationRequest.current.id);
      if (currentContext.current !== contextKey) return;
      setActivation(result);
      activationRequest.current = null;
      setMessage('Ale-X is active for digital use. You can now create a Malvin Connect API key. Speech is not included.');
    } catch (error) {
      if (currentContext.current === contextKey) setMessage(digitalActivationMessage(error));
    } finally { setActivating(false); }
  };

  const refreshActivation = async () => {
    try {
      const result = await getDigitalActivationStatus(accountId, config.id);
      if (currentContext.current === contextKey) setActivation(result);
    } catch (error) {
      if (currentContext.current === contextKey) setMessage(digitalActivationMessage(error));
    }
  };

  const [applications, setApplications] = useState<MalvinApplication[]>([]);
  const [connections, setConnections] = useState<MalvinConnection[]>([]);
  const [selectedApp, setSelectedApp] = useState('');
  const [connectionName, setConnectionName] = useState('');
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [createdSecret, setCreatedSecret] = useState<{ referenceLink: string; apiKey: string } | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [generatingId, setGeneratingId] = useState('');
  const [generatedFile, setGeneratedFile] = useState<{ fileName: string; contents: string } | null>(null);

  const refresh = async () => {
    if (!backendReady) return;
    try {
      const [registry, current] = await Promise.all([
        getMalvinConnectRegistry(accountId),
        listMalvinConnections(accountId),
      ]);
      setApplications(registry.applications);
      setConnections(current.connections);
      if (!selectedApp && registry.applications[0]) setSelectedApp(registry.applications[0].applicationId);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Malvin Connect could not load.');
    }
  };

  useEffect(() => {
    void refresh();
  }, [accountId, backendReady]);

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setMessage('Copied.');
    } catch {
      setMessage('Clipboard access was unavailable.');
    }
  };

  const create = async () => {
    const app = applications.find((item) => item.applicationId === selectedApp);
    const policy = app?.policies[0];
    if (!app || !policy || !connectionName.trim()) return;
    setCreating(true);
    setMessage('');
    try {
      const result = await createMalvinConnection(accountId, {
        connectionName: connectionName.trim(),
        applicationId: app.applicationId,
        alexId: config.id,
        policyVersion: policy.policyVersion,
      });
      setCreatedSecret({ referenceLink: result.referenceLink, apiKey: result.apiKey });
      setConnectionName('');
      setShowCreate(false);
      setMessage('API key created. Copy it now; it cannot be shown again.');
      await refresh();
    } catch (error) {
      setMessage(digitalActivationMessage(error));
    } finally {
      setCreating(false);
    }
  };

  const manage = async (connectionId: string, action: 'suspend' | 'resume' | 'revoke') => {
    setBusy(connectionId + ':' + action);
    setMessage('');
    try {
      await updateMalvinConnection(accountId, connectionId, action);
      setMessage(action === 'revoke' ? 'Connection revoked.' : `Connection ${action}d.`);
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Connection update failed.');
    } finally {
      setBusy('');
    }
  };

  const rotate = async (connectionId: string) => {
    setBusy(connectionId + ':rotate');
    setMessage('');
    try {
      const result = await rotateMalvinConnection(accountId, connectionId);
      setCreatedSecret({ referenceLink: result.referenceLink, apiKey: result.apiKey });
      setMessage('Activation credentials rotated. Copy the new API key now.');
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Credential rotation failed.');
    } finally {
      setBusy('');
    }
  };

  const setPermission = async (connection: MalvinConnection, permission: string, enabled: boolean) => {
    setBusy(connection.connectionId + ':' + permission);
    setMessage('');
    try {
      await updateMalvinConnectionPermission(accountId, connection.connectionId, permission, enabled);
      setMessage(enabled ? 'Optional permission granted.' : 'Optional permission revoked.');
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Optional permission update failed.');
    } finally {
      setBusy('');
    }
  };

  const generatePackage = async (connection: MalvinConnection) => {
    const registeredApp = applications.find((item) => item.applicationId === connection.applicationId);
    const registeredPolicy = registeredApp?.policies.find((item) => item.policyVersion === connection.policyVersion);
    const runtimeVersions = [...(registeredApp?.supportedRuntimeVersions ?? [])].sort();
    if (!registeredApp || !registeredPolicy || runtimeVersions.length === 0) {
      setMessage('The registered application runtime policy is unavailable.');
      return;
    }
    setGeneratingId(connection.connectionId);
    setMessage('');
    setGeneratedFile(null);
    try {
      const selectedRole = rolePack(config.role.id);
      const roleGuidance = selectedRole ? {
        id: selectedRole.manifest.id,
        version: selectedRole.manifest.version,
        focus: selectedRole.instructions.focus,
        principles: selectedRole.instructions.principles,
        boundaries: selectedRole.instructions.boundaries,
      } : undefined;
      const packageDraft = createAbpDraft(config, {
        connectionId: connection.connectionId,
        referenceId: connection.referenceId,
        applicationId: connection.applicationId,
        policyVersion: connection.policyVersion,
        publicCapabilities: registeredPolicy.approvedCapabilities
          .filter((capability) => capability.operational).map((capability) => capability.id),
        minimumRuntime: runtimeVersions[0],
        maximumRuntime: runtimeVersions[runtimeVersions.length - 1],
      }, undefined, roleGuidance);
      const result = await generateMalvinAbp(accountId, connection.connectionId, packageDraft);
      setGeneratedFile({
        fileName: `ale-x-${connection.applicationId.replace(/[^a-z0-9-]/gi, '-')}-${result.packageVersion}.abp`,
        contents: canonicalJson(result.package),
      });
      setMessage(`Signed package ${result.packageVersion} generated. Speech recognition and synthesis are not included.`);
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'ABP package generation failed.');
    } finally {
      setGeneratingId('');
    }
  };

  const downloadPackage = () => {
    if (!generatedFile) return;
    const url = URL.createObjectURL(new Blob([generatedFile.contents], { type: 'application/vnd.malvin.alex-bot-package+json' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = generatedFile.fileName;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const app = applications.find((item) => item.applicationId === selectedApp);
  const policy = app?.policies[0];
  const accessRestricted = activation?.digitalAccessStatus === 'suspended' || activation?.digitalAccessStatus === 'revoked';

  if (!backendReady) {
    return <Card title="Connect Ale-X to my stuff"><p className="text-sm text-[rgba(11,18,32,0.62)]">Malvin Connect requires account-connected Studio services.</p></Card>;
  }

  return (
    <div className="malvin-connect space-y-4">
      <Card title="Digital activation" subtitle="Activate Ale-X for text-based digital use without a voice pack or NeuralSpine hardware.">
        <p role="status" className="mb-3 text-sm text-[#45566E]">Server activation status: {activation?.status ?? 'Checking…'}</p>
        <p className="mb-3 text-sm text-[#45566E]">Complete security clearance in AI mode and wait for account sync before activating. Speech recognition and synthesis are not included.</p>
        {activation?.status === 'archived' && <p className="mb-3 text-sm text-[#45566E]">This identity is archived. Select an eligible assistant in Studio before activating.</p>}
        {accessRestricted && <p className="mb-3 text-sm text-[#45566E]">Digital access is {activation.digitalAccessStatus}. Contact Malvin support to resolve this restriction.</p>}
        <Button className="connect-primary" variant="primary" onClick={() => void activate()} disabled={activating || accessRestricted || !activation || activation.status === 'active' || activation.status === 'archived'}>
          {activating ? 'Activating…' : 'Activate Ale-X for digital use'}
        </Button>
        <Button className="ml-2" onClick={() => void refreshActivation()} disabled={activating}>Refresh activation status</Button>
      </Card>
      {message && <div role="status" className="rounded-xl border border-[#D5E2F3] bg-white px-4 py-3 text-sm text-[#45566E]">{message}</div>}

      {connections.length === 0 || showCreate ? (
        <Card title="Create your first API key" subtitle="Connect your existing Ale-X identity to an official Malvin application." icon={<KeyRound size={18} />}>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Connection name" hint="Use a name you recognise, such as Work Gather.">
              <TextInput value={connectionName} maxLength={80} onChange={(event) => setConnectionName(event.target.value)} placeholder="My Gather connection" />
            </Field>
            <Field label="Application">
              <Select value={selectedApp} onChange={(event) => setSelectedApp(event.target.value)}>
                {applications.map((item) => <option key={item.applicationId} value={item.applicationId}>{item.displayName}</option>)}
              </Select>
            </Field>
          </div>
          {app && policy && (
            <div className="mt-4 rounded-xl border border-[rgba(11,18,32,0.08)] bg-[#F8FAFD] p-4">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E8F0FC] text-[#2F6FE0]"><ShieldCheck size={20} /></span>
                <div>
                  <div className="font-semibold">{app.displayName}</div>
                  <p className="mt-1 text-sm leading-relaxed text-[rgba(11,18,32,0.58)]">{app.description}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {policy.requiredPermissions.map((permission) => <Badge key={permission} tone="info">{permission}</Badge>)}
                  </div>
                  <p className="mt-3 text-xs text-[rgba(11,18,32,0.55)]">Policy {policy.policyVersion} · Unimplemented Gather capabilities remain disabled.</p>
                </div>
              </div>
            </div>
          )}
          <div className="mt-4 flex justify-end">
            <Button className="connect-primary" variant="primary" onClick={() => void create()} disabled={activating || accessRestricted || activation?.status !== 'active' || creating || !connectionName.trim() || !app || !policy}>
              {creating ? 'Creating…' : 'Create API Key'}
            </Button>
          </div>
        </Card>
      ) : (
        <Card title="Connect Ale-X to my stuff" subtitle="Server-authorised application connections bound to this Ale-X identity." action={<Button small onClick={() => { setCreatedSecret(null); setShowCreate(true); }}>Create another connection</Button>}>
          <div className="space-y-3">
            {connections.map((connection) => (
              <div key={connection.connectionId} className="rounded-xl border border-[rgba(11,18,32,0.09)] p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="font-semibold">{connection.connectionName}</div>
                    <div className="mt-1 text-sm text-[rgba(11,18,32,0.58)]">{connection.applicationName} · Policy {connection.policyVersion}</div>
                  </div>
                  <Badge tone={connection.status === 'active' ? 'ok' : connection.status === 'revoked' ? 'bad' : 'neutral'}>{connection.status}</Badge>
                </div>
                <div className="mt-3 grid gap-2 text-xs text-[rgba(11,18,32,0.58)] sm:grid-cols-3">
                  <span>Created {new Date(connection.creationDate).toLocaleString()}</span>
                  <span>Installation: {connection.installationLifecycle}</span>
                  <span>Last activity: {connection.lastActivity ? new Date(connection.lastActivity).toLocaleString() : 'Never'}</span>
                </div>
                <div className="mt-3 grid gap-2 text-xs text-[rgba(11,18,32,0.58)] sm:grid-cols-3">
                  <span>Package: {connection.packageGenerationStatus}{connection.packageVersion ? ` · v${connection.packageVersion}` : ''}</span>
                  <span>Installed version: {connection.installedPackageVersion ? `v${connection.installedPackageVersion}` : 'None'}</span>
                  <span>Selected voice: {connection.selectedVoice ?? 'Not packaged'}</span>
                  {connection.packageGeneratedAt && <span>Generated: {new Date(connection.packageGeneratedAt).toLocaleString()}</span>}
                  {connection.installedAt && <span>Last installed: {new Date(connection.installedAt).toLocaleString()}</span>}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {connection.grantedPermissions.map((permission) => <Badge key={permission}>{permission}</Badge>)}
                </div>
                {connection.optionalPermissions.includes('conversation.history') && (
                  <label className="mt-4 flex max-w-2xl items-start gap-3 rounded-xl border border-[rgba(11,18,32,0.09)] bg-[#F8FAFD] p-3 text-sm">
                    <input
                      type="checkbox"
                      className="mt-1 accent-[#2F6FE0]"
                      checked={connection.grantedPermissions.includes('conversation.history')}
                      disabled={connection.status !== 'active' || connection.installationStatus !== 'installed' || busy === connection.connectionId + ':conversation.history'}
                      onChange={(event) => void setPermission(connection, 'conversation.history', event.target.checked)}
                    />
                    <span>
                      <span className="font-medium">Allow this application to retain conversation history</span>
                      <span className="mt-1 block text-xs text-[rgba(11,18,32,0.58)]">
                        History is scoped to this installation, deleted on revocation, and retained for at most 30 days. Disconnected installations cannot be remotely cleared until they reconnect.
                      </span>
                    </span>
                  </label>
                )}
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button small disabled={!connection.referenceLink} onClick={() => copy(connection.referenceLink)}><Copy size={14} /> Copy link</Button>
                  <Button small onClick={() => void generatePackage(connection)} disabled={generatingId === connection.connectionId || connection.status === 'revoked' || connection.status === 'suspended'}>
                    <RefreshCw size={14} /> {generatingId === connection.connectionId ? 'Generating…' : 'Generate/update .abp'}
                  </Button>
                  <Button small onClick={() => void rotate(connection.connectionId)} disabled={busy === connection.connectionId + ':rotate'}><RefreshCw size={14} /> Rotate</Button>
                  {connection.status === 'suspended'
                    ? <Button small onClick={() => void manage(connection.connectionId, 'resume')}>Resume</Button>
                    : <Button small disabled={connection.status === 'revoked'} onClick={() => void manage(connection.connectionId, 'suspend')}>Suspend</Button>}
                  <Button small variant="danger" disabled={connection.status === 'revoked'} onClick={() => void manage(connection.connectionId, 'revoke')}>Revoke</Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {createdSecret && (
        <Card title="Activation credentials" subtitle="The API key is shown once. Store it in the supported installation flow, not in Ale-X configuration." icon={<Link2 size={18} />}>
          <div className="space-y-3">
            {createdSecret.referenceLink && <div>
              <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-[rgba(11,18,32,0.48)]">Reference link</div>
              <div className="flex gap-2"><TextInput readOnly value={createdSecret.referenceLink} /><Button onClick={() => void copy(createdSecret.referenceLink)}><Copy size={14} /> Copy</Button></div>
            </div>}
            <div>
              <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-[rgba(11,18,32,0.48)]">API key · display once</div>
              <div className="flex gap-2"><TextInput readOnly value={createdSecret.apiKey} /><Button className="connect-primary" variant="primary" onClick={() => void copy(createdSecret.apiKey)}><Copy size={14} /> Copy</Button></div>
            </div>
            <Button variant="ghost" onClick={() => setCreatedSecret(null)}>I have copied these credentials</Button>
          </div>
        </Card>
      )}
      {generatedFile && (
        <Card title="Signed Ale-X Bot Package" subtitle={`${generatedFile.fileName} · JSON data only · speech models and executable code are not included.`} icon={<ShieldCheck size={18} />}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-[rgba(11,18,32,0.62)]">The application installer must verify the Ed25519 signature, package digest, app binding and runtime compatibility before staging.</p>
            <Button className="connect-primary" variant="primary" onClick={downloadPackage}><Download size={15} /> Download .abp</Button>
          </div>
        </Card>
      )}
    </div>
  );
}
