// A diagram's edits as the desktop's `gentle_core::genui::{diagram, changes}` make them: the spec read with the same
// defaults and hard errors (`Diagram::parse`) and stored as `Diagram::to_value` writes it; `changes::diff` in apply
// order (remove_edge, remove_node, remove_group, add_group, update_group, set_direction, add_node, update_node,
// add_edge, update_edge), `changes::apply` and `changes::describe`. `move` stores coordinates dragged on the desktop's
// canvas; the phone has no canvas, so it is not made here (a pinned node keeps its `x`/`y`).

import { isRecord, list, truncate, type Editable, type Json } from './util';

export const MAX_NODES = 200;
export const MAX_EDGES = 400;
export const MAX_GROUPS = 50;
export const MAX_ID = 64;
export const MAX_LABEL = 80;
export const MAX_TEXT = 1000;
const MAX_ERRORS = 10;
const MAX_PATH = 1000;

export const NODE_KINDS = ['service', 'database', 'queue', 'cache', 'client', 'external', 'storage', 'function', 'note'] as const;
export const STATUSES = ['planned', 'existing', 'deprecated', 'risk'] as const;
export const EDGE_STYLES = ['sync', 'async', 'data', 'dependency'] as const;
export const DIRECTIONS = ['LR', 'TB'] as const;
export type NodeKind = typeof NODE_KINDS[number];
export type Status = typeof STATUSES[number];
export type EdgeStyle = typeof EDGE_STYLES[number];
export type Direction = typeof DIRECTIONS[number];

const TINTS = ['blue', 'green', 'yellow', 'red', 'purple', 'teal', 'pink', 'gold', 'gray'];
const TINT_SYNONYMS: Record<string, string> = {
  orange: 'yellow', amber: 'yellow', violet: 'purple', indigo: 'purple', cyan: 'teal', aqua: 'teal', magenta: 'pink',
  rose: 'pink', grey: 'gray', slate: 'gray', neutral: 'gray',
};
/** `style::ICONS`: the Lucide icons an element may name. */
const ICONS = new Set(['activity', 'archive', 'book-open', 'bot', 'box', 'boxes', 'brain', 'bug', 'building', 'cable', 'calendar',
  'chart-column', 'circle-check', 'circle-x', 'clock', 'cloud', 'cloud-cog', 'cloud-download', 'cloud-upload', 'code',
  'container', 'cookie', 'cpu', 'credit-card', 'database', 'database-zap', 'download', 'eye', 'file', 'file-text',
  'fingerprint-pattern', 'flag', 'folder', 'gauge', 'git-branch', 'git-merge', 'git-pull-request', 'globe', 'graduation-cap',
  'hammer', 'hard-drive', 'heart', 'hourglass', 'image', 'inbox', 'key-round', 'laptop', 'layers', 'lightbulb', 'list-todo',
  'lock', 'log-in', 'log-out', 'mail', 'map-pin', 'memory-stick', 'merge', 'message-square', 'monitor', 'network', 'package',
  'pause', 'play', 'plug', 'puzzle', 'radio', 'receipt', 'refresh-cw', 'repeat', 'rocket', 'router', 'satellite', 'scale',
  'scan-face', 'search', 'send', 'server', 'server-cog', 'settings', 'shield', 'shield-check', 'shopping-cart', 'smartphone',
  'sparkles', 'split', 'square-function', 'star', 'store', 'table', 'terminal', 'timer', 'trash', 'triangle-alert', 'truck',
  'unplug', 'upload', 'user', 'users', 'wallet', 'warehouse', 'webhook', 'wifi', 'workflow', 'wrench', 'zap']);
const ICON_ALIASES: Record<string, string> = {
  lambda: 'square-function', function: 'square-function', fn: 'square-function', queue: 'layers', stream: 'layers',
  kafka: 'layers', api: 'server', service: 'server', cache: 'zap', redis: 'zap', db: 'database', postgres: 'database',
  sql: 'database', 'user-group': 'users', team: 'users', people: 'users', person: 'user', actor: 'user',
  fingerprint: 'fingerprint-pattern', auth: 'fingerprint-pattern', phone: 'smartphone', mobile: 'smartphone', web: 'globe',
  browser: 'globe', internet: 'globe', storage: 'archive', bucket: 'archive', s3: 'archive', email: 'mail',
  chat: 'message-square', message: 'message-square', payment: 'credit-card', payments: 'credit-card', card: 'credit-card',
  cart: 'shopping-cart', k8s: 'container', kubernetes: 'container', docker: 'container', ai: 'sparkles', llm: 'sparkles',
  model: 'sparkles', worker: 'timer', job: 'timer', cron: 'timer', alert: 'triangle-alert', warning: 'triangle-alert',
  ok: 'circle-check', done: 'circle-check', check: 'circle-check', error: 'circle-x', fail: 'circle-x', failed: 'circle-x',
};

