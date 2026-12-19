import type { AssistantConfig, DeviceControlConfig, IntelligenceModeId } from './types';
import { INTELLIGENCE_MODES, INTELLIGENCE_MODE_VERSION, VIN_POLICY_VERSION, legacyModeFor } from './intelligence.ts';

export type SavedPreferences = {
  intelligenceModeId: IntelligenceModeId;
  intelligenceModeVersion: string;
  roleId: string;
  roleVersion: string;
  vinPolicyVersion: number;
  deviceControl: DeviceControlConfig;
};
export function preferencesFor(c: AssistantConfig): SavedPreferences {
  return {
    intelligenceModeId: c.intelligenceModeId, intelligenceModeVersion: c.intelligenceModeVersion,
    roleId: c.role.id, roleVersion: c.role.version, vinPolicyVersion: c.vinPolicyVersion,
    deviceControl: c.deviceControl,
  };
}
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const invalid = (): never => { throw Error('Incompatible account preferences. Your draft is unchanged.'); };
function control(value: unknown): DeviceControlConfig {
  if (!object(value) || !object(value.permissions) || value.requireAdditionalConfirmation !== true ||
      value.requireVerbalAuthorization !== true || typeof value.enabled !== 'boolean') return invalid();
  const os = value.operatingSystem, layout = value.keyboardLayout, minutes = value.sessionTimeoutMinutes;
  if ((os !== 'unselected' && os !== 'windows' && os !== 'macos' && os !== 'linux' && os !== 'android' && os !== 'ipados') ||
      (layout !== 'en_us_qwerty' && layout !== 'de_de_qwertz') ||
      typeof minutes !== 'number' || !Number.isInteger(minutes) || minutes < 1 || minutes > 60) return invalid();
  const permissions = value.permissions;
  function flag(key: keyof DeviceControlConfig['permissions']) {
    const v = permissions[key];
    return typeof v === 'boolean' ? v : invalid();
  }
  return { enabled: value.enabled, operatingSystem: os, keyboardLayout: layout, sessionTimeoutMinutes: minutes,
    requireVerbalAuthorization: true, requireAdditionalConfirmation: true,
    permissions: { keyboardTextEntry: flag('keyboardTextEntry'), mouseNavigation: flag('mouseNavigation'),
      browserSearch: flag('browserSearch'), applicationShortcuts: flag('applicationShortcuts'),
      mediaPresentation: flag('mediaPresentation'), multiStepWorkflows: flag('multiStepWorkflows') } };
}

export function readSnapshot(data: unknown, accountId: string, versionFor: (role: string) => string | undefined) {
  if (!object(data) || data.uid !== accountId || !accountId) return invalid();
  const consent = data.consent;
  if (consent !== null && (!object(consent) || (consent.status !== 'granted' && consent.status !== 'denied') ||
      typeof consent.changed_at !== 'string' || !Number.isFinite(Date.parse(consent.changed_at)))) return invalid();
  const decision: AssistantConfig['analyticsConsent']['status'] = consent === null ? 'unset' : consent.status === 'granted' ? 'granted' : 'denied';
  const p = data.preferences;
  let preferences: SavedPreferences | null = null;
  if (p !== null) {
    if (!object(p)) return invalid();
    const mode = INTELLIGENCE_MODES.find(m => m.id === p.intelligence_mode_id);
    const roleId = p.role_id ?? '', roleVersion = p.role_version ?? '';
    if (!mode || p.intelligence_mode_version !== INTELLIGENCE_MODE_VERSION || p.vin_policy_version !== VIN_POLICY_VERSION ||
        typeof roleId !== 'string' || typeof roleVersion !== 'string' ||
        (roleId ? versionFor(roleId) !== roleVersion : roleVersion !== '')) return invalid();
    const deviceControl = control(p.device_control);
    if (mode.id === 'basic' && deviceControl.permissions.multiStepWorkflows) deviceControl.permissions.multiStepWorkflows = false;
    preferences = { intelligenceModeId: mode.id, intelligenceModeVersion: INTELLIGENCE_MODE_VERSION, roleId, roleVersion,
      vinPolicyVersion: VIN_POLICY_VERSION, deviceControl };
  }
  return { preferences, decision };
}
export function preferenceKey(p: SavedPreferences) {
  return JSON.stringify([p.intelligenceModeId,p.intelligenceModeVersion,p.roleId,p.roleVersion,p.vinPolicyVersion,control(p.deviceControl)]);
}
export function applyPreferences(c: AssistantConfig, p: SavedPreferences): AssistantConfig {
  return { ...c, intelligenceModeId:p.intelligenceModeId, intelligenceModeVersion:p.intelligenceModeVersion,
    intelligence:legacyModeFor(p.intelligenceModeId), vinPolicyVersion:p.vinPolicyVersion, deviceControl:p.deviceControl,
    role:{...c.role,id:p.roleId,version:p.roleVersion} };
}
export function canReport(local: string, confirmed: string | null) {
  return local === 'granted' && confirmed === 'granted';
}
