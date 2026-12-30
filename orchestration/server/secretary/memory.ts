// 비서의 기억. 파일 하나가 원본이고 볼 때마다 새로 읽는다. 비서의 도구와 화면이 같은 함수를 쓴다.
import fs from "node:fs"; import path from "node:path"; import { randomBytes } from "node:crypto";
import { defineAgentTool, type AgentToolContext } from "@getpaseo/plugin/server";
import { z } from "zod";
import { dayOf, howName, MEMORY_MAX, memorySchema, type Memory } from "../../shared/rpc";
import { nameOf } from "./agents";
import { memoryFile, writeSafely } from "./folder";

const fileSchema = z.object({ v: z.literal(1), items: z.array(memorySchema) });
/** 읽지 못하는 파일이면 던진다. 빈 것으로 보고 덮어쓰면 기억이 모두 사라진다. */
export function readMemory(): Memory[] {
  const file = memoryFile(); if (!fs.existsSync(file)) return [];
  try { return fileSchema.parse(JSON.parse(fs.readFileSync(file, "utf8"))).items; } catch { throw new Error(`기억 파일을 읽지 못했습니다: ${file}`); }
}
const listeners = new Set<(items: Memory[]) => void>();
export const onMemory = (tell: (items: Memory[]) => void) => { listeners.add(tell); return () => { listeners.delete(tell); }; };
function save(items: Memory[]) { writeSafely(memoryFile(), JSON.stringify({ v: 1, items }, null, 1)); for (const tell of listeners) tell(items); }

/** 기억은 한 줄이다. 줄바꿈을 두면 비서가 읽는 목록에 없는 줄을 꾸며 넣을 수 있다. */
const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();
export const newId = () => `m-${randomBytes(3).toString("hex")}`;
/** 새것이 위다. 같은 글이 같은 폴더에 이미 있으면 그대로 둔다. */
export function addMemory({ text, ...more }: Omit<Memory, "id">): Memory {
  const row = { text: oneLine(text), ...more }, items = readMemory(), same = items.find(one => one.text === row.text && one.place === row.place); if (same) return same;
  const made = { id: newId(), ...row }; save([made, ...items]); return made;
}
/** 없는 번호면 false */
export function editMemory(id: string, change: Partial<Memory>): boolean {
  const items = readMemory(); if (!items.some(row => row.id === id)) return false;
  save(items.map(row => row.id === id ? { ...row, ...change, ...(change.text ? { text: oneLine(change.text) } : {}) } : row)); return true;
}
export function removeMemory(id: string): boolean {
  const items = readMemory(), left = items.filter(row => row.id !== id); if (left.length === items.length) return false;
  save(left); return true;
}
/** 방금 지운 줄을 있던 자리에 돌려놓는다. */
export function restoreMemory(row: Memory, index: number): boolean {
  const items = readMemory(); if (items.some(one => one.id === row.id)) return false;
  save(items.toSpliced(index, 0, row)); return true;
}

/** 비밀번호, 카드·계좌·주민번호처럼 보이는 글. 비서가 적는 것만 막는다. */
export function secret(text: string): boolean {
  const line = oneLine(text); // 저장되는 모양으로 바꾼 뒤에 본다
  return /(비밀\s*번호|비번|암호|password|passcode|pin)\s*(은|는|이|가|:|=)?\s*\S*\d/i.test(line) || /\d(?:-?\d){9,}|\d{4}([ -]+\d{4}){3}/.test(line);
}
const key = (place: string) => { const full = path.resolve(place), end = full.endsWith(path.sep) ? full : full + path.sep; return process.platform === "win32" ? end.toLowerCase() : end; };
/** 어디서나 맞는 기억과, 그 폴더(또는 그 위)에 적어 둔 기억. 다른 폴더의 것은 섞지 않는다. */
export const memoriesFor = (items: readonly Memory[], place?: string) => items.filter(row => !row.place || !!place && key(place).startsWith(key(row.place)));
export function listText(items: readonly Memory[], place?: string): string {
  const list = memoriesFor(items, place), others = [...new Set(items.filter(row => !list.includes(row)).map(row => row.place!))];
  return [list.length ? `지금 기억 ${list.length}개(앞에서 읽은 것과 다르면 이것이 맞고, 여기 없는 것은 지우신 것이라 쓰지 않는다)\n${list.map(row => `${row.id} | ${row.text} | ${dayOf(row.at)} ${howName[row.how]}${row.place ? ` | ${row.place}에서만` : ""}`).join("\n")}` : "지금 기억하는 것이 없습니다. 앞에서 읽은 것이 있었다면 지우신 것이라 쓰지 않습니다.",
    ...(others.length ? [`다른 폴더의 기억은 뺐습니다. 그 폴더의 일이면 place를 적어 다시 읽습니다: ${others.join(", ")}`] : [])].join("\n");
}

