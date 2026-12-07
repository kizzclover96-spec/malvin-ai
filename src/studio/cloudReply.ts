import type { ConnectedReply } from './api';

type CloudReply = ConnectedReply & { usage: NonNullable<ConnectedReply['usage']> };
const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const amount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

/** Validate the existing cloud response before AIC consumes its text or accounting metadata. */
export function parseCloudReply(value: unknown): CloudReply {
  if (!record(value) || typeof value.reply !== 'string' || !value.reply.trim() || value.reply.length > 16_000
    || !record(value.usage) || !record(value.usage.providerUsage)) throw new Error('Invalid cloud reply.');
  const usage = value.usage;
  const provider = value.usage.providerUsage;
  if (!amount(usage.cloudVins) || !amount(usage.remaining) || !amount(usage.policyVersion)
    || !Number.isInteger(usage.policyVersion) || usage.policyVersion < 1
    || typeof provider.model !== 'string' || !amount(provider.inputTokens) || !amount(provider.outputTokens)
    || !(provider.estimatedCostUsd === null || amount(provider.estimatedCostUsd))) throw new Error('Invalid cloud usage.');
  return {
    reply: value.reply, model: typeof value.model === 'string' ? value.model : undefined,
    usage: { cloudVins: usage.cloudVins, remaining: usage.remaining, policyVersion: usage.policyVersion,
      providerUsage: { model: provider.model, inputTokens: provider.inputTokens, outputTokens: provider.outputTokens,
        estimatedCostUsd: provider.estimatedCostUsd } },
  };
}