export type CodeRef = { path: string; line?: number; endLine?: number };
export type DiagramNode = {
  id: string; label: string; kind: NodeKind; group?: string; description?: string; tech?: string; status?: Status;
  x?: number; y?: number; ref?: CodeRef; color?: string; icon?: string;
};
export type DiagramEdge = { id: string; from: string; to: string; label?: string; style: EdgeStyle; color?: string };
export type DiagramGroup = { id: string; label: string; description?: string; color?: string };
export type Diagram = { nodes: DiagramNode[]; edges: DiagramEdge[]; groups: DiagramGroup[]; direction: Direction };

/** A diagram change on the wire (`Change::to_value`). */
export type DiagramChange = Json & { op: string };

// ── Reading ──────────────────────────────────────────────────────────────────

const asciiLower = (text: string) => text.replace(/[A-Z]/g, (c) => c.toLowerCase());
/** `wire_enum!`'s `parse`: a wire name in any (ASCII) case. */
const wire = <T extends string>(names: readonly T[], value: unknown): T | undefined => {
  if (typeof value !== 'string') return undefined;
  const wanted = asciiLower(value.trim());
  return names.find((name) => asciiLower(name) === wanted);
};
const tint = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const name = asciiLower(value.trim());
  return TINTS.includes(name) ? name : TINT_SYNONYMS[name];
};
/** `style::icon`: any case, spaces or underscores for dashes, a few common names. */
const icon = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const name = asciiLower(value.trim()).replace(/[ _]/g, '-');
  const alias = ICON_ALIASES[name] ?? name;
  return ICONS.has(alias) ? alias : undefined;
};

/** `diagram::id_of`: a non-empty string or a number, cut to `MAX_ID`. */
function idOf(value: unknown): string | undefined {
  const id = typeof value === 'string' ? value.trim() : typeof value === 'number' && Number.isFinite(value) ? String(value) : '';
  return id ? Array.from(id).slice(0, MAX_ID).join('') : undefined;
}
/** `diagram::text`: trimmed non-empty text, cut with "…". */
const text = (value: unknown, max: number) => {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  return trimmed ? truncate(trimmed, max) : undefined;
};
/** `diagram::number`: a finite number, as the desktop's f32. */
const coordinate = (value: unknown) => {
  const n = typeof value === 'number' ? Math.fround(value) : NaN;
  return Number.isFinite(n) ? n : undefined;
};
/** `diagram::whole`: rounded half away from zero. */
const whole = (n: number) => Math.sign(n) * Math.round(Math.abs(n)) + 0;

function lineOf(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 0xffffffff ? value : undefined;
}
const u32 = (text: string) => /^\+?\d+$/.test(text) && Number(text) <= 0xffffffff ? Number(text) : undefined;

/** `refs::normalize`: `/` separators, no `.` segments, `..` folded; an error when a relative path climbs out. */
function normalizePath(raw: string): string {
  let path = raw.trim().replace(/\\/g, '/');
  if (path.startsWith('file://')) path = path.slice('file://'.length);
  if (!path) throw new Error('has an empty path');
  if (Array.from(path).length > MAX_PATH) throw new Error(`path is longer than ${MAX_PATH} characters`);
  const absolute = path.startsWith('/') || /^[A-Za-z]:\//.test(path);
  const [prefix, rest] = path.startsWith('/') ? ['/', path.slice(1)] : absolute ? [path.slice(0, 3), path.slice(3)] : ['', path];
  const parts: string[] = [];
  for (const part of rest.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') {
      if (parts.pop() === undefined && !absolute) throw new Error(`path "${path}" escapes the workspace`);
    } else parts.push(part);
  }
  if (!parts.length) throw new Error(`path "${path}" names no file`);
  return `${prefix}${parts.join('/')}`;
}

