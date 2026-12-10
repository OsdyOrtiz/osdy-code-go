import type { Profile, ProfileEdit, ProfileMode, ProfileModel, Profiles, Route } from '../../protocol';

export const ORCHESTRATOR = 'orchestrator';
export const ALL = 'all';

/** A profile as the table shows it with the phone's unsaved edits on top. */
export type Draft = { mode: ProfileMode; controlledEngineering: boolean; routes: Record<string, Route> };

function setField<K extends keyof Route>(route: Route, key: K, value: Route[K] | null): Route {
  const next = { ...route };
  if (value === null || value === undefined) delete next[key];
  else next[key] = value;
  return next;
}

/** Applies the edits in order, as the desktop's table does before Save (docs/remote-protocol.md, Edit). */
export function draftOf(profile: Profile, state: Profiles, edits: ProfileEdit[]): Draft {
  const routes: Record<string, Route> = {};
  for (const { row, ...route } of profile.routes) routes[row] = route;
  const draft: Draft = { mode: profile.mode, controlledEngineering: profile.controlledEngineering, routes };
  const rowsOf = (row: string) => row === ALL ? state.agents : [row];
  const update = (row: string, change: (route: Route) => Route) => {
    for (const name of rowsOf(row)) draft.routes[name] = change(draft.routes[name] ?? {});
  };
  for (const edit of edits) {
    switch (edit.kind) {
      case 'model':
        // null on the orchestrator leaves it untouched; a new model clears the row's tier.
        if (edit.model === null && edit.row === ORCHESTRATOR) break;
        update(edit.row, (route) => setField(setField(route, 'model', edit.model), 'tier', null));
        break;
      case 'thinking': update(edit.row, (route) => setField(route, 'thinking', edit.level)); break;
      case 'tier': update(edit.row, (route) => setField(route, 'tier', edit.tier)); break;
      case 'allFast':
        for (const [row, route] of Object.entries(draft.routes)) {
          if (modelOf(state.models, route.model)?.fast) draft.routes[row] = { ...route, tier: 'fast' };
        }
        break;
      case 'mode': draft.mode = edit.mode; break;
      case 'controlledEngineering': draft.controlledEngineering = edit.enabled; break;
    }
  }
  return draft;
}

export const modelOf = (models: ProfileModel[], id: string | undefined) =>
  id === undefined ? undefined : models.find((model) => model.id === id);

/**
 * The efforts the row's menu lists: only `off` for a model that doesn't reason, every level otherwise; the
 * `all` row only the levels every agent's model supports; the orchestrator none until it routes a model.
 */
export function effortLevels(row: string, draft: Draft, state: Profiles): string[] {
  const models = row === ALL ? state.agents.map((agent) => draft.routes[agent]?.model) : [draft.routes[row]?.model];
  if (row === ORCHESTRATOR && models[0] === undefined) return [];
  const offOnly = models.some((id) => modelOf(state.models, id)?.reasoning === false);
  return offOnly ? state.thinkingLevels.filter((level) => level === 'off') : state.thinkingLevels;
}

/** Fast is offered only for a routed model whose `fast` is true, and never on the `all` row. */
export const offersTier = (row: string, draft: Draft, state: Profiles) =>
  row !== ALL && !!modelOf(state.models, draft.routes[row]?.model)?.fast;

/** The `all` row's value: the agents' common one (undefined: they inherit), or null when they differ. */
export function commonValue(draft: Draft, state: Profiles, key: keyof Route): string | undefined | null {
  const values = new Set(state.agents.map((agent) => draft.routes[agent]?.[key]));
  return values.size > 1 ? null : [...values][0];
}
