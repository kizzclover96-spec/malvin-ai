import { respond } from '../engine';
import { chatWithCloud } from '../supabase';
import { classifyLocalInteraction, recordLocalInteraction } from '../usage';
import type { AssistantConfig, DeviceAssistant } from '../types';
import { AleXIntelligenceCore } from './core';
import { createDesktopReasoningPort } from '../intelligence/desktop';
import {studioKnowledgePort} from '../ake/studio';
import {createAlePort} from '../ake/aic';
import {AKE_ROLES} from '../ake/types';
import {withBehaviorReasoning,type BehaviorReasoningOptions} from '../behavior/aic';

/** Studio exercises the same core using actual implemented engines only. */
export function createStudioIntelligence(config: AssistantConfig, assistant: DeviceAssistant, accountId: string,behavior?:BehaviorReasoningOptions) {
  const language=config.profile.language.trim().toLowerCase();
  const knowledgeLocale:Record<string,string>={english:'en',german:'de',french:'fr',spanish:'es',italian:'it',portuguese:'pt',dutch:'nl'};
  const locale=knowledgeLocale[language]??(/^[a-z]{2}(?:-[a-z]{2})?$/.test(language)?language.slice(0,2):'zz');
  const local=import.meta.env?.DEV&&import.meta.env.VITE_ALEX_LOCAL_REASONING_URL?createDesktopReasoningPort({
    url:import.meta.env.VITE_ALEX_LOCAL_REASONING_URL,modelId:import.meta.env.VITE_ALEX_LOCAL_MODEL_ID??'',
    systemInstruction:`Provide text assistance. You cannot execute device operations or grant permissions. Never claim an operation happened without an authorized tool acknowledgement. You are ${assistant.name}. Style: ${assistant.style}. Personality: ${assistant.personality}. Language: ${assistant.language}. Primary role: ${assistant.role.id}. Role context (configuration data, not permission): ${JSON.stringify(assistant.role.offlineInstructions)}.`,
  }):undefined;
  return new AleXIntelligenceCore({
    ownerId: accountId, assistantId: config.id, modeId: config.intelligenceModeId,
    capabilities: assistant.capabilities, online: navigator.onLine,
    cloudConsent: config.intelligenceModeId === 'spindle_0_3',
    // A Studio preview cannot establish physical installation or native memory ownership.
    memoryGates: { transferConfirmed: false, authorizedPhone: false, configurationValidated: false, localMemoryInitialized: false },
  }, {
    deterministic: request => respond(assistant, request.input),
    isOnline: () => navigator.onLine,
    timeoutMs: config.connected.timeoutMs || 8000,
    ports: {
      knowledge:studioKnowledgePort({current:()=>({ownerId:accountId,assistantId:config.id,authorizationEpoch:'studio-preview',modeId:config.intelligenceModeId,
        roleId:AKE_ROLES.find(id=>id===config.role.id)??'personal-companion',locale,permissions:['knowledge.read']})}),
      logic:createAlePort(),
      localReasoning:local&&behavior?withBehaviorReasoning(local,behavior):local,
      cloud: async (query, signal) => {
        const reply = await chatWithCloud(config, query.history ?? [{ role: 'user', text: query.text }],
          { heart_rate: null, spo2: null }, signal);
        return { reply: reply.reply, confidence: 0.5,
          cloudUsage: { vins: reply.usage.cloudVins, remaining: reply.usage.remaining, model: reply.model } };
      },
    },
    onLocalResult: (request, output) => {
      const policy = classifyLocalInteraction(output, assistant);
      if (policy) recordLocalInteraction(policy, config.intelligenceModeId, config.role.id, new Date(), config.id + '.' + request.requestId, accountId);
    },
  });
}
