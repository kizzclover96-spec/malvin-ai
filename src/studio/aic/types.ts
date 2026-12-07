import type { EngineInput, EngineOutput } from '../engine';
import type { IntelligenceModeId } from '../types';

export type Layer = 'device' | 'personal' | 'logic' | 'local_reasoning' | 'web' | 'cloud';
export type Task = 'utterance' | 'memory' | 'knowledge' | 'logic' | 'local_reasoning' | 'web' | 'cloud' | 'tool';
export type InputSource = 'text' | 'voice' | 'sensor' | 'phone' | 'schedule' | 'routine' | 'external';
export interface AicRequest {
  requestId: string;
  source: InputSource;
  input: EngineInput;
  task?: Task;
  allowCloud?: boolean;
  history?: { role: 'user' | 'assistant'; text: string }[];
  tool?: { id: string; arguments: unknown };
  logic?: unknown;
}
export interface RuntimeContext {
  ownerId: string;
  assistantId: string;
  modeId: IntelligenceModeId;
  capabilities: readonly string[];
  online: boolean;
  cloudConsent: boolean;
  memoryGates: {
    transferConfirmed: boolean; authorizedPhone: boolean;
    configurationValidated: boolean; localMemoryInitialized: boolean;
  };
}
export interface EngineQuery { requestId: string; text: string; source: InputSource; logic?: unknown }
export interface EngineReply {
  reply: string; confidence: number;
  cloudUsage?: { vins: number; remaining: number; model?: string };
  web?: import('../awi/types').WebResult;
  knowledge?: import('../ake/types').KnowledgeResult;
  logic?: import('../ale/engine').LogicResult;
}
export type EnginePort = (query: EngineQuery, signal: AbortSignal) => Promise<EngineReply | null>;
export type WebPort=EnginePort&{supportsOfflineCache?:boolean;noRetainedResults?:boolean;matchesIntent?:(query:EngineQuery)=>boolean;isTimeSensitive?:(text:string)=>boolean};
export type KnowledgePort=EnginePort&{matchesIntent?:(query:EngineQuery)=>boolean;isTimeSensitive?:(text:string)=>boolean;noRetainedResults?:boolean};
export type LogicPort=EnginePort&{matchesIntent?:(query:EngineQuery)=>boolean};
export interface LocalReasoningQuery extends EngineQuery {
  history?: AicRequest['history'];
  localMemory?: import('../ami/types').LocalMemoryContext;
}
export interface EnginePorts {
  memory?: EnginePort;
  knowledge?: KnowledgePort;
  logic?: LogicPort;
  localReasoning?: (query: LocalReasoningQuery, signal: AbortSignal) => Promise<EngineReply | null>;
  web?: WebPort;
  cloud?: (query: EngineQuery & { history: AicRequest['history'] }, signal: AbortSignal) => Promise<EngineReply | null>;
}
export interface AicResult {
  requestId: string;
  status: 'answered' | 'denied' | 'unavailable' | 'failed' | 'cancelled' | 'indeterminate';
  layer: Layer;
  reply: string;
  confidence: number;
  code?: string;
  engineOutput?: EngineOutput;
  cloudUsage?: EngineReply['cloudUsage'];
  toolResult?: { toolId: string; value: unknown };
  web?: import('../awi/types').WebResult;
  knowledge?: import('../ake/types').KnowledgeResult;
  logic?: import('../ale/engine').LogicResult;
}

/** Host implementations must resolve live platform/backend authority, not saved preferences. */
export interface ToolAuthority {
  authorize(call: ToolCall, permission: string, signal: AbortSignal): Promise<boolean>;
  confirm(call: ToolCall, signal: AbortSignal): Promise<boolean>;
}
export interface ToolCall {
  requestId: string; ownerId: string; assistantId: string;
  toolId: string; arguments: Record<string, unknown>;
}
export interface ToolAcknowledgement {
  requestId: string; success: boolean; result: unknown;
}
export interface ToolDefinition {
  id: string;
  layer: Exclude<Layer, 'cloud'>;
  modes: readonly IntelligenceModeId[];
  capability: string;
  permission: string;
  confirmationRequired: boolean;
  validateArguments(value: unknown): value is Record<string, unknown>;
  execute(call: ToolCall, signal: AbortSignal): Promise<ToolAcknowledgement>;
  verifyResult(value: unknown): boolean;
}