/** `CodeRef::parse`: `{path, line?, endLine?}` or `"path:line"` / `"path:line-end"`. */
function parseRef(value: unknown): CodeRef {
  let path: string;
  let line: number | undefined;
  let end: number | undefined;
  if (typeof value === 'string') {
    const full = value.trim();
    path = full;
    const cut = full.lastIndexOf(':');
    if (cut >= 0) {
      const tail = full.slice(cut + 1);
      const dash = tail.indexOf('-');
      const [first, last] = dash >= 0 ? [tail.slice(0, dash), tail.slice(dash + 1)] : [tail, undefined];
      const n = u32(first);
      if (n !== undefined && n > 0 && cut > 0) {
        path = full.slice(0, cut);
        line = n;
        const m = last === undefined ? undefined : u32(last);
        end = m !== undefined && m > 0 ? m : undefined;
      }
    }
  } else if (isRecord(value)) {
    if (typeof value.path !== 'string') throw new Error('needs a "path"');
    path = value.path.trim();
    line = lineOf(value.line);
    end = lineOf(value.endLine ?? value.end_line);
  } else throw new Error('must be an object {path, line?, endLine?} or "path:line"');
  const normalized = normalizePath(path);
  return { path: normalized, ...(line !== undefined && { line }), ...(line !== undefined && end !== undefined && end > line && { endLine: end }) };
}

/** A node as the desktop types it (`Diagram::parse`'s fields; `group` unchecked). */
function nodeFrom(raw: Json, id: string, errors?: string[]): DiagramNode {
  const node: DiagramNode = { id, label: text(raw.label, MAX_LABEL) ?? id, kind: wire(NODE_KINDS, raw.kind) ?? 'service' };
  const group = idOf(raw.group);
  if (group !== undefined) node.group = group;
  const description = text(raw.description, MAX_TEXT);
  if (description !== undefined) node.description = description;
  const tech = text(raw.tech, MAX_LABEL);
  if (tech !== undefined) node.tech = tech;
  const status = wire(STATUSES, raw.status);
  if (status !== undefined) node.status = status;
  const [x, y] = [coordinate(raw.x), coordinate(raw.y)];
  if (x !== undefined && y !== undefined) Object.assign(node, { x, y });
  if (raw.ref !== undefined && raw.ref !== null) {
    try {
      node.ref = parseRef(raw.ref);
    } catch (error) {
      errors?.push(`node "${id}": ref ${(error as Error).message}`);
    }
  }
  const color = tint(raw.color);
  if (color !== undefined) node.color = color;
  const named = icon(raw.icon);
  if (named !== undefined) node.icon = named;
  return node;
}

function edgeFrom(raw: Json, id: string, from: string, to: string): DiagramEdge {
  const edge: DiagramEdge = { id, from, to, style: wire(EDGE_STYLES, raw.style) ?? 'sync' };
  const label = text(raw.label, MAX_LABEL);
  if (label !== undefined) edge.label = label;
  const color = tint(raw.color);
  if (color !== undefined) edge.color = color;
  return edge;
}

function groupFrom(raw: Json, id: string): DiagramGroup {
  const group: DiagramGroup = { id, label: text(raw.label, MAX_LABEL) ?? id };
  const description = text(raw.description, MAX_TEXT);
  if (description !== undefined) group.description = description;
  const color = tint(raw.color);
  if (color !== undefined) group.color = color;
  return group;
}

/** `first_free_edge_id`: `"<from>-><to>"`, then `#2`, `#3`… */
function firstFreeEdgeId(from: string, to: string, taken: (id: string) => boolean): string {
  const base = `${from}->${to}`;
  if (!taken(base)) return base;
  for (let n = 2; ; n++) if (!taken(`${base}#${n}`)) return `${base}#${n}`;
}

