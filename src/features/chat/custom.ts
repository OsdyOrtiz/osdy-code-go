import { colors } from '../../ui/theme';
import { chatCopy } from './copy';
import type { ChatIconName } from './icons';

export type CustomTone = 'success' | 'danger' | 'warning' | 'info' | 'muted';

/** What an extension message's card shows besides its text, after the desktop's `custom_look` (session/view/cards.rs). */
export type CustomLook = {
  icon: ChatIconName;
  title: string;
  tone: CustomTone;
  badge?: string;
  /** `head`: its first lines as plain text; `tail`: its last lines in monospace; `markdown`: rendered Markdown. */
  body: 'head' | 'tail' | 'markdown';
};

type Fields = Record<string, unknown>;

const fields = (value: unknown): Fields =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Fields : {};
const nonEmpty = (value: unknown) => typeof value === 'string' && value ? value : undefined;

/** The card look of a `message` item from its extension `type` and `details`; none for a message without a type. */
export function customLook(type?: string, details?: unknown): CustomLook | undefined {
  if (!type) return undefined;
  const copy = chatCopy().custom;
  const look = (icon: ChatIconName, title: string, tone: CustomTone): CustomLook =>
    ({ icon, title, tone, badge: undefined, body: 'head' });
  switch (type) {
    // gentle-agents.ts `taskDetails`: `{gentleAgents: {agent, status, …}}`.
    case 'gentle-agents.result': {
      const agent = fields(fields(details).gentleAgents);
      const status = nonEmpty(agent.status);
      const tone = status === undefined || status === 'completed' ? 'success' : 'danger';
      return { icon: 'users', title: nonEmpty(agent.agent) ?? copy.agentAnswer, tone,
        badge: status?.replace(/_/g, ' '), body: 'markdown' };
    }
    case 'gentle-agents.message':
    case 'gentle-agents.orchestrator-message': {
      const agent = nonEmpty(fields(fields(details).gentleAgents).agent);
      return look('info', agent === undefined ? copy.message : copy.agentMessage(agent), 'info');
    }
    // background-jobs-tools.ts: `{gentleJobs: {label, command, status, exitCode, kind, event}}`.
    case 'gentle-jobs.notice': {
      const job = fields(fields(details).gentleJobs);
      const title = nonEmpty(job.label) ?? nonEmpty(job.command) ?? (job.kind === 'monitor' ? copy.monitor : copy.backgroundJob);
      const exit = typeof job.exitCode === 'number' && Number.isInteger(job.exitCode) ? job.exitCode : undefined;
      const status = typeof job.status === 'string' ? job.status : undefined;
      let tone: CustomTone;
      let badge: string | undefined;
      if (job.event === 'events') tone = 'info';
      else if (status === 'exited' && exit === 0) [tone, badge] = ['success', 'exit 0'];
      else if (exit !== undefined) [tone, badge] = ['danger', `exit ${exit}`];
      else if (status !== undefined) [tone, badge] = ['danger', status.replace(/_/g, ' ')];
      else tone = 'muted';
      return { icon: 'code', title, tone, badge, body: 'tail' };
    }
    case 'gentle-pi.review-preflight':
      return look('info', copy.reviewPreflight, 'info');
    case 'gentle-pi.exploration-budget':
      return look('info', copy.explorationBudget, 'info');
    case 'gentle-pi.verifier-settle-reminder':
      return look('alert', copy.verificationReminder, 'warning');
    default:
      return look('info', type, 'muted');
  }
}

/** A tone's theme color; the theme has no info role, so info takes the brand blue. */
export function toneColor(tone: CustomTone) {
  switch (tone) {
    case 'success': return colors.ok;
    case 'danger': return colors.danger;
    case 'warning': return colors.warn;
    case 'info': return colors.brand;
    default: return colors.muted;
  }
}
