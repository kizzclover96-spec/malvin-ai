import {CORE_OPERATIONAL_POLICY} from './operations.ts';
import type {OperationalPolicy} from './types.ts';
import {desktopCommand, desktopPermission, desktopModeAllows} from './device-link/desktop.ts';

const permissions = {
  sensors: 'sensor.read', diagnostics: 'diagnostics.read', haptics: 'haptics.write',
  ir: 'ir.execute', call: 'telephone.call', sms: 'telephone.sms', sos: 'emergency.dispatch',
  usb: 'usb.control', aim: 'configuration.read', cloud: 'intelligence.cloud',
  install: 'configuration.install', awareness: 'hardware.read', reasoning: 'intelligence.local',
  memoryRead: 'memory.read', memoryWrite: 'memory.write',
  speechInput: 'audio.listen', speechOutput: 'audio.speak', desktop: 'desktop.control',
} as const;

export type Phase1Operation = keyof typeof permissions;
export type PlatformAvailability = 'available' | 'restricted' | 'unavailable' | 'confirmation_required';
type Mode = OperationalPolicy['modeRouting'][number]['modeId'];

export interface Phase1AuthorizationFacts {
  // All fields come from native/session policy or trusted host state, independently of request input.
  authenticatedPeer: boolean;
  sessionEpoch: number;
  ownerEpoch: number;
  modeId: Mode;
  capabilities: readonly string[];
  availability: PlatformAvailability;
  requestConfirmed: boolean;
  rateAllowed: boolean;
  cancelled: boolean;
  physicalPresence: boolean;
  emergencyIntentVerified: boolean;
  online: boolean;
  cloudAuthorized: boolean;
  cloudConsent: boolean;
  memoryReady?: boolean;
  packageAuthorized?: boolean;
  desktopPermission?: string;
  desktopOperation?: unknown;
}

export function authorizePhase1Operation(operation: Phase1Operation, facts: Phase1AuthorizationFacts) {
  if (!Object.hasOwn(permissions, operation) || facts.cancelled || !facts.authenticatedPeer ||
      !CORE_OPERATIONAL_POLICY.modeRouting.some(route => route.modeId === facts.modeId) ||
      !Number.isSafeInteger(facts.ownerEpoch) || facts.ownerEpoch < 1 ||
      facts.sessionEpoch !== facts.ownerEpoch || !facts.capabilities.includes(permissions[operation])) {
    return 'denied';
  }
  if (facts.availability === 'unavailable' || facts.availability === 'restricted') return facts.availability;
  if (facts.availability !== 'available' && facts.availability !== 'confirmation_required') return 'denied';
  if (!facts.rateAllowed || (operation === 'usb' && !facts.physicalPresence) ||
      (operation === 'sos' && !facts.emergencyIntentVerified)) return 'denied';
  if ((operation === 'memoryRead' || operation === 'memoryWrite') && facts.memoryReady !== true) return 'denied';
  if (operation === 'install' && facts.packageAuthorized !== true) return 'denied';
  if (operation === 'desktop') {
    try {
      const command = desktopCommand(facts.desktopOperation), permission = desktopPermission(command);
      if (facts.desktopPermission !== permission || !facts.capabilities.includes(`desktop.${permission}`) ||
          !desktopModeAllows(facts.modeId, command)) return 'denied';
    } catch { return 'denied'; }
  }
  if (operation === 'cloud' && (!CORE_OPERATIONAL_POLICY.modeRouting.some(
    route => route.modeId === facts.modeId && route.allowMalvinCloud
  ) || !facts.online || !facts.cloudAuthorized || !facts.cloudConsent)) return 'denied';
  if ((facts.availability === 'confirmation_required' || operation === 'call' ||
      operation === 'sms' || operation === 'ir' || operation === 'usb' ||
      operation === 'install' || operation === 'desktop') && !facts.requestConfirmed) {
    return 'confirmation_required';
  }
  return 'authorized';
}
