import type { AicRequest, AicResult, RuntimeContext, ToolAuthority, ToolDefinition, ToolAcknowledgement } from './types';

/** Dispatch only structured requests. No model or webpage can invoke execute directly. */
export class ToolRegistry {
  private readonly tools = new Map<string, ToolDefinition>();
  private readonly authority: ToolAuthority;
  constructor(authority: ToolAuthority) { this.authority = authority; }

  register(tool: ToolDefinition) {
    if (!/^[a-z][a-z0-9_.-]{1,63}$/.test(tool.id) || this.tools.has(tool.id)) throw new Error('Invalid or duplicate tool ID.');
    if (!tool.permission || !tool.capability || !tool.modes.length) throw new Error('Tool authority requirements are missing.');
    this.tools.set(tool.id, Object.freeze({ ...tool, modes: [...tool.modes] }));
  }

  async dispatch(request: AicRequest, context: RuntimeContext, signal: AbortSignal,guard?:()=>boolean): Promise<AicResult> {
    const tool = request.tool && this.tools.get(request.tool.id);
    const deny = (code: string): AicResult => ({ requestId: request.requestId, status: 'denied',
      layer: tool?.layer ?? 'device', reply: 'This operation is not authorized.', confidence: 1, code });
    if (!tool || !request.tool) return deny('UNKNOWN_TOOL');
    if(guard&&guard()!==true)return deny('TOOL_CONTEXT_CHANGED');
    if (request.source === 'external') return deny('UNTRUSTED_TOOL_REQUEST');
    if (!tool.modes.includes(context.modeId) || !context.capabilities.includes(tool.capability)) return deny('TOOL_MODE_OR_CAPABILITY_DENIED');
    if (context.modeId === 'basic' && !['device', 'logic'].includes(tool.layer)) return deny('BASIC_MODE_RESTRICTION');
    if (!tool.validateArguments(request.tool.arguments)) return deny('INVALID_TOOL_ARGUMENTS');
    // Clone before asynchronous permission checks so callers cannot mutate the approved arguments.
    const call = { requestId: request.requestId, ownerId: context.ownerId, assistantId: context.assistantId,
      toolId: tool.id, arguments: structuredClone(request.tool.arguments) };
    if (!await this.authority.authorize(call, tool.permission, signal)) return deny('TOOL_PERMISSION_DENIED');
    signal.throwIfAborted();
    if(guard&&guard()!==true)return deny('TOOL_CONTEXT_CHANGED');
    if (tool.confirmationRequired && !await this.authority.confirm(call, signal)) return deny('TOOL_CONFIRMATION_REQUIRED');
    signal.throwIfAborted();
    if(guard&&guard()!==true)return deny('TOOL_CONTEXT_CHANGED');
    // Permission may have been revoked while the owner was confirming.
    if (!await this.authority.authorize(call, tool.permission, signal)) return deny('TOOL_PERMISSION_DENIED');
    signal.throwIfAborted();
    if(guard&&guard()!==true)return deny('TOOL_CONTEXT_CHANGED');
    let receipt: ToolAcknowledgement;
    try { receipt = await tool.execute(call, signal); }
    catch {
      return { requestId: request.requestId, status: 'indeterminate', layer: tool.layer,
        reply: 'The operation outcome is uncertain. Check the destination before retrying.', confidence: 0, code: 'TOOL_OUTCOME_UNCERTAIN' };
    }
    if (receipt.requestId !== call.requestId || receipt.success !== true || !tool.verifyResult(receipt.result)) {
      return { requestId: request.requestId, status: 'indeterminate', layer: tool.layer,
        reply: 'The operation did not return a valid success acknowledgement.', confidence: 0, code: 'INVALID_TOOL_ACKNOWLEDGEMENT' };
    }
    return { requestId: request.requestId, status: 'answered', layer: tool.layer,
      reply: 'The operation was acknowledged by the destination.', confidence: 1,
      toolResult: { toolId: tool.id, value: receipt.result } };
  }
}
