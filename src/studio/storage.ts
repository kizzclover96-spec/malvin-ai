// Ale-X setup stays browser-local; authenticated account access is managed by Firebase Auth.

import { defaultConfig, defaultIntents, defaultProfile } from './defaults';
import type { AssistantConfig, VoiceClip } from './types';
import { INTELLIGENCE_MODE_VERSION, legacyModeFor, modeIdForLegacy } from './intelligence';
import {validNeuralFrame} from '../../supabase/functions/_shared/neuralframe';

const CONFIG_KEY = 'malvin.studio.config.v1';
const LAST_DEPLOY_KEY = 'malvin.studio.lastDeploy';
const DB_NAME = 'malvin-studio';
const STORE = 'voice';

const localOwner = (ownerId = 'local-demo') => typeof ownerId === 'string' && ownerId.length > 0 && ownerId.length <= 128 ? ownerId : 'local-demo';
const scopedKey = (key: string, ownerId?: string) => `${key}:${encodeURIComponent(localOwner(ownerId))}`;

/* ---- config ------------------------------------------------------------ */

export function loadConfig(ownerId = 'local-demo'): AssistantConfig {
  const base = defaultConfig();
  try {
    const raw = localStorage.getItem(scopedKey(CONFIG_KEY, ownerId));
    if (!raw) return base;
    const p = JSON.parse(raw) as Partial<Omit<AssistantConfig, 'schema'>> & { schema?: 1 | 2; emergencyContacts?: unknown };
    if (p.schema !== 1 && p.schema !== 2) return base;
    const needsMigration = p.schema === 1 || Object.prototype.hasOwnProperty.call(p, 'emergencyContacts');
    // Drop legacy Studio-managed personal contacts before returning or saving
    // the migrated configuration. Keep all unrelated identity/settings intact.
    delete p.emergencyContacts;
    const identity = { ...base.identity, ...p.identity };
    // Keep an existing default configuration aligned with the Ale-X rename
    // without replacing a name or wake word the owner has customized.
    if (identity.name === 'Anthony') identity.name = 'Ale-X';
    if (identity.wakeWord === 'Hey Anthony') identity.wakeWord = 'Hey Ale-X';
    // Older studio versions stored voice clips per user. Those ids are not
    // developer-pack ids, so require a current pack selection after migration.
    if (!p.identity?.voicePackVersion) {
      identity.voicePackId = '';
      identity.voicePackVersion = '';
    }
    const settingsByRole: NonNullable<AssistantConfig['role']>['settingsByRole'] = {};
    if (p.role?.settingsByRole && typeof p.role.settingsByRole === 'object') {
      for (const [roleId, settings] of Object.entries(p.role.settingsByRole)) {
        if (!/^[a-z0-9-]{1,48}$/.test(roleId) || !settings || typeof settings !== 'object') continue;
        const cleanSettings: NonNullable<AssistantConfig['role']>['settingsByRole'][string] = {};
        for (const [key, setting] of Object.entries(settings)) {
          if (!/^[a-z][a-z0-9_]{0,47}$/.test(key) || !setting || typeof setting !== 'object' || typeof setting.value !== 'string') continue;
          cleanSettings[key] = {
            value: setting.value.slice(0, 500),
            onDevice: setting.onDevice === true,
            shareWithCloud: setting.shareWithCloud === true,
          };
        }
        settingsByRole[roleId] = cleanSettings;
      }
    }
    const allowedModeIds = ['basic', 'spindle_0_2', 'spindle_0_3'] as const;
    const modeId = allowedModeIds.includes(p.intelligenceModeId as typeof allowedModeIds[number])
      ? p.intelligenceModeId!
      : modeIdForLegacy(p.intelligence);
    const savedControl = p.deviceControl;
    const allowedOperatingSystems = ['unselected', 'windows', 'macos', 'linux', 'android', 'ipados'] as const;
    const allowedLayouts = ['en_us_qwerty', 'de_de_qwertz'] as const;
    const savedOwnership = p.ownership;
    const safeDevId = typeof savedOwnership?.ownerAccountId === 'string' && /^dev-[0-9a-f-]{36}$/i.test(savedOwnership.ownerAccountId)
      ? savedOwnership.ownerAccountId : base.ownership.ownerAccountId;
    const ownership: AssistantConfig['ownership'] = {
      ...base.ownership,
      ownerAccountId: safeDevId,
      // Local storage is not an authority for production account or device ownership.
      ownerAccountType: 'development',
      ownerAssociationStatus: 'development_unverified',
      deviceId: null,
      deviceAssociationStatus: 'awaiting_device_association',
      smartphoneAuthorizationStatus: 'not_authorized',
      configurationVersion: Number.isSafeInteger(savedOwnership?.configurationVersion) && (savedOwnership?.configurationVersion ?? 0) > 0 ? savedOwnership!.configurationVersion! : 1,
      packageSchemaVersion: 1,
      createdAt: typeof savedOwnership?.createdAt === 'string' ? savedOwnership.createdAt : base.ownership.createdAt,
      lastConfigurationUpdateAt: typeof savedOwnership?.lastConfigurationUpdateAt === 'string' ? savedOwnership.lastConfigurationUpdateAt : base.ownership.lastConfigurationUpdateAt,
      installationStatus: ['not_installed', 'installed', 'unknown'].includes(savedOwnership?.installationStatus ?? '') ? savedOwnership!.installationStatus! : 'not_installed',
      installedAt: typeof savedOwnership?.installedAt === 'string' && savedOwnership?.installationStatus === 'installed' ? savedOwnership.installedAt : null,
    };
    // Local storage can remember that an install was confirmed, but it cannot
    // self-assert owner, device, phone, revocation, or transfer verification.
    ownership.lifecycleStatus = ownership.installationStatus === 'installed' ? 'awaiting_device_association' : 'created_not_installed';
    const migrated: AssistantConfig = {
      ...base,
      ...p,
      schema: 2,
      neuralFrame:validNeuralFrame(p.neuralFrame)?p.neuralFrame:undefined,
      id: typeof p.id === 'string' && /^[0-9a-f-]{36}$/i.test(p.id) ? p.id : base.id,
      ownership,
      intelligence: legacyModeFor(modeId),
      intelligenceModeId: modeId,
      intelligenceModeVersion: typeof p.intelligenceModeVersion === 'string' ? p.intelligenceModeVersion : INTELLIGENCE_MODE_VERSION,
      vinPolicyVersion: Number.isInteger(p.vinPolicyVersion) && (p.vinPolicyVersion ?? 0) > 0 ? p.vinPolicyVersion! : 1,
      analyticsConsent: {
        status: ['unset', 'granted', 'denied'].includes(p.analyticsConsent?.status ?? '') ? p.analyticsConsent!.status : 'unset',
        updatedAt: typeof p.analyticsConsent?.updatedAt === 'string' ? p.analyticsConsent.updatedAt : null,
      },
      deviceControl: {
        enabled: savedControl?.enabled === true,
        operatingSystem: allowedOperatingSystems.includes(savedControl?.operatingSystem as typeof allowedOperatingSystems[number]) ? savedControl!.operatingSystem! : 'unselected',
        keyboardLayout: allowedLayouts.includes(savedControl?.keyboardLayout as typeof allowedLayouts[number]) ? savedControl!.keyboardLayout! : 'en_us_qwerty',
        permissions: {
          keyboardTextEntry: savedControl?.permissions?.keyboardTextEntry === true,
          mouseNavigation: savedControl?.permissions?.mouseNavigation === true,
          browserSearch: savedControl?.permissions?.browserSearch === true,
          applicationShortcuts: savedControl?.permissions?.applicationShortcuts === true,
          mediaPresentation: savedControl?.permissions?.mediaPresentation === true,
          multiStepWorkflows: savedControl?.permissions?.multiStepWorkflows === true,
        },
        sessionTimeoutMinutes: Number.isInteger(savedControl?.sessionTimeoutMinutes) && savedControl!.sessionTimeoutMinutes >= 1 && savedControl!.sessionTimeoutMinutes <= 60 ? savedControl!.sessionTimeoutMinutes : 10,
        requireVerbalAuthorization: true,
        requireAdditionalConfirmation: true,
      },
      identity,
      profile: {
        ...defaultProfile(),
        ...p.profile,
        onDevice: Object.fromEntries(Object.keys(defaultProfile().onDevice).map((key) => [key, true])) as typeof base.profile.onDevice,
        shareWithCloud: true,
        custom: Array.isArray(p.profile?.custom) ? p.profile!.custom.map((field) => ({ ...field, onDevice: true })) : [],
      },
      role: {
        id: typeof p.role?.id === 'string' ? p.role.id : '',
        version: typeof p.role?.version === 'string' ? p.role.version : '',
        settingsByRole,
        proactivity: ['disabled', 'minimal', 'balanced', 'active'].includes(p.role?.proactivity ?? '') ? p.role!.proactivity! : 'disabled',
        enabledTriggers: Array.isArray(p.role?.enabledTriggers) ? p.role.enabledTriggers.filter((id): id is string => typeof id === 'string') : [],
      },
      capabilities: { ...base.capabilities, ...p.capabilities },
      intents: Array.isArray(p.intents) && p.intents.length
        ? [...p.intents.map((intent) => ({ ...intent, enabled: true })), ...defaultIntents().filter((intent) => !p.intents!.some((saved) => saved.id === intent.id))]
        : base.intents,
      rules: Array.isArray(p.rules) ? p.rules : base.rules,
      connected: { ...base.connected, ...p.connected },
    };
    if (needsMigration) {
      try { localStorage.setItem(scopedKey(CONFIG_KEY, ownerId), JSON.stringify(migrated)); } catch { /* Continue with sanitized in-memory settings if storage is read-only. */ }
    }
    return migrated;
  } catch {
    return base;
  }
}