/** `Diagram::parse`: the spec with the desktop's defaults, or its hard errors (at most 10). */
export function parse(spec: unknown): { diagram: Diagram } | { errors: string[] } {
  if (!isRecord(spec)) return { errors: ['the spec must be a JSON object'] };
  const errors: string[] = [];
  let nodesRaw: unknown[] = [];
  if (Array.isArray(spec.nodes)) nodesRaw = spec.nodes;
  else if (spec.nodes !== undefined && spec.nodes !== null) errors.push('"nodes" must be an array');
  const edgesRaw = list(spec.edges);
  const groupsRaw = list(spec.groups);
  for (const [what, count, max] of [['nodes', nodesRaw.length, MAX_NODES], ['edges', edgesRaw.length, MAX_EDGES],
    ['groups', groupsRaw.length, MAX_GROUPS]] as const) {
    if (count > max) errors.push(`too many ${what} (${count}, at most ${max})`);
  }
  const direction = wire(DIRECTIONS, spec.direction) ?? 'LR';

  const groups: DiagramGroup[] = [];
  for (const [i, raw] of groupsRaw.entries()) {
    const id = isRecord(raw) ? idOf(raw.id) : undefined;
    if (id === undefined) errors.push(`group #${i + 1} has no id`);
    else if (groups.some((group) => group.id === id)) errors.push(`duplicate group id "${id}"`);
    else groups.push(groupFrom(raw as Json, id));
  }

  const nodes: DiagramNode[] = [];
  const nodeIds = new Set<string>();
  for (const [i, raw] of nodesRaw.entries()) {
    const id = isRecord(raw) ? idOf(raw.id) : undefined;
    if (id === undefined) {
      errors.push(`node #${i + 1} has no id`);
      continue;
    }
    if (nodeIds.has(id)) {
      errors.push(`duplicate node id "${id}"`);
      continue;
    }
    nodeIds.add(id);
    const group = idOf((raw as Json).group);
    if (group !== undefined && !groups.some((g) => g.id === group)) errors.push(`node "${id}": group "${group}" is not in groups`);
    nodes.push(nodeFrom(raw as Json, id, errors));
  }

  // Explicit ids are reserved first so a generated id never collides with a later explicit one.
  const explicit = new Set(edgesRaw.flatMap((raw) => {
    const id = isRecord(raw) ? idOf(raw.id) : undefined;
    return id === undefined ? [] : [id];
  }));
  const edges: DiagramEdge[] = [];
  const edgeIds = new Set<string>();
  for (const [i, raw] of edgesRaw.entries()) {
    const record = isRecord(raw) ? raw : {};
    const [from, to] = [idOf(record.from), idOf(record.to)];
    if (from === undefined || to === undefined) {
      errors.push(`edge #${i + 1} needs both "from" and "to"`);
      continue;
    }
    let id = idOf(record.id);
    if (id !== undefined && edgeIds.has(id)) {
      errors.push(`duplicate edge id "${id}"`);
      continue;
    }
    id ??= firstFreeEdgeId(from, to, (taken) => explicit.has(taken) || edgeIds.has(taken));
    edgeIds.add(id);
    for (const end of [from, to]) if (!nodeIds.has(end)) errors.push(`edge "${id}": node "${end}" does not exist`);
    edges.push(edgeFrom(record, id, from, to));
  }

  if (errors.length) return { errors: errors.slice(0, MAX_ERRORS) };
  return { diagram: { nodes, edges, groups, direction } };
}

/** The diagram a spec holds, or undefined when the desktop wouldn't draw it. */
export function readDiagram(spec: unknown): Diagram | undefined {
  const read = parse(spec);
  return 'diagram' in read ? read.diagram : undefined;
}

/** `Diagram::to_value`. */
export function toValue(diagram: Diagram): Json {
  const some = (entries: [string, unknown][]) => Object.fromEntries(entries.filter(([, value]) => value !== undefined));
  return {
    direction: diagram.direction,
    groups: diagram.groups.map((group) => some([['id', group.id], ['label', group.label], ['description', group.description],
      ['color', group.color]])),
    nodes: diagram.nodes.map((node) => some([['id', node.id], ['label', node.label], ['kind', node.kind], ['group', node.group],
      ['description', node.description], ['tech', node.tech], ['status', node.status],
      ['x', node.x !== undefined && node.y !== undefined ? whole(node.x) : undefined],
      ['y', node.x !== undefined && node.y !== undefined ? whole(node.y) : undefined],
      ['ref', node.ref && some([['path', node.ref.path], ['line', node.ref.line], ['endLine', node.ref.endLine]])],
      ['color', node.color], ['icon', node.icon]])),
    edges: diagram.edges.map((edge) => some([['id', edge.id], ['from', edge.from], ['to', edge.to], ['label', edge.label],
      ['style', edge.style], ['color', edge.color]])),
  };
}

/** The spec as the desktop stores and sends it; a spec it can't read is left as it is. */
export function normalize(spec: Json): Json {
  const diagram = readDiagram(spec);
  return diagram ? toValue(diagram) : spec;
}

