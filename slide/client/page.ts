import type { Edit, Note, Target } from "../shared/deck";

export type Draft = { target: Target; html: string; before: string; active: boolean };
export type Position = { zoom: number; dx: number; dy: number; selected: Target | null; draft: Draft | null };
export type Spot = Pick<Note, "target" | "spot" | "about">;
export type Scene = {
  key: string;
  size: [number, number];
  html: string | null;
  theme: string;
  assets: Record<string, string | null>;
  notes: Pick<Note, "id" | "no" | "target" | "spot" | "state">[];
  edits: Edit[];
  seen: number;
  problem: string;
};
export type Selection = { fontSize: number | null; colors: { name: string; color: string }[] };
export type PageInput =
  | { type: "scene"; scene: Scene; restore?: Position }
  | { type: "surface"; background: string; foreground: string; accent: string }
  | { type: "chunk"; key: string; data: string; first: boolean; last: boolean; mime: string }
  | { type: "asset-error"; key: string }
  | { type: "clear" | "remove" | "note" | "flush" }
  | { type: "finish"; request?: number }
  | { type: "keyboard"; top: number | null }
  | { type: "font-size"; delta: number }
  | { type: "color"; name: string }
  | { type: "rejected"; key: string; edit: Edit };
export type PageOutput =
  | { type: "ready" }
  | { type: "finished"; request: number }
  | { type: "state"; key: string; position: Position; selection: Selection | null }
  | { type: "edit"; key: string; id: number; edits: Edit[] }
  | { type: "note"; key: string; spot: Spot }
  | { type: "show-note"; key: string; id: string }
  | { type: "asset"; path: string; key: string };

export const initialPosition: Position = { zoom: 1, dx: 0, dy: 0, selected: null, draft: null };
