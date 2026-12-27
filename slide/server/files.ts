import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { deckName, deckSchema, ROOT, slideId, type Deck, type DeckRow, type SlideView } from "../shared/deck";
import { inspect, localImage, themeView } from "./html";

export const missing = (error: unknown) => (error as NodeJS.ErrnoException)?.code === "ENOENT";
export const message = (error: unknown) => error instanceof Error ? error.message : String(error);
export const changed = "그 사이 바뀌었습니다. 다시 눌러 주세요.";
export type Files = Record<string, string>;
const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const json = (text: string) => JSON.parse(text.replace(/^\uFEFF/, ""));

function contained(root: string, file: string) {
  const relative = path.relative(root, file);
  return relative !== ".." && !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative);
}

export function workspace(dir: string): string {
  // 워크스페이스가 잠시 없어도 같은 자리의 구독과 메모를 찾는다.
  const absolute = path.resolve(dir);
  let parent = absolute;
  for (;;) {
    try { return path.join(fs.realpathSync.native(parent), path.relative(parent, absolute)); }
    catch (error) {
      if (!missing(error)) throw error;
      const next = path.dirname(parent);
      if (next === parent) throw error;
      parent = next;
    }
  }
}

function existing(root: string, relative: string): string {
  const file = fs.realpathSync.native(path.join(root, relative));
  if (!contained(root, file)) throw new Error(relative + " 경로가 슬라이드 폴더 밖을 가리킵니다.");
  return file;
}

export function deckFolder(dir: string, name: string) {
  const base = existing(dir, ROOT), root = existing(base, deckName.parse(name));
  if (path.relative(path.join(base, name), root)) throw new Error("슬라이드 폴더가 다른 자리를 가리킵니다.");
  return root;
}

export function readText(root: string, relative: string): string | undefined {
  try {
    const file = existing(root, relative);
    if (!fs.statSync(file).isFile()) throw new Error(relative + "는 글 파일이 아닙니다.");
    return utf8.decode(fs.readFileSync(file));
  } catch (error) {
    if (!missing(error)) throw error;
    // 끊어진 링크는 없는 파일과 다르게 처리한다.
    try { if (fs.lstatSync(path.join(root, relative)).isSymbolicLink()) throw new Error(relative + " 링크를 읽을 수 없습니다."); }
    catch (inner) { if (!missing(inner)) throw inner; }
    return undefined;
  }
}

export function assetFile(root: string, relative: string) {
  if (!localImage.test(relative)) throw new Error("그림 경로가 올바르지 않습니다.");
  const file = existing(root, relative);
  if (!fs.statSync(file).isFile()) throw new Error("그림 파일이 아닙니다.");
  return file;
}

export function readAsset(dir: string, name: string, relative: string) {
  return fs.readFileSync(assetFile(deckFolder(dir, name), relative));
}

export function sameFiles(a: Files, b: Files) {
  return Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(key => a[key] === b[key]);
}

export function fileName(name: string) {
  return name === "deck.json" || name === "theme.css" || name.endsWith(".html") && slideId.safeParse(name.slice(0, -5)).success;
}