/** `fresh_slug`: a slug of `base` ("New node" → "new-node"), then "-2", "-3"… until unused. */
function freshSlug(base: string, fallback: string, taken: (id: string) => boolean): string {
  let slug = '';
  for (const c of Array.from(base.toLowerCase())) {
    if (/[\p{Alphabetic}\p{N}_]/u.test(c)) slug += c;
    else if (slug && !slug.endsWith('-')) slug += '-';
  }
  slug = slug.replace(/-+$/, '');
  slug = slug ? Array.from(slug).slice(0, MAX_ID - 4).join('') : fallback;
  if (!taken(slug)) return slug;
  for (let n = 2; ; n++) if (!taken(`${slug}-${n}`)) return `${slug}-${n}`;
}

export const freshNodeId = (diagram: Diagram, base: string) => freshSlug(base, 'node', (id) => diagram.nodes.some((n) => n.id === id));
export const freshGroupId = (diagram: Diagram, base: string) =>
  freshSlug(base, 'group', (id) => diagram.groups.some((g) => g.id === id));
export const freshEdgeId = (diagram: Diagram, from: string, to: string) =>
  firstFreeEdgeId(from, to, (id) => diagram.edges.some((e) => e.id === id));

// ── Changes ──────────────────────────────────────────────────────────────────

const nodeOf = (d: Diagram, id: string) => d.nodes.find((node) => node.id === id);
const edgeOf = (d: Diagram, id: string) => d.edges.find((edge) => edge.id === id);
const groupOf = (d: Diagram, id: string) => d.groups.find((group) => group.id === id);
const nodeValue = (node: DiagramNode) => (toValue({ nodes: [node], edges: [], groups: [], direction: 'LR' }).nodes as Json[])[0];
const edgeValue = (edge: DiagramEdge) => (toValue({ nodes: [], edges: [edge], groups: [], direction: 'LR' }).edges as Json[])[0];
const groupValue = (group: DiagramGroup) => (toValue({ nodes: [], edges: [], groups: [group], direction: 'LR' }).groups as Json[])[0];
const nullable = <T,>(value: T | undefined) => value === undefined ? null : value;

/** `changes::diff`: changes turning `old` into `next`, in apply order (moves left out: see the top). */
export function diff(old: Diagram, next: Diagram): DiagramChange[] {
  const removedNodes = new Set(old.nodes.filter((n) => !nodeOf(next, n.id)).map(({ id }) => id));
  const removedGroups = new Set(old.groups.filter((g) => !groupOf(next, g.id)).map(({ id }) => id));
  // An edge whose endpoints changed is a different connection: remove + add.
  const sameEnds = (a: DiagramEdge, b: DiagramEdge) => a.from === b.from && a.to === b.to;
  const kept = (e: DiagramEdge) => {
    const found = edgeOf(next, e.id);
    return found && sameEnds(e, found) ? found : undefined;
  };
  const changes: DiagramChange[] = [];
  for (const e of old.edges) {
    if (!kept(e) && !removedNodes.has(e.from) && !removedNodes.has(e.to)) changes.push({ op: 'remove_edge', edge: e.id });
  }
  for (const n of old.nodes) if (removedNodes.has(n.id)) changes.push({ op: 'remove_node', node: n.id });
  for (const g of old.groups) if (removedGroups.has(g.id)) changes.push({ op: 'remove_group', group: g.id });
  for (const g of next.groups) if (!groupOf(old, g.id)) changes.push({ op: 'add_group', group: groupValue(g) });
  for (const g of next.groups) {
    const o = groupOf(old, g.id);
    if (!o || (o.label === g.label && o.description === g.description)) continue;
    changes.push({ op: 'update_group', group: g.id, ...(o.label !== g.label && { label: g.label }),
      ...(o.description !== g.description && { description: nullable(g.description) }) });
  }
  if (old.direction !== next.direction) changes.push({ op: 'set_direction', direction: next.direction });
  for (const n of next.nodes) if (!nodeOf(old, n.id)) changes.push({ op: 'add_node', node: nodeValue(n) });
  for (const n of next.nodes) {
    const o = nodeOf(old, n.id);
    if (!o) continue;
    // Removing a group already took its members out.
    const oldGroup = o.group !== undefined && !removedGroups.has(o.group) ? o.group : undefined;
    const patch: Json = {
      ...(o.label !== n.label && { label: n.label }),
      ...(o.kind !== n.kind && { kind: n.kind }),
      ...(oldGroup !== n.group && { group: nullable(n.group) }),
      ...(o.description !== n.description && { description: nullable(n.description) }),
      ...(o.tech !== n.tech && { tech: nullable(n.tech) }),
      ...(o.status !== n.status && { status: nullable(n.status) }),
    };
    if (Object.keys(patch).length) changes.push({ op: 'update_node', node: n.id, ...patch });
  }
  const updates: DiagramChange[] = [];
  for (const e of next.edges) {
    const o = edgeOf(old, e.id);
    if (!o || !sameEnds(o, e)) {
      changes.push({ op: 'add_edge', edge: edgeValue(e) });
      continue;
    }
    if (o.label !== e.label || o.style !== e.style) {
      updates.push({ op: 'update_edge', edge: e.id, ...(o.label !== e.label && { label: nullable(e.label) }),
        ...(o.style !== e.style && { style: e.style }) });
    }
  }
  return [...changes, ...updates];
}

