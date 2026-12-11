// A review's edits as the desktop's `gentle_core::genui::review` makes them: one `{op: "decide", hunk, decision, comment?}`
// per hunk whose decision or comment changed, sent with Send decisions.

import { clone, isRecord, list, str, truncate, type Editable, type Json } from './util';

export type Decision = 'accepted' | 'rejected';
export type ReviewChange = { op: 'decide'; hunk: string; decision: Decision | null; comment?: string };

type Hunk = Json & { id: string };
type File = Json & { path: string; hunks: Hunk[] };

const filesOf = (spec: Json): File[] => list(spec.files).flatMap((file): File[] => isRecord(file) && typeof file.path === 'string' ?
  [{ ...file, path: file.path, hunks: list(file.hunks).filter((hunk): hunk is Hunk => isRecord(hunk) && typeof hunk.id === 'string') }] : []);
const hunkOf = (spec: Json, id: string) => filesOf(spec).flatMap((file) => file.hunks).find((hunk) => hunk.id === id);
export const decisionOf = (hunk: Json): Decision | null =>
  hunk.decision === 'accepted' || hunk.decision === 'rejected' ? hunk.decision : null;
const commentOf = (hunk: Json): string | null => str(hunk.comment) || null;

/** A trimmed comment, cut to 1000 characters; empty is none. */
const cleanComment = (comment: string | null | undefined) => comment?.trim() ? truncate(comment.trim(), 1000) : null;

/** `Review::hunk_name`: "hunk 2 of src/lib.rs" (only "src/lib.rs" for a file's only hunk). */
function hunkName(spec: Json, id: string): string {
  for (const file of filesOf(spec)) {
    const at = file.hunks.findIndex((hunk) => hunk.id === id);
    if (at >= 0) return file.hunks.length === 1 ? file.path : `hunk ${at + 1} of ${file.path}`;
  }
  return `hunk "${id}"`;
}

export const review: Editable<ReviewChange> = {
  diff(old, next) {
    return filesOf(next).flatMap((file) => file.hunks).flatMap((hunk): ReviewChange[] => {
      const before = hunkOf(old, hunk.id);
      if (!before) return [];
      const [decision, comment] = [decisionOf(hunk), commentOf(hunk)];
      if (decisionOf(before) === decision && commentOf(before) === comment) return [];
      return [{ op: 'decide', hunk: hunk.id, decision, ...(comment !== null && { comment }) }];
    });
  },

  apply(spec, change) {
    const hunk = hunkOf(spec, change.hunk);
    if (!hunk) return `unknown hunk "${change.hunk}"`;
    if (hunk.applied === true) return `${hunkName(spec, change.hunk)} is already applied`;
    const next = clone(spec);
    const comment = cleanComment(change.comment);
    next.files = list(next.files).map((file) => !isRecord(file) ? file : {
      ...file, hunks: list(file.hunks).map((raw) => {
        if (!isRecord(raw) || raw.id !== change.hunk) return raw;
        const hunkNext: Json = { ...raw };
        delete hunkNext.decision;
        delete hunkNext.comment;
        return { ...hunkNext, ...(change.decision && { decision: change.decision }), ...(comment && { comment }) };
      }),
    });
    return next;
  },

  describe(change, before, after) {
    const name = hunkName(after, change.hunk);
    const old = hunkOf(before, change.hunk);
    const parts: string[] = [];
    if (!old || decisionOf(old) !== change.decision) {
      parts.push(change.decision === 'accepted' ? `accepted ${name}` : change.decision === 'rejected' ? `rejected ${name}` :
        `left ${name} undecided`);
    }
    const comment = cleanComment(change.comment);
    if (!old || commentOf(old) !== comment) {
      if (comment === null) parts.push(`removed the comment on ${name}`);
      else parts.push(parts.length ? `commenting “${truncate(comment, 80)}”` : `commented on ${name}: “${truncate(comment, 80)}”`);
    }
    return parts.join(', ');
  },
};

/** "k of n" decided: hunks with a decision (applied ones count when decided). */
export function progress(spec: Json): { decided: number; total: number } {
  const hunks = filesOf(spec).flatMap((file) => file.hunks);
  return { decided: hunks.filter((hunk) => decisionOf(hunk) !== null).length, total: hunks.length };
}

/** The hunk's decision and comment changed (`Decide` as the card makes it: the same choice again is undecided). */
export function decided(spec: Json, id: string, decision: Decision | null, comment?: string | null): ReviewChange {
  const hunk = hunkOf(spec, id) ?? {};
  const next = comment === undefined ? commentOf(hunk) : cleanComment(comment);
  return { op: 'decide', hunk: id, decision, ...(next !== null && { comment: next }) };
}
