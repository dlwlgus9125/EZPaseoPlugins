import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { z } from "zod";
import { noteSchema } from "../shared/deck";
import { changed, fileName, message, putText, readText } from "./files";

export const dataFolder = () => path.join(process.env.PASEO_HOME || path.join(os.homedir(), ".paseo"), "plugin-data", "ez-slide");
export const historySchema = z.object({
  rev: z.number(),
  frames: z.array(z.object({ files: z.record(z.string().refine(fileName), z.string()), at: z.number(), group: z.string() })).max(100),
});
export const notesSchema = z.object({
  next: z.number().int().positive(),
  notes: z.array(noteSchema),
}).refine(({ next, notes }) => notes.every(note => note.no > 0 && note.no < next) &&
  new Set(notes.map(note => note.id)).size === notes.length && new Set(notes.map(note => note.no)).size === notes.length);
export const emptyHistory = (): z.output<typeof historySchema> => ({ rev: 0, frames: [] });
export const emptyNotes = (): z.output<typeof notesSchema> => ({ next: 1, notes: [] });
export type History = ReturnType<typeof emptyHistory>;

export const bookPath = (home: string, dir: string, name: string) => path.join(home, createHash("sha256")
  .update(JSON.stringify(process.platform === "win32" ? [dir.toLowerCase(), name.toLowerCase()] : [dir, name])).digest("hex"));

export function readBook<S extends z.ZodType>(root: string, file: string, schema: S, empty: () => z.output<S>) {
  try {
    const raw = readText(root, file);
    return { raw, data: raw === undefined ? empty() : schema.parse(JSON.parse(raw)) };
  } catch (error) { throw new Error(file + "을 읽을 수 없습니다. " + message(error)); }
}

export function changeBook<S extends z.ZodType, R>(
  root: string, file: string, schema: S, empty: () => z.output<S>, update: (old: z.output<S>) => { data: z.output<S>; result: R },
): R {
  fs.mkdirSync(root, { recursive: true });
  for (let attempt = 0; attempt < 5; attempt++) {
    const old = readBook(root, file, schema, empty), { data, result } = update(old.data);
    if (data === old.data || putText(root, file, old.raw, JSON.stringify(schema.parse(data)))) return result;
  }
  throw new Error(changed);
}