/** `changes::clean`: trimmed, empty → undefined, cut with "…". */
const clean = (value: unknown, max: number) => text(value, max);
/** A patch field: absent (unchanged), null (cleared) or its value. */
const field = (change: Json, key: string): { set: false } | { set: true; value: unknown } =>
  key in change && change[key] !== undefined ? { set: true, value: change[key] } : { set: false };

/** `changes::apply`: `d` with `change` (a copy), or why it can't be (everything is checked first). */
export function applyChange(d: Diagram, change: DiagramChange): Diagram | string {
  const next: Diagram = { direction: d.direction, nodes: d.nodes.map((n) => ({ ...n })), edges: d.edges.map((e) => ({ ...e })),
    groups: d.groups.map((g) => ({ ...g })) };
  const nodeIndex = (id: unknown) => next.nodes.findIndex((n) => n.id === id);
  const checkGroup = (node: string, group: string) => groupOf(next, group) ? undefined :
    `node "${node}": group "${group}" is not in groups`;
  switch (change.op) {
    case 'update_node': {
      const node = String(change.node);
      const i = nodeIndex(node);
      if (i < 0) return `unknown node "${node}"`;
      const group = field(change, 'group');
      if (group.set && group.value !== null) {
        const refused = checkGroup(node, String(group.value));
        if (refused) return refused;
      }
      const n = next.nodes[i];
      if (typeof change.label === 'string') n.label = clean(change.label, MAX_LABEL) ?? n.id;
      const kind = wire(NODE_KINDS, change.kind);
      if (kind) n.kind = kind;
      if (group.set) n.group = group.value === null ? undefined : String(group.value);
      const description = field(change, 'description');
      if (description.set) n.description = clean(description.value, MAX_TEXT);
      const tech = field(change, 'tech');
      if (tech.set) n.tech = clean(tech.value, MAX_LABEL);
      const status = field(change, 'status');
      if (status.set && (status.value === null || wire(STATUSES, status.value))) n.status = wire(STATUSES, status.value);
      for (const key of ['group', 'description', 'tech', 'status'] as const) if (n[key] === undefined) delete n[key];
      return next;
    }
    case 'add_node': {
      const raw = isRecord(change.node) ? change.node : {};
      const id = idOf(raw.id);
      if (id === undefined) return 'a new node needs an id';
      if (nodeOf(next, id)) return `node "${id}" already exists`;
      if (next.nodes.length >= MAX_NODES) return `too many nodes (at most ${MAX_NODES})`;
      const node = nodeFrom(raw, id);
      if (node.group !== undefined) {
        const refused = checkGroup(id, node.group);
        if (refused) return refused;
      }
      next.nodes.push(node);
      return next;
    }
    case 'remove_node': {
      const i = nodeIndex(change.node);
      if (i < 0) return `unknown node "${String(change.node)}"`;
      next.nodes.splice(i, 1);
      next.edges = next.edges.filter((e) => e.from !== change.node && e.to !== change.node);
      return next;
    }
    case 'add_edge': {
      const raw = isRecord(change.edge) ? change.edge : {};
      const id = idOf(raw.id);
      if (id === undefined) return 'a new edge needs an id';
      if (edgeOf(next, id)) return `edge "${id}" already exists`;
      if (next.edges.length >= MAX_EDGES) return `too many edges (at most ${MAX_EDGES})`;
      const [from, to] = [idOf(raw.from) ?? '', idOf(raw.to) ?? ''];
      for (const end of [from, to]) if (!nodeOf(next, end)) return `edge "${id}": node "${end}" does not exist`;
      next.edges.push(edgeFrom(raw, id, from, to));
      return next;
    }
    case 'update_edge': {
      const e = next.edges.find(({ id }) => id === change.edge);
      if (!e) return `unknown edge "${String(change.edge)}"`;
      const label = field(change, 'label');
      if (label.set) {
        e.label = clean(label.value, MAX_LABEL);
        if (e.label === undefined) delete e.label;
      }
      const style = wire(EDGE_STYLES, change.style);
      if (style) e.style = style;
      return next;
    }
    case 'remove_edge': {
      const i = next.edges.findIndex(({ id }) => id === change.edge);
      if (i < 0) return `unknown edge "${String(change.edge)}"`;
      next.edges.splice(i, 1);
      return next;
    }
    case 'add_group': {
      const raw = isRecord(change.group) ? change.group : {};
      const id = idOf(raw.id);
      if (id === undefined) return 'a new group needs an id';
      if (groupOf(next, id)) return `group "${id}" already exists`;
      if (next.groups.length >= MAX_GROUPS) return `too many groups (at most ${MAX_GROUPS})`;
      next.groups.push(groupFrom(raw, id));
      return next;
    }
    case 'update_group': {
      const g = next.groups.find(({ id }) => id === change.group);
      if (!g) return `unknown group "${String(change.group)}"`;
      if (typeof change.label === 'string') g.label = clean(change.label, MAX_LABEL) ?? g.id;
      const description = field(change, 'description');
      if (description.set) {
        g.description = clean(description.value, MAX_TEXT);
        if (g.description === undefined) delete g.description;
      }
      return next;
    }
    case 'remove_group': {
      const i = next.groups.findIndex(({ id }) => id === change.group);
      if (i < 0) return `unknown group "${String(change.group)}"`;
      next.groups.splice(i, 1);
      for (const n of next.nodes) if (n.group === change.group) delete n.group;
      return next;
    }
    case 'set_direction': {
      const direction = wire(DIRECTIONS, change.direction);
      if (!direction) return `unknown direction "${String(change.direction)}"`;
      next.direction = direction;
      return next;
    }
    default:
      return `unknown change "${String(change.op)}"`;
  }
}