/** Applies an editable Studio change while preserving immutable Ale-X/owner identity. */
export function reviseConfig(current: AssistantConfig, change: (config: AssistantConfig) => AssistantConfig, at = new Date().toISOString()): AssistantConfig {
  const next = change(current);
  if (next === current) return current;
  return {
    ...next,
    id: current.id,
    ownership: {
      ...next.ownership,
      ownerAccountId: current.ownership.ownerAccountId,
      ownerAccountType: current.ownership.ownerAccountType,
      ownerAssociationStatus: current.ownership.ownerAssociationStatus,
      createdAt: current.ownership.createdAt,
      packageSchemaVersion: current.ownership.packageSchemaVersion,
      configurationVersion: current.ownership.configurationVersion + 1,
      lastConfigurationUpdateAt: at,
    },
  };
}

/** Record a confirmed ANTP install without pretending an unreported device ID was verified. */
export function recordInstallation(current: AssistantConfig, reportedDeviceId: string | null | undefined, at = new Date().toISOString(), associationVerified = false): AssistantConfig {
  const deviceId = associationVerified && typeof reportedDeviceId === 'string' && /^[0-9a-f-]{36}$/i.test(reportedDeviceId) ? reportedDeviceId : null;
  return {
    ...current,
    ownership: {
      ...current.ownership,
      deviceId,
      deviceAssociationStatus: deviceId ? 'associated' : 'awaiting_device_association',
      installationStatus: 'installed',
      installedAt: at,
      lifecycleStatus: deviceId ? 'installed_on_neuralspine' : 'awaiting_device_association',
    },
  };
}

