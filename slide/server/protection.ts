import type { Edit, Target } from "../shared/deck";
import { equal, inspect, patch, structure, valueOf, type Value } from "./html";

type Step = { before: Value; at: number; turns: Set<number> };
export type Cell = {
  slide: string; target: Target; field: Edit["field"]; shape?: string;
  first: Value; value: Value; at: number; steps: Step[];
};
export const sameTarget = (a: Target, b: Target) => a.el === b.el && a.path.length === b.path.length && a.path.every((one, i) => one === b.path[i]);

export function remember(cells: Cell[], slide: string, edits: Edit[], before: string, after: string, at: number, turns: Set<number>) {
  const old = inspect(before), next = inspect(after);
  for (const { el, path, field } of edits) {
    const target = { el, path }, from = valueOf(before, old, target, field), value = valueOf(after, next, target, field);
    if (from === undefined || value === undefined || equal(from, value)) continue;
    const shape = path.length ? structure(next, target) : undefined;
    const i = cells.findIndex(cell => cell.slide === slide && cell.field === field && sameTarget(cell.target, target));
    const prior = cells[i];
    const extendsEdit = prior && prior.shape === (path.length ? structure(old, target) : undefined) && equal(prior.value, from);
    const steps = extendsEdit && turns.size ? [...prior.steps] : [];
    if (turns.size) steps.push({ before: from, at, turns: new Set(turns) });
    const cell = { slide, target, field, shape, first: extendsEdit ? prior.first : from, value, at, steps };
    if (i < 0) cells.push(cell);
    else cells[i] = cell;
  }
}

export function recover(html: string, cells: Cell[]) {
  let next = html;
  const released: Cell[] = [];
  for (const cell of cells) {
    if (!cell.steps.length) continue;
    const page = inspect(next);
    if (page.html === null) break;
    const { target, field, value, shape } = cell;
    if (target.path.length && structure(page, target) !== shape) { released.push(cell); continue; }
    const actual = valueOf(next, page, target, field);
    if (equal(actual, value)) continue;
    if (actual === undefined || !cell.steps.some(step => equal(actual, step.before))) { released.push(cell); continue; }
    try {
      const fixed = patch(next, page, target, field, value);
      if (inspect(fixed).html === null) throw new Error();
      next = fixed;
    } catch { released.push(cell); }
  }
  return { html: next, released };
}

export function releaseNotes(cells: Cell[], targets: { slide: string; target: Target | null }[], cutoff: number) {
  for (const cell of cells) {
    if (targets.some(note => note.slide === cell.slide && note.target?.el === cell.target.el)) {
      cell.steps = cell.steps.filter(step => step.at > cutoff);
      if (cell.steps.length) cell.first = cell.steps[0].before;
    }
  }
  return cells.filter(cell => cell.at > cutoff || !targets.some(note => note.slide === cell.slide && note.target?.el === cell.target.el));
}

export function changesOf(cells: Cell[], files: Record<string, string>) {
  const pages = new Map<string, ReturnType<typeof inspect>>();
  return cells.flatMap(({ slide, target, field, first, value, shape }) => {
    const html = files[slide + ".html"];
    if (html === undefined) return [];
    let page = pages.get(slide);
    if (!page) { page = inspect(html); pages.set(slide, page); }
    if (page.html === null) return [];
    const current = target.path.length && structure(page, target) !== shape ? undefined : valueOf(html, page, target, field);
    return [{ slide, ...target, field, first, value, current: current === undefined ? null : current, changed: !equal(current, value) }];
  });
}