/** `changes::describe`: one sentence about `change`, with labels rather than ids. */
export function describeChange(change: DiagramChange, before: Diagram, after: Diagram): string {
  const label = (id: string) => (nodeOf(after, id) ?? nodeOf(before, id))?.label ?? id;
  const groupLabel = (d: Diagram, id: string) => groupOf(d, id)?.label ?? id;
  const connection = (id: string) => {
    const e = edgeOf(after, id) ?? edgeOf(before, id);
    return e ? `${label(e.from)} → ${label(e.to)}` : id;
  };
  switch (change.op) {
    case 'update_node': {
      const node = String(change.node);
      const name = label(node);
      const parts: string[] = [];
      if (typeof change.label === 'string') parts.push(`renamed ${nodeOf(before, node)?.label ?? node} to ${change.label}`);
      const kind = wire(NODE_KINDS, change.kind);
      if (kind) parts.push(`changed ${name}'s kind to ${kind}`);
      const status = field(change, 'status');
      if (status.set) parts.push(status.value === null ? `cleared ${name}'s status` : `set ${name}'s status to ${String(status.value)}`);
      const description = field(change, 'description');
      if (description.set) parts.push(`${description.value === null ? 'cleared' : 'updated'} ${name}'s description`);
      const tech = field(change, 'tech');
      if (tech.set) parts.push(tech.value === null ? `cleared ${name}'s tech` : `updated ${name}'s tech to ${String(tech.value)}`);
      const group = field(change, 'group');
      if (group.set) {
        if (group.value !== null) parts.push(`moved ${name} into ${groupLabel(after, String(group.value))}`);
        else {
          const old = nodeOf(before, node)?.group;
          parts.push(old !== undefined ? `took ${name} out of ${groupLabel(before, old)}` : `took ${name} out of its group`);
        }
      }
      return parts.length ? parts.join(', ') : `updated ${name}`;
    }
    case 'add_node': {
      const raw = isRecord(change.node) ? change.node : {};
      const node = nodeFrom(raw, idOf(raw.id) ?? '');
      return `added ${node.label} (${node.kind})`;
    }
    case 'remove_node': {
      const node = String(change.node);
      const edges = before.edges.filter((e) => e.from === node || e.to === node).length;
      const name = label(node);
      if (edges === 0) return `removed ${name}`;
      return edges === 1 ? `removed ${name} (and its 1 connection)` : `removed ${name} (and its ${edges} connections)`;
    }
    case 'add_edge': {
      const raw = isRecord(change.edge) ? change.edge : {};
      const edgeLabel = text(raw.label, MAX_LABEL);
      return `connected ${label(idOf(raw.from) ?? '')} → ${label(idOf(raw.to) ?? '')}${edgeLabel !== undefined ? ` (label: ${edgeLabel})` : ''}`;
    }
    case 'update_edge': {
      const link = connection(String(change.edge));
      const parts: string[] = [];
      const newLabel = field(change, 'label');
      if (newLabel.set) parts.push(newLabel.value === null ? `removed the label of ${link}` : `relabeled ${link} to “${String(newLabel.value)}”`);
      const style = wire(EDGE_STYLES, change.style);
      if (style) parts.push(`made ${link} ${style}`);
      return parts.length ? parts.join(', ') : `updated ${link}`;
    }
    case 'remove_edge': return `disconnected ${connection(String(change.edge))}`;
    case 'add_group': {
      const raw = isRecord(change.group) ? change.group : {};
      return `created the group ${groupFrom(raw, idOf(raw.id) ?? '').label}`;
    }
    case 'update_group': {
      const group = String(change.group);
      const old = groupLabel(before, group);
      const name = typeof change.label === 'string' ? change.label : old;
      const parts: string[] = [];
      if (typeof change.label === 'string') parts.push(`renamed the group ${old} to ${change.label}`);
      const description = field(change, 'description');
      if (description.set) parts.push(`${description.value === null ? 'cleared' : 'updated'} the description of ${name}`);
      return parts.length ? parts.join(', ') : `updated the group ${name}`;
    }
    case 'remove_group': {
      const group = String(change.group);
      const name = groupLabel(before, group);
      const members = before.nodes.filter((n) => n.group === group).length;
      if (members === 0) return `removed the group ${name}`;
      return members === 1 ? `removed the group ${name} (its 1 node is now ungrouped)` :
        `removed the group ${name} (its ${members} nodes are now ungrouped)`;
    }
    case 'set_direction':
      return change.direction === 'TB' ? 'laid the diagram out top to bottom' : 'laid the diagram out left to right';
    default:
      return `changed the diagram (${String(change.op)})`;
  }
}