export function saveConfig(c: AssistantConfig, ownerId = 'local-demo'): void {
  try {
    localStorage.setItem(scopedKey(CONFIG_KEY, ownerId), JSON.stringify(c));
  } catch {
    // storage full or blocked: the studio keeps working in memory
  }
}

/* ---- last deployment note ----------------------------------------------- */

export interface LastDeploy {
  at: number;
  via: string;
  packageVersion: string;
  sha256: string;
}

export function getLastDeploy(ownerId = 'local-demo'): LastDeploy | null {
  try {
    const raw = localStorage.getItem(scopedKey(LAST_DEPLOY_KEY, ownerId));
    return raw ? (JSON.parse(raw) as LastDeploy) : null;
  } catch {
    return null;
  }
}

export function setLastDeploy(d: LastDeploy, ownerId = 'local-demo'): void {
  try { localStorage.setItem(scopedKey(LAST_DEPLOY_KEY, ownerId), JSON.stringify(d)); } catch { /* ignore */ }
}

/* ---- voice clips (IndexedDB) -------------------------------------------- */

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  const opening = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB is unavailable.'));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open storage.'));
  });
  opening.catch(() => { dbPromise = null; });
  dbPromise = opening;
  return opening;
}

const wrap = <T,>(req: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Storage error.'));
  });

type StoredVoiceClip = VoiceClip & { ownerScope?: string; clipId?: string };

export async function listClips(ownerId = 'local-demo'): Promise<VoiceClip[]> {
  const db = await openDb();
  const rows = await wrap(db.transaction(STORE, 'readonly').objectStore(STORE).getAll() as IDBRequest<StoredVoiceClip[]>);
  const scope = localOwner(ownerId);
  return rows.filter((row) => row.ownerScope === scope || (!row.ownerScope && scope === 'local-demo'))
    .map(({ ownerScope: _ownerScope, clipId, ...clip }) => ({ ...clip, id: clipId ?? clip.id }));
}

export async function putClip(clip: VoiceClip, ownerId = 'local-demo'): Promise<void> {
  const db = await openDb();
  const scope = localOwner(ownerId);
  const stored: StoredVoiceClip = { ...clip, id: `${encodeURIComponent(scope)}::${clip.id}`, clipId: clip.id, ownerScope: scope };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(stored);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Could not save the audio clip.'));
    tx.onabort = () => reject(tx.error ?? new Error('Saving the audio clip was aborted.'));
  });
}

export async function deleteClip(id: string, ownerId = 'local-demo'): Promise<void> {
  const db = await openDb();
  await wrap(db.transaction(STORE, 'readwrite').objectStore(STORE).delete(`${encodeURIComponent(localOwner(ownerId))}::${id}`));
}

export async function clearClips(ownerId = 'local-demo'): Promise<void> {
  const db = await openDb();
  const scope = localOwner(ownerId);
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const cursor = tx.objectStore(STORE).openCursor();
    cursor.onsuccess = () => {
      const current = cursor.result;
      if (!current) return;
      const row = current.value as StoredVoiceClip;
      if (row.ownerScope === scope || (!row.ownerScope && scope === 'local-demo')) current.delete();
      current.continue();
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Could not clear audio clips.'));
  });
}

/** "Delete my data": clear only the active Malvin account's local Studio data. */
export async function wipeAll(ownerId = 'local-demo'): Promise<void> {
  try {
    localStorage.removeItem(scopedKey(CONFIG_KEY, ownerId));
    localStorage.removeItem(scopedKey(LAST_DEPLOY_KEY, ownerId));
  } catch { /* ignore */ }
  try { await clearClips(ownerId); } catch { /* ignore */ }
}
