import type { Item, Surface, SurfaceKind } from '../../protocol';

export const SURFACE_KINDS: readonly SurfaceKind[] = [
  'diagram', 'table', 'form', 'checklist', 'kanban', 'chart', 'sequence', 'erd', 'state', 'timeline', 'html', 'review',
];
export const isSurfaceKind = (kind: string): kind is SurfaceKind => (SURFACE_KINDS as readonly string[]).includes(kind);

/** Kinds the desktop draws for the phone as Mermaid (and the diagram also as SVG). */
export const CANVAS_KINDS: readonly SurfaceKind[] = ['diagram', 'sequence', 'erd', 'state', 'timeline'];

export const GENTLE_UI_TOOL = 'gentle_ui';
export const GENTLE_UI_EVENT = 'gentle-ui.event';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const isFilled = (value: unknown): value is string => typeof value === 'string' && value.length > 0;
const isVersion = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0;

export type ItemSurface =
  | { id: string; action: 'show' | 'update' | 'close'; callId: string; version?: number }
  | { id: string; action: 'event'; version: number; inserted: boolean };

/**
 * The surface a transcript item belongs to: a `gentle_ui` call's `ui` (none while a `show` runs: its id comes with
 * its result), or a `gentle-ui.event` message's.
 */
export function itemSurface(item: Item): ItemSurface | undefined {
  if (item.kind === 'tool' && item.name === GENTLE_UI_TOOL) {
    const ui: unknown = item.ui;
    if (!isRecord(ui) || !isFilled(ui.id)) return undefined;
    if (ui.action !== 'show' && ui.action !== 'update' && ui.action !== 'close') return undefined;
    return { id: ui.id, action: ui.action, callId: item.callId, ...(isVersion(ui.version) && { version: ui.version }) };
  }
  if (item.kind === 'message' && item.type === GENTLE_UI_EVENT) {
    const ui: unknown = item.ui;
    if (!isRecord(ui) || !isFilled(ui.id) || !isVersion(ui.version)) return undefined;
    return { id: ui.id, action: 'event', version: ui.version, inserted: ui.inserted === true };
  }
  return undefined;
}

/**
 * What the surfaces depend on in the transcript: every `gentle_ui` call (its place, status, surface and version) and
 * every `gentle-ui.event` message. A new key means the desktop may hold newer snapshots.
 */
export function surfaceKey(items: readonly Item[] | undefined): string {
  if (!items) return '';
  const parts: string[] = [];
  items.forEach((item, index) => {
    if (item.kind === 'tool' && item.name === GENTLE_UI_TOOL) {
      const ref = itemSurface(item);
      parts.push(`${index}:t:${item.callId}:${item.status}:${ref ? `${ref.action}:${ref.id}:${ref.version ?? ''}` : ''}`);
    } else if (item.kind === 'message' && item.type === GENTLE_UI_EVENT) {
      const ref = itemSurface(item);
      parts.push(`${index}:e:${ref ? `${ref.id}:${ref.version}` : item.text.length}`);
    }
  });
  return parts.join('\n');
}

/** An item's place as a surface home: `t:<callId>` for a call, `m:<id>:<version>` for an inserted template. */
export function homeKey(item: Item): string | undefined {
  const ref = itemSurface(item);
  if (!ref) return undefined;
  if (ref.action === 'event') return ref.inserted ? `m:${ref.id}:${ref.version}` : undefined;
  return item.kind === 'tool' && item.status !== 'failed' ? `t:${ref.callId}` : undefined;
}

/**
 * Where each surface's live card is drawn, as on the desktop: its latest `gentle_ui` item that didn't fail, or the
 * message that inserted it from a template when no call came after.
 */
export function surfaceHomes(items: readonly Item[] | undefined): Map<string, string> {
  const homes = new Map<string, string>();
  for (const item of items ?? []) {
    const key = homeKey(item);
    if (key) homes.set(itemSurface(item)!.id, key);
  }
  return homes;
}

function isSurface(value: unknown): value is Surface {
  if (!isRecord(value) || !isFilled(value.id) || !isVersion(value.version) || !isFilled(value.kind)) return false;
  if (value.title !== undefined && typeof value.title !== 'string') return false;
  return value.export === undefined || isRecord(value.export);
}

/** A `genui_surfaces` answer's well-formed surfaces; undefined when the answer isn't one. */
export function readSurfaces(value: unknown): Surface[] | undefined {
  if (!isRecord(value) || !Array.isArray(value.surfaces)) return undefined;
  return value.surfaces.filter(isSurface);
}

/** The desktop's own exports, only when they are non-empty text. */
export function surfaceExport(surface: Surface): { svg?: string; mermaid?: string } {
  const exported: unknown = surface.export;
  if (!isRecord(exported)) return {};
  return {
    ...(isFilled(exported.svg) && { svg: exported.svg }),
    ...(isFilled(exported.mermaid) && { mermaid: exported.mermaid }),
  };
}
