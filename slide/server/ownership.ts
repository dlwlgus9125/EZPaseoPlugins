import fs from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { deckName, type DeckRow } from "../shared/deck";
import { message, missing } from "./files";
import { bookPath } from "./journal";

const lastFile = "last.json";
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const nameKey = (name: string) => process.platform === "win32" ? name.toLowerCase() : name;
const claimFile = (name: string) => "claim-" + digest(nameKey(name)) + ".json";

function read(root: string, file: string) {
  try { return deckName.safeParse(JSON.parse(fs.readFileSync(path.join(root, file), "utf8"))).data; }
  catch { return; }
}

function write(root: string, file: string, name: string) {
  const pending = path.join(root, randomUUID() + ".next");
  try {
    fs.writeFileSync(pending, JSON.stringify(name), { flag: "wx" });
    fs.renameSync(pending, path.join(root, file));
  } finally { fs.rmSync(pending, { force: true }); }
}

export function ownership(home: string) {
  const workspace = (dir: string) => bookPath(path.join(home, "owners"), dir, "");
  const folder = (dir: string, agent: string) => path.join(workspace(dir), digest(agent));
  const replacement = (dir: string, name: string) => path.join(workspace(dir), "replaced", digest(nameKey(name)));
  const claim = (dir: string, agent: string, name: string) => {
    const root = replacement(dir, name);
    return fs.existsSync(root) ? path.join(root, "current", digest(agent) + ".json")
      : path.join(folder(dir, agent), claimFile(name));
  };
  // 표지의 이름이 소유권이다. 내용이 깨지거나 열리지 않아도 있는 표지를 쓴다.
  const has = (dir: string, agent: string, name: string) => fs.existsSync(claim(dir, agent, name));
  return {
    has,
    replace(dir: string, agent: string, name: string) {
      try {
        if (has(dir, agent, name)) return false;
        const root = replacement(dir, name), current = path.join(root, "current");
        if (!fs.existsSync(root)) {
          let agents: string[];
          try { agents = fs.readdirSync(workspace(dir)); }
          catch (error) { if (missing(error) || (error as NodeJS.ErrnoException).code === "ENOTDIR") return false; throw error; }
          if (!agents.some(id => fs.existsSync(path.join(workspace(dir), id, claimFile(name))))) return false;
        }
        fs.mkdirSync(root, { recursive: true });
        try { fs.renameSync(current, path.join(root, randomUUID())); }
        catch (error) { if (!missing(error)) throw error; }
        return true;
      } catch (error) { console.error("[슬라이드 소유권]", message(error)); return false; }
    },
    mark(dir: string, agent: string, name: string) {
      try {
        const root = folder(dir, agent), file = claim(dir, agent, name);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        if (!fs.existsSync(file)) write(path.dirname(file), path.basename(file), name);
        fs.mkdirSync(root, { recursive: true });
        if (read(root, lastFile) !== name) write(root, lastFile, name);
      } catch (error) { console.error("[슬라이드 소유권]", message(error)); }
    },
    list(dir: string, agent: string, decks: DeckRow[]) {
      const owned = decks.filter(row => has(dir, agent, row.name));
      const last = read(folder(dir, agent), lastFile);
      return { decks: owned, last: last && owned.find(row => nameKey(row.name) === nameKey(last))?.name || null };
    },
  };
}
