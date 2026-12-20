import type { AssistantConfig } from './types';
import { ABP_FORMAT, ABP_VERSION, type AbpPackage, type AbpRoleGuidance } from './abp-contract.ts';
import { BUNDLED_KNOWLEDGE_BODIES } from './ake/bundled.ts';

export type AbpBuildBinding = {
  connectionId: string;
  referenceId: string;
  applicationId: string;
  policyVersion: string;
  publicCapabilities: string[];
  minimumRuntime: string;
  maximumRuntime: string;
};

const clean = (value: string, maximum: number) => value
  .replace(/[\u0000-\u001f\u007f]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()
  .slice(0, maximum);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function approvedDictionary(config: AssistantConfig) {
  if (!/^english$/i.test(config.profile.language.trim())) return [];
  const body = BUNDLED_KNOWLEDGE_BODIES['malvin-core-seed'];
  if (!body) throw new Error('Approved offline dictionary seed is unavailable');
  const parsed: unknown = JSON.parse(body);
  if (!isRecord(parsed) || !Array.isArray(parsed.records)) {
    throw new Error('Approved offline dictionary seed has an invalid format');
  }
  return parsed.records.flatMap((item) => {
    if (!isRecord(item)) return [];
    const record = item;
    if (!['dictionary', 'vocabulary'].includes(String(record.domain))
      || typeof record.id !== 'string' || typeof record.term !== 'string' || typeof record.text !== 'string') return [];
    return [{ id: record.id, term: record.term, text: record.text }];
  });
}

export function createAbpDraft(
  config: AssistantConfig,
  binding: AbpBuildBinding,
  offlineDictionary?: Array<{ id: string; term: string; text: string }>,
  roleGuidance?: AbpRoleGuidance,
): Omit<AbpPackage, 'integrity' | 'signature'> {
  const [major, minor] = config.packageVersion.split('.').map(Number);
  const packageVersion = `${major}.${minor}.${Math.max(Number(config.packageVersion.split('.')[2]), config.ownership.configurationVersion)}`;
  const supportedResponses = config.intents
    .filter((intent) => intent.enabled && intent.group === 'conversation'
      && !intent.action && !intent.capability && !intent.requires?.length)
    .slice(0, 64)
    .map((intent) => ({
      id: clean(intent.id, 80),
      phrases: intent.phrases.slice(0, 12).map((phrase) => clean(phrase, 160)).filter(Boolean),
      responses: intent.responses.slice(0, 12).map((response) => clean(response, 500)).filter(Boolean),
    }))
    .filter((item) => item.phrases.length > 0 && item.responses.length > 0);

  const hasVoicePack = Boolean(
    config.identity.voicePackId.trim() &&
    config.identity.voicePackVersion.trim()
  );
  const voicePackId = hasVoicePack
    ? config.identity.voicePackId
    : "not-included";
  const voicePackVersion = hasVoicePack
    ? config.identity.voicePackVersion
    : "0.0.0";

  return {
    format: ABP_FORMAT,
    version: ABP_VERSION,
    extension: 'abp',
    packageVersion,
    identity: { alexId: config.id, ownerBindingId: binding.connectionId },
    personalisation: {
      configurationVersion: config.ownership.configurationVersion,
      name: clean(config.identity.name, 24),
      personality: config.identity.personality,
      communicationStyle: config.identity.communicationStyle,
      language: clean(config.profile.language || 'English', 80),
      role: {
        id: clean(config.role.id || roleGuidance?.id || 'default', 64),
        version: roleGuidance?.version ?? (config.role.version || '1.0.0'),
        focus: clean(roleGuidance?.focus ?? 'General assistance', 500),
        principles: (roleGuidance?.principles ?? []).slice(0, 16).map((item) => clean(item, 300)),
        boundaries: (roleGuidance?.boundaries ?? []).slice(0, 16).map((item) => clean(item, 300)),
      },
    },
    speech: {
      recognition: 'not_included',
      synthesis: 'not_included',
      runtimeReference: { id: 'malvin.speech', version: '1.0.0', assetManifestVersion: '1.0.0' },
      voiceReference: `${voicePackId}@${voicePackVersion}`,
      voice: {
        id: voicePackId,
        version: voicePackVersion,
        gender: config.identity.voiceGender,
        type: config.identity.voiceType,
        speed: config.identity.speakingSpeed,
      },
      offlineDictionary: (offlineDictionary ?? approvedDictionary(config)).slice(0, 128).map((item) => ({
        id: clean(item.id, 64), term: clean(item.term, 120), text: clean(item.text, 500),
      })),
      supportedResponses,
    },
    application: {
      applicationId: binding.applicationId,
      policyVersion: binding.policyVersion,
      publicCapabilities: [...new Set(binding.publicCapabilities)].sort(),
    },
    connection: {
      connectionId: binding.connectionId,
      referenceId: binding.referenceId,
      installationStatus: 'pending',
      credentialContract: 'delivery_authorization_v1',
    },
    runtime: {
      minimumVersion: binding.minimumRuntime,
      maximumVersion: binding.maximumRuntime,
      text: true,
      speech: false,
    },
  };
}
