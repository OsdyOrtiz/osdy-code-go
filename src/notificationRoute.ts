import type { Workspace } from './protocol';

export type NotificationTarget = { workspaceId: string; agentId?: string };

type Route = { kind: 'root' } | { kind: 'desktop'; id: string; notification: NotificationTarget };

function isId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

/** A saved desktop's id is the paired device id, not the desktop's name or address. */
export function notificationRoute(data: unknown, defaultAction: boolean): Route | undefined {
  if (!defaultAction || !data || typeof data !== 'object' || Array.isArray(data)) return;
  const { kind, device, workspaceId, agentId } = data as Record<string, unknown>;
  if (kind !== 'needs_you' && kind !== 'finished') return;
  if (!isId(device) || !isId(workspaceId)) return { kind: 'root' };
  return { kind: 'desktop', id: device, notification: { workspaceId, agentId: isId(agentId) ? agentId : undefined } };
}

export function resolveNotificationTarget(target: NotificationTarget, workspaces: readonly Workspace[]) {
  const workspace = workspaces.find(({ id }) => id === target.workspaceId);
  const agent = workspace?.tabs.flatMap(({ agents }) => agents).find(({ id }) => id === target.agentId);
  return { workspace, agent };
}
