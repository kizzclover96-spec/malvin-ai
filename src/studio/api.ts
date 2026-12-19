import type { AssistantConfig, SensorState } from './types';
import { rolePack } from '../roles/registry';
import { chatWithCloud } from './supabase';

export interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface ConnectedReply {
  reply: string;
  model?: string;
  usage?: { cloudVins: number; remaining: number; policyVersion: number; providerUsage: { model: string; inputTokens: number; outputTokens: number; estimatedCostUsd: number | null } };
}

export class BackendError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Sends the saved owner profile in Connected mode so both engines use the same context. */
export function buildChatBody(config: AssistantConfig, messages: ChatTurn[], sensors: SensorState) {
  const p = config.profile;
  const selectedRole = rolePack(config.role.id);
  const settings = config.role.settingsByRole[config.role.id] ?? {};
  return {
    assistant: {
      name: config.identity.name.trim(),
      wakeWord: config.identity.wakeWord.trim(),
      personality: config.identity.personality,
      style: config.identity.communicationStyle,
      language: p.language.trim() || 'English',
    },
    profile: {
      preferredName: p.preferredName.trim(),
      language: p.language.trim(),
      interests: p.interests.trim(),
      preferences: p.preferences.trim(),
      occupation: p.occupation.trim(),
      routines: p.routines.trim(),
      custom: p.custom.filter((field) => field.label.trim() && field.value.trim()).map(({ label, value }) => ({ label: label.trim(), value: value.trim() })),
    },
    role: selectedRole ? {
      id: selectedRole.manifest.id,
      name: selectedRole.manifest.name,
      version: selectedRole.manifest.version,
      instructions: selectedRole.instructions,
      settings: Object.fromEntries(Object.entries(settings).filter(([, value]) => value.shareWithCloud && value.value.trim()).map(([key, value]) => [key, value.value.trim()])),
    } : null,
    messages: messages.slice(-12),
    sensors,
  };
}

export async function chatConnected(
  config: AssistantConfig,
  messages: ChatTurn[],
  sensors: SensorState,
  _baseUrl?: string,
): Promise<ConnectedReply> {
  if (config.intelligenceModeId !== 'spindle_0_3') throw new BackendError(403, 'Cloud intelligence requires Spindle 0.3.');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.connected.timeoutMs || 8000);
  try { return await chatWithCloud(config, messages, sensors, controller.signal); }
  finally { clearTimeout(timer); }
}
