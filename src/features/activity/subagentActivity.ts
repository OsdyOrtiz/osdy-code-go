import type { Results, SubagentTool, SubagentToolKind } from '../../protocol';

const kinds: readonly SubagentToolKind[] = ['read', 'search', 'edit', 'command', 'delegate', 'web', 'other'];
const states: readonly SubagentTool['state'][] = ['running', 'done', 'error'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * The `get_subagent_activity` answer for `subagentId`, keeping only each step's category and state
 * (an unknown category reads as `other`), or undefined when it is for another subagent or malformed.
 */
export function parseSubagentActivity(value: unknown, subagentId: string): Results['get_subagent_activity'] | undefined {
  if (!isRecord(value) || value.subagentId !== subagentId || !Array.isArray(value.tools) || value.tools.length > 40 ||
    (value.truncated !== undefined && value.truncated !== true)) return undefined;
  const tools: SubagentTool[] = [];
  for (const tool of value.tools) {
    if (!isRecord(tool) || typeof tool.kind !== 'string' || !states.includes(tool.state as SubagentTool['state'])) {
      return undefined;
    }
    const kind = kinds.includes(tool.kind as SubagentToolKind) ? tool.kind as SubagentToolKind : 'other';
    tools.push({ kind, state: tool.state as SubagentTool['state'] });
  }
  return value.truncated ? { subagentId, tools, truncated: true } : { subagentId, tools };
}