export function readDeck(dir: string, name: string) {
  let root: string;
  try { root = deckFolder(dir, name); }
  catch (error) { if (missing(error)) return null; throw error; }
  const files: Files = {}, problems: string[] = [], unreadable = new Map<string, string>();
  for (const file of fs.readdirSync(root).filter(fileName).sort()) {
    try { const raw = readText(root, file); if (raw !== undefined) files[file] = raw; }
    catch (error) { unreadable.set(file, file + " 읽기 오류. " + message(error)); }
  }
  let deck: Deck | undefined, incomplete = false, theme = "";
  try {
    if (unreadable.has("deck.json")) throw new Error(unreadable.get("deck.json"));
    if (files["deck.json"] === undefined) throw new Error("deck.json이 없습니다.");
    deck = deckSchema.parse(json(files["deck.json"]));
  } catch (error) {
    incomplete = !unreadable.has("deck.json") && (error instanceof SyntaxError || files["deck.json"] === undefined);
    problems.push(unreadable.get("deck.json") ?? "deck.json을 읽을 수 없습니다. " + (files["deck.json"] === undefined ? "파일이 없습니다." : message(error)));
  }
  try {
    if (unreadable.has("theme.css")) throw new Error(unreadable.get("theme.css"));
    theme = themeView(files["theme.css"] ?? "");
  } catch (error) { problems.push(message(error)); }

  const assets: Record<string, string | null> = {};
  const slides: SlideView[] = (deck?.slides ?? []).map(id => {
    const file = id + ".html", raw = files[file];
    if (raw === undefined) {
      incomplete ||= !unreadable.has(file);
      return { id, html: null, problems: [unreadable.get(file) ?? file + "이 없습니다."] };
    }
    const view = inspect(raw);
    incomplete ||= view.incomplete;
    const issues = [...view.problems];
    if (view.html !== null) for (const relative of view.assets) {
      try {
        const stat = fs.statSync(assetFile(root, relative), { bigint: true });
        assets[relative] = [stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(":");
      } catch (error) {
        assets[relative] = null;
        issues.push(relative + " 그림을 읽을 수 없습니다. " + (missing(error) ? "파일이 없습니다." : message(error)));
      }
    }
    return { id, html: view.html, problems: issues };
  });
  return { root, files, deck, incomplete, unreadable, theme, slides, assets, problems };
}
/** 파일을 읽지 않고 바뀌었는지만 본다. 열린 슬라이드를 0.08초마다 확인하므로 매번 읽으면 쪽이 많을 때 느려진다. */
export function stampOf(dir: string, name: string, assets: string[], others: string[]) {
  const root = path.join(dir, ROOT, name);
  let names: string[] = [];
  try { names = fs.readdirSync(root).filter(fileName).sort(); } catch (error) { if (!missing(error)) throw error; }
  return [...[...names, ...assets].map(file => path.join(root, file)), ...others].map(file => {
    try { const stat = fs.statSync(file, { bigint: true }); return [file, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(":"); }
    catch (error) { if (!missing(error)) throw error; return file; }
  }).join("|");
}
export type Snapshot = NonNullable<ReturnType<typeof readDeck>>;

export function deckRows(dir: string): DeckRow[] {
  let root: string, names: string[];
  try { root = existing(dir, ROOT); names = fs.readdirSync(root); }
  catch (error) { if (missing(error)) return []; throw error; }
  const rows: DeckRow[] = [];
  for (const name of names) {
    if (!deckName.safeParse(name).success) continue;
    try {
      const folder = deckFolder(dir, name), file = existing(folder, "deck.json");
      if (!fs.statSync(file).isFile()) continue;
      const raw = readText(folder, "deck.json");
      const deck = deckSchema.parse(json(raw!));
      const at = Math.max(fs.statSync(file).mtimeMs, fs.statSync(folder).mtimeMs, ...["theme.css", ...deck.slides.map(id => id + ".html")].map(key => {
        try { return fs.statSync(existing(folder, key)).mtimeMs; } catch { return 0; }
      }));
      rows.push({ name, title: deck.title, slides: deck.slides.length, at: new Date(at).toISOString() });
    } catch { /* 완성된 목록 파일만 단추에 보인다. */ }
  }
  return rows.sort((a, b) => b.at.localeCompare(a.at) || a.name.localeCompare(b.name));
}

// 원본 재확인과 이름 바꾸기 사이에는 다른 작업에 제어를 넘기지 않는다.
export function putText(root: string, relative: string, before: string | undefined, after: string | undefined) {
  const file = path.join(root, relative), temp = path.join(root, ".ez-slide-" + randomUUID() + ".next");
  try {
    if (after !== undefined) fs.writeFileSync(temp, after, { flag: "wx" });
    if (readText(root, relative) !== before) return false;
    if (after !== undefined) fs.renameSync(temp, file);
    else if (before !== undefined) fs.unlinkSync(file);
    return true;
  } finally { fs.rmSync(temp, { force: true }); }
}

export function createDeck(dir: string, name: string, deck: Deck) {
  const base = path.join(dir, ROOT), dest = path.join(base, deckName.parse(name));
  if (!fs.statSync(dir).isDirectory()) throw new Error("워크스페이스 폴더가 없습니다.");
  fs.mkdirSync(base, { recursive: true });
  const root = existing(dir, ROOT);
  try { fs.lstatSync(dest); deckFolder(dir, name); return false; }
  catch (error) { if (!missing(error)) throw error; }
  const temp = fs.mkdtempSync(path.join(root, ".ez-slide-"));
  try {
    fs.writeFileSync(path.join(temp, "theme.css"), ":root {\n  --bg: #ffffff;\n  --ink: #171717;\n  --accent: #335eea;\n}\n");
    fs.writeFileSync(path.join(temp, "deck.json"), JSON.stringify(deck, null, 2) + "\n");
    // Windows와 POSIX에서 비어 있는 기존 폴더도 건드리지 않는다.
    try { fs.mkdirSync(dest); } catch (error) { if ((error as NodeJS.ErrnoException).code === "EEXIST") return false; throw error; }
    try {
      fs.renameSync(path.join(temp, "theme.css"), path.join(dest, "theme.css"));
      fs.renameSync(path.join(temp, "deck.json"), path.join(dest, "deck.json"));
    } catch (error) {
      fs.rmSync(path.join(dest, "theme.css"), { force: true });
      try { fs.rmdirSync(dest); } catch { /* 외부에서 생긴 파일은 보존한다. */ }
      throw error;
    }
    return true;
  } finally {
    for (const file of ["deck.json", "theme.css"]) fs.rmSync(path.join(temp, file), { force: true });
    fs.rmdirSync(temp);
  }
}