export const memoryListTool = defineAgentTool({
  name: "ez_memory", title: "기억 읽기", description: "지금 기억을 읽습니다. 관련 폴더가 있으면 place에 전체 경로를 적습니다.",
  input: z.strictObject({ op: z.literal("list"), place: z.string().trim().min(1).optional() }),
  execute: ({ op, place }) => op === "list" ? { text: listText(readMemory(), place) } :
    { isError: true, text: "논의에서는 기억을 읽을 수 있습니다. op에 list를 적어 주세요." },
});

export const memoryTool = defineAgentTool({
  name: "ez_memory", title: "기억", description: "사용자에 대해 기억하는 것. 어느 op든 지금 목록 전체를 돌려준다. 사용자가 화면에서 고치거나 지울 수 있으니 쓸 때마다 다시 읽는다.",
  input: z.object({
    op: z.enum(["list", "add", "edit", "remove"]).describe("list 읽기 | add 적기: text, how | edit 고치기: id, text | remove 지우기: id"),
    id: z.string().optional().describe("edit, remove: 목록에 있는 번호"), text: z.string().trim().min(1).max(MEMORY_MAX).optional().describe("add, edit: 기억할 한 줄"),
    how: z.enum(["said", "asked"]).optional().describe("add: said 직접 말씀하신 것, asked 기억해 달라고 하신 것"),
    place: z.string().trim().min(1).optional().describe("지금 이야기하는 일의 폴더(전체 경로). list: 그 폴더의 기억도 함께 읽는다 | add: 그 폴더의 일에만 맞는 기억일 때만"),
  }),
  execute: async ({ op, id, text, how, place }, { agent, paseo }: AgentToolContext) => {
    const refuse = (why: string) => ({ isError: true, text: `${why}\n${listText(readMemory(), place)}` });
    if (op === "add" && place && (!path.isAbsolute(place) || /^[\\/]{2}/.test(place) || !fs.statSync(place, { throwIfNoEntry: false })?.isDirectory())) return refuse(`이 PC에 없는 폴더입니다: ${place}`);
    if (op !== "list" && op !== "remove" && !text) return refuse("text에 기억할 한 줄을 적어 주세요");
    if (op !== "list" && op !== "add" && !id) return refuse("id에 목록의 번호를 적어 주세요");
    if (text && secret(text)) return refuse("비밀번호와 카드·계좌 번호는 적지 않습니다");
    const at = new Date().toISOString(); let said = "";
    if (op === "add") said = `적었습니다: ${addMemory({ text: text!, at, how: how ?? "said", from: await nameOf(paseo, agent).catch(() => agent.title ?? "비서"), ...(place ? { place: path.resolve(place) } : {}) }).text}\n`;
    if (op === "edit") { if (!editMemory(id!, { text: text!, at, how: how ?? "said" })) return refuse(`없는 번호입니다: ${id}`); said = `고쳤습니다: ${text}\n`; }
    if (op === "remove") { if (!removeMemory(id!)) return refuse(`없는 번호입니다: ${id}`); said = "지웠습니다.\n"; }
    return { text: said + listText(readMemory(), place) };
  },
});