const EMPTY: Diagram = { nodes: [], edges: [], groups: [], direction: 'LR' };

/**
 * `changes::summarize`: the changes from `base` to `working` and a sentence each, every one described against the
 * whole before and after (not step by step, as the panels' `Edits::summarize`).
 */
export function summarizeDiagram(base: Json, working: Json): { changes: DiagramChange[]; summary: string[] } {
  const [old, next] = [readDiagram(base), readDiagram(working)];
  if (!old || !next) return { changes: [], summary: [] };
  const changes = diff(old, next);
  return { changes, summary: changes.map((change) => describeChange(change, old, next)) };
}

export const diagram: Editable<DiagramChange> = {
  diff(old, next) {
    const [a, b] = [readDiagram(old), readDiagram(next)];
    return a && b ? diff(a, b) : [];
  },

  apply(spec, change) {
    const read = parse(spec);
    if ('errors' in read) return read.errors.join('; ');
    const next = applyChange(read.diagram, change);
    return typeof next === 'string' ? next : toValue(next);
  },

  describe(change, before, after) {
    return describeChange(change, readDiagram(before) ?? EMPTY, readDiagram(after) ?? EMPTY);
  },
};

/** The node's group label (its id when the group is gone). */
export const groupName = (d: Diagram, id: string) => groupOf(d, id)?.label ?? id;
/** "API → Orders DB" for a connection. */
export const edgeName = (d: Diagram, edge: DiagramEdge) =>
  `${nodeOf(d, edge.from)?.label ?? edge.from} → ${nodeOf(d, edge.to)?.label ?? edge.to}`;
