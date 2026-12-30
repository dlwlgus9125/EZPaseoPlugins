// 비서가 챙기는 일의 장부. 파일 하나가 원본이다. 여기서는 시각과 본 것만 받아 다음을 정하고, Paseo도 AI도 부르지 않는다(부르는 쪽은 wake.ts).
// 대기의 차례: armed 기다림 → due 볼 때가 됨 → read 비서가 읽음 → told 답변까지 끝남. 업무를 보는 대기는 told 뒤에 다시 armed가 된다.
import fs from "node:fs"; import path from "node:path"; import { randomBytes } from "node:crypto";
import { z } from "zod";
import { busy, clock as clockOf, docLabel, kids, runTitle, tops, type Agent, type World } from "../../shared/record";
import { dayOf } from "../../shared/rpc";
import { dataHome, writeSafely } from "./folder";

const text = z.string().min(1), MIN = 60_000;
export const waitSchema = z.object({
  id: text, kind: z.enum(["time", "work", "file"]), /** 그때 무엇을 볼지 */ why: z.string().default(""), at: text.optional(), path: text.optional(), /** 사용자가 직접 정한 시각. 밤에도 지킨다 */ own: z.boolean().default(false),
  state: z.enum(["armed", "due", "read", "told", "dropped"]).default("armed"), /** 이미 알렸거나 기준으로 삼은 모습 */ mark: z.string().optional(), /** 새로 보이는 모습과 처음 본 때 */ seen: z.object({ key: text, at: text }).optional(),
  /** 볼 때가 된 때와, 무엇이 달라졌는지 */ due: text.optional(), what: z.string().optional(), /** 이 대기를 부른 글의 번호와 횟수, 다시 부르기 전에 쉬는 때 */ call: text.optional(), tries: z.number().int().default(0), hold: text.optional(), /** 끝내 비서를 깨우지 못함 */ lost: z.boolean().optional(), /** 읽고 답변하는 중인 비서 대화와 그 답변의 번호 */ by: text.optional(), turn: text.optional(),
});
export type Wait = z.output<typeof waitSchema>;
export const itemSchema = z.object({
  id: text, title: text, goal: z.string().default(""), done: z.array(text).default([]), place: text.optional(), /** 넘긴 업무의 번호(id와 같다)와 맡은 대화 */ run: text.optional(), agent: text.optional(),
  state: z.enum(["active", "done", "dropped"]).default("active"), next: z.string().default(""), notes: z.array(z.object({ at: text, text })).default([]), waits: z.array(waitSchema).default([]), made: text, at: text, /** 사용자의 새 말씀 없이 스스로 다시 본 횟수 */ rounds: z.number().int().default(0), /** 읽는 답변 안에서 끝났다고 적음. 그 답변이 끝나야 정말 끝난다 */ closing: z.boolean().optional(),
});
export type Care = z.output<typeof itemSchema>;
/** 비서에게 보내는 글. 한 번에 하나만 살아 있다. sent가 없으면 아직 받아들여지지 않은 것이고, 그때는 같은 번호로 다시 보낸다. */
const wakeSchema = z.object({ id: text, at: text, to: text.optional(), sent: text.optional(), fails: z.number().int().default(0), next: text.optional(), /** 비서가 오래 다른 답변을 하고 있어 알림으로 먼저 알림 */ noticed: z.boolean().optional() });
export const ledgerSchema = z.object({ v: z.literal(1), born: text, items: z.array(itemSchema).default([]), wake: wakeSchema.optional(), last: text.optional() });
export type Ledger = z.output<typeof ledgerSchema>;

export const LIMITS = { items: 40, waits: 10, notes: 12, rounds: 20, settle: 45_000, gap: 5 * MIN, retry: [3 * MIN, 10 * MIN, 30 * MIN], night: [23, 7] } as const;
export const careFile = () => path.join(dataHome(), "ez-orchestration", "care.json");
export const newId = (head: string) => `${head}-${randomBytes(3).toString("hex")}`;
export const empty = (now: string): Ledger => ({ v: 1, born: now, items: [] });

/** 읽지 못하는 파일이면 던진다. 빈 것으로 보고 덮어쓰면 챙기던 일이 모두 사라진다. */
export function readCare(file = careFile()): Ledger | null {
  if (!fs.existsSync(file)) return null;
  try { return ledgerSchema.parse(JSON.parse(fs.readFileSync(file, "utf8"))); } catch { throw new Error(`챙기는 일의 파일을 읽지 못했습니다: ${file}`); }
}
const listeners = new Set<(ledger: Ledger) => void>();
export const onCare = (tell: (ledger: Ledger) => void) => { listeners.add(tell); return () => { listeners.delete(tell); }; };
/** 읽고, 고치고, 적는 것이 한 번에 끝난다(사이에 기다림이 없다). 바뀐 것이 없으면 적지 않는다. */
export function updateCare(make: (ledger: Ledger) => Ledger, now = new Date().toISOString()): Ledger {
  const before = readCare(), next = make(before ?? empty(now));
  if (!before || next !== before) { writeSafely(careFile(), JSON.stringify(next, null, 1)); for (const tell of listeners) tell(next); }
  return next;
}

/** 바뀐 줄이 없으면 같은 장부를 그대로 돌려준다. */
export function mapWaits(ledger: Ledger, change: (wait: Wait, item: Care) => Wait): Ledger {
  let touched = false;
  const items = ledger.items.map(item => { let mine = false; const waits = item.waits.map(wait => { const next = change(wait, item); if (next !== wait) mine = true; return next; }); if (!mine) return item; touched = true; return { ...item, waits }; });
  return touched ? { ...ledger, items } : ledger;
}
export const edit = (ledger: Ledger, id: string, change: (item: Care) => Care): Ledger => ({ ...ledger, items: ledger.items.map(item => item.id === id ? change(item) : item) });

// ── 넘긴 업무가 지금 알릴 만한 모습인가 ──
export interface Signal { key: string; what: string; /** 이만큼 그대로여야 알린다 */ wait: number; /** 사용자가 그 대화에서 이미 보심 */ seen?: boolean }
const below = (world: World, id: string): Agent[] => kids(world, id).flatMap(agent => [agent, ...below(world, agent.id)]);
/** 끝남, 막힘, 멈춤. 알릴 것이 없으면 null. 대화에 남은 기록만 본다. */
export function signalOf(world: World, top: Agent): Signal | null {
  if (top.archived || top.work?.state === "stopped") return null;
  const ask = [top, ...below(world, top.id)].flatMap(agent => agent.pending)[0]; if (ask) return { key: `ask:${ask.id}`, what: "막힘. 허락이나 답을 기다림", wait: 5 * MIN };
  const doc = world.open.find(one => one.agentId === top.id && one.kind !== "report"); if (doc) return { key: `doc:${doc.id}`, what: `막힘. ${docLabel(doc)}의 답을 기다림`, wait: 5 * MIN };
  if (busy(world, top.id)) return null;
  const report = world.docs.filter(one => one.agentId === top.id && one.kind === "report").at(-1);
  if (top.work?.state === "reported" && report) return { key: `report:${report.id}`, what: "끝남. 보고서를 냄", wait: LIMITS.settle, seen: !!report.answer };
  return top.work && top.work.state !== "reported" ? { key: "still", what: "멈춤. 보고 없이 쉬는 중", wait: 10 * MIN } : null;
}
const handed = (world: World) => tops(world).filter(agent => agent.from && agent.run);

/** 넘긴 업무를 장부에 올린다. 장부가 생기기 전에 넘긴 것은 지금 모습을 기준으로 삼아, 옛일로 깨우지 않는다. */
export function adopt(ledger: Ledger, world: World, now: string): Ledger {
  const have = new Set(ledger.items.map(item => item.id)), fresh = handed(world).filter(agent => !agent.archived && !have.has(agent.run!)).map((agent): Care => {
    const doc = world.docs.find(one => one.agentId === agent.from!.agentId && one.id === agent.from!.doc), input = doc?.kind === "handoff" ? doc.input : undefined, old = agent.startedAt < Date.parse(ledger.born), now_ = old ? signalOf(world, agent) : null;
    return { id: agent.run!, run: agent.run!, agent: agent.id, title: runTitle(agent), goal: input?.goal ?? "", done: input?.output ?? [], place: agent.cwd, state: old && now_?.key.startsWith("report:") ? "done" : "active", next: "", notes: [], rounds: 0, made: now, at: now, waits: [{ id: "work", kind: "work", why: "끝나거나 막히면 알린다", own: false, state: "armed", tries: 0, ...(now_ ? { mark: now_.key } : {}) }] };
  });
  return fresh.length ? { ...ledger, items: [...fresh, ...ledger.items] } : ledger;
}

const due = (wait: Wait, now: string, what: string, mark?: string): Wait => { const { seen: _seen, ...rest } = wait; return { ...rest, state: "due", due: now, what, ...(mark ? { mark } : {}) }; };
/** 지금 보이는 것으로 볼 때가 된 대기를 고른다. files는 파일의 지금 지문(보지 않은 것은 없다). world가 없으면 업무는 건너뛴다. */
export function look(ledger: Ledger, now: string, { world, files = {} }: { world?: World | null; files?: Record<string, string> }): Ledger {
  const clock = Date.parse(now), works = world ? new Map(handed(world).map(agent => [agent.run!, agent])) : null;
  // 끝난 업무에 다시 말을 거셨으면 다시 챙긴다. 그만 챙기기로 한 것은 그대로 둔다.
  const again = works ? ledger.items.filter(item => item.state === "done" && item.run && works.get(item.run) && busy(world!, works.get(item.run)!.id)).map(item => item.id) : [];
  const named = (item: Care) => { const top = item.state !== "dropped" && item.run ? works?.get(item.run) : undefined; return top ? runTitle(top) : item.title; }; // 맡은 대화가 업무 이름을 고치면 따른다
  const base = again.length || ledger.items.some(item => named(item) !== item.title) ? { ...ledger, items: ledger.items.map(item => ({ ...item, title: named(item), ...(again.includes(item.id) ? { state: "active" as const, at: now } : {}) })) } : ledger;
  const next = mapWaits(base, (wait, item) => {
    if (item.state !== "active") return wait;
    if (wait.kind === "time") return wait.state === "armed" && Date.parse(wait.at!) <= clock ? due(wait, now, `정한 시각이 됨(${dayOf(wait.at!)} ${clockOf(wait.at!)})`) : wait;
    if (wait.kind === "file") return wait.state === "armed" && files[wait.path!] !== undefined && files[wait.path!] !== wait.mark ? due(wait, now, files[wait.path!] === "none" ? "파일이 없어짐" : wait.mark === "none" ? "파일이 생김" : "파일의 내용이 바뀜", files[wait.path!]) : wait;
    if (!works || wait.state !== "armed" && wait.state !== "due") return wait;
    const top = works.get(item.run!); if (!top) return wait; // 목록에서 못 찾은 것을 풀린 것으로 보지 않는다
    const signal = signalOf(world!, top);
    // 비서가 읽기 전에 풀렸으면(직접 답하셨으면) 알리지 않는다.
    if (wait.state === "due") { if (signal?.key === wait.mark && !signal?.seen) return wait; const { due: _due, what: _what, mark: _mark, ...rest } = wait; return { ...rest, state: "armed" }; }
    if (!signal) { if (!wait.seen && wait.mark !== "still") return wait; const { seen: _seen, mark, ...rest } = wait; return { ...rest, ...(mark && mark !== "still" ? { mark } : {}) }; }
    if (signal.key === wait.mark) return wait;
    if (signal.seen) { const { seen: _seen, ...rest } = wait; return { ...rest, mark: signal.key }; }
    if (wait.seen?.key !== signal.key || Date.parse(wait.seen.at) > clock) return { ...wait, seen: { key: signal.key, at: now } };
    return clock - Date.parse(wait.seen.at) >= signal.wait ? due(wait, now, signal.what, signal.key) : wait;
  });
  // 보고서를 이미 보셨거나 대화를 보관하셨으면 알릴 것 없이 끝난 일이다.
  const over = works ? next.items.filter(item => { const top = item.state === "active" && item.run ? works.get(item.run) : undefined, wait = item.waits.find(one => one.kind === "work"); return top && (top.archived || wait?.state === "armed" && wait.mark?.startsWith("report:") && signalOf(world!, top)?.key === wait.mark) && item.waits.every(one => one.kind === "work" ? one.state === "armed" : one.state !== "armed" && one.state !== "due" && one.state !== "read"); }).map(item => item.id) : [];
  return over.length ? { ...next, items: next.items.map(item => over.includes(item.id) ? { ...item, state: "done" as const, at: now } : item) } : next;
}

// ── 깨우기 ──
export interface Due { item: Care; wait: Wait }
export const dues = (ledger: Ledger, state: Wait["state"] = "due"): Due[] => ledger.items.filter(item => item.state === "active").flatMap(item => item.waits.filter(wait => wait.state === state).map(wait => ({ item, wait })));
/** offset은 이 PC 시계가 표준시보다 몇 분 빠른지 */
export const night = (now: string, offset: number) => { const hour = new Date(Date.parse(now) + offset * MIN).getUTCHours(); return hour >= LIMITS.night[0] || hour < LIMITS.night[1]; };
const after = (now: string, ms: number) => new Date(Date.parse(now) + ms).toISOString();
/** since부터 ms가 아직 지나지 않았는가. 시계가 뒤로 돌아가 since가 앞날이면 지난 것으로 본다. */
const within = (since: string | undefined, now: string, ms: number) => { const gone = Date.parse(now) - Date.parse(since ?? ""); return gone >= 0 && gone < ms; };
const noWake = ({ wake: _wake, ...rest }: Ledger): Ledger => rest;

/** 지금 깨울 때면 깨우는 글의 번호를 적은 장부를 준다. 먼저 적고 보낸다. 같은 번호는 Paseo가 한 번만 받으므로, 보낸 뒤 적기 전에 꺼져도 두 번 가지 않는다. 앞의 글이 살아 있으면 기다린다. 비서가 읽을 때 새로 온 것까지 함께 읽는다. */
export function ring(ledger: Ledger, now: string, offset: number, destination?: (due: Due) => string | undefined): Ledger {
  const list = dues(ledger); if (ledger.wake) return list.some(({ wait }) => wait.call === ledger.wake!.id) ? ledger : noWake(ledger);
  const dark = night(now, offset), eligible = list.filter(({ wait }) => wait.tries < LIMITS.retry.length && (wait.own || !dark) && !(wait.hold && Date.parse(wait.hold) > Date.parse(now) && Date.parse(wait.hold) - Date.parse(now) <= LIMITS.retry[2])); if (!eligible.length) return ledger;
  const next = eligible.find(({ wait }) => wait.own) ?? eligible[0]!;
  const to = destination?.(next), ready = destination ? eligible.filter(one => destination(one) === to) : eligible;
  // 직접 정하신 시각은 바로, 나머지는 잠깐 모아서 한 번에. 앞의 것과 사이를 둔다.
  if (!ready.some(({ wait }) => wait.own) && (ready.every(({ wait }) => wait.kind !== "work" && within(wait.due, now, LIMITS.settle)) || within(ledger.last, now, LIMITS.gap))) return ledger;
  const id = newId("ez-wake"), mine = new Set(ready.map(({ wait }) => wait)); return { ...mapWaits(ledger, wait => mine.has(wait) ? { ...wait, call: id, tries: wait.tries + 1 } : wait), wake: { id, at: now, fails: 0, ...(to ? { to } : {}) } };
}
/** 누구에게 보낼지를 보내기 전에 적는다. 보낸 뒤 적기 전에 꺼져도 다른 대화로 가지 않는다. */
export const aim = (ledger: Ledger, id: string, to: string): Ledger => ledger.wake?.id === id && ledger.wake.to !== to ? { ...ledger, wake: { ...ledger.wake, to } } : ledger;
export const sent = (ledger: Ledger, id: string, now: string): Ledger => ledger.wake?.id === id ? { ...ledger, wake: { ...ledger.wake, sent: now } } : ledger;
/** 보내지 못했다. 받았는지 알 수 없으므로 같은 번호로 사이를 늘려 가며 다시 보낸다. */
export const unsent = (ledger: Ledger, id: string, now: string): Ledger => ledger.wake?.id === id ? { ...ledger, wake: { ...ledger.wake, fails: ledger.wake.fails + 1, next: after(now, Math.min(5 * MIN, 15_000 * 2 ** ledger.wake.fails)) } } : ledger;

/** 비서가 읽었다. 답변이 끝나야 알린 것이 된다. 부른 글은 할 일을 마쳤다. */
export function readDue(ledger: Ledger, by: string, turn?: string, accept: (due: Due) => boolean = () => true): Ledger {
  const next = mapWaits(ledger, (wait, item) => wait.state === "due" && item.state === "active" && accept({ item, wait })
    ? { ...wait, state: "read", by, ...(turn ? { turn } : {}) } : wait);
  return next.wake && !dues(next).some(({ wait }) => wait.call === next.wake!.id) ? noWake(next) : next;
}
/** 지금 읽고 답변하는 중인 비서 대화들. 비서 대화가 둘이면 저마다 읽은 것만 끝낸다. */
export const readers = (ledger: Ledger | null): string[] => [...new Set((ledger?.items ?? []).flatMap(item => item.waits.flatMap(wait => wait.state === "read" ? [wait.by ?? ""] : [])))];
/** 그 대화가 그 답변에서 읽은 것인가. 답변의 번호를 모르면 대화만 본다. */
export const readBy = (by?: string, turn?: string | null) => (wait: Wait) => wait.state === "read" && (by === undefined || (wait.by ?? "") === by && (!turn || !wait.turn || wait.turn === turn));
const told = (item: Care, now: string, mine: (wait: Wait) => boolean, lost = false): Care => {
  const hit = item.waits.filter(mine); if (!hit.length || item.state !== "active") return item;
  const others = item.waits.some(wait => !hit.includes(wait) && (wait.state === "read" || wait.state === "due")); // 다른 비서 대화가 읽는 중이거나 새로 온 것까지 알려야 끝난다
  const over = item.run && hit.some(wait => wait.kind === "work" && wait.mark?.startsWith("report:")) && item.waits.every(wait => wait.kind === "work" || hit.includes(wait) || !live(wait)), { closing, ...rest } = item;
  return { ...rest, at: now, rounds: item.rounds + (hit.some(wait => wait.kind !== "work" && !wait.own) ? 1 : 0), ...(over || closing && !others ? { state: "done" as const } : closing ? { closing } : {}), waits: item.waits.map(wait => { if (!hit.includes(wait)) return wait; const { due: _due, call: _call, hold: _hold, lost: _lost, by: _by, turn: _turn, ...keep } = wait; return { ...keep, tries: 0, state: wait.kind === "work" ? "armed" as const : "told" as const, ...(lost ? { lost } : {}) }; }) };
};
export const live = (wait: Wait) => wait.state === "armed" || wait.state === "due" || wait.state === "read";
/** 읽은 것을 끝낸다. 업무를 보는 대기는 다음 변화를 다시 기다리고, 보고까지 끝난 업무는 끝난 일이 된다. 읽는 사이에 새로 온 것은 다음 글로 부른다. */
export const settle = (ledger: Ledger, now: string, mine = readBy()): Ledger => ({ ...ledger, last: now, items: ledger.items.map(item => told(item, now, mine)) });
const again = ({ by: _by, turn: _turn, ...wait }: Wait, now: string, pause?: number): Wait => ({ ...wait, state: "due", due: wait.due ?? now, hold: after(now, pause ?? LIMITS.retry[Math.min(Math.max(wait.tries, 1), LIMITS.retry.length) - 1]!) });
/** 부른 글을 읽지 않고 지나갔다. 그 글로 부른 것만 쉬었다가 새 번호로 다시 부른다. */
export const unread = (ledger: Ledger, id: string, now: string): Ledger => ledger.wake?.id === id ? noWake(mapWaits(ledger, wait => wait.state === "due" && wait.call === id ? again(wait, now) : wait)) : ledger;
/** 읽었지만 알리지 못했다(답변 실패, 중지, 꺼짐). pause를 주면 그만큼만 쉰다. */
export const untold = (ledger: Ledger, now: string, pause?: number, mine = readBy()): Ledger => ({ ...ledger, items: ledger.items.map(item => { if (!item.waits.some(mine)) return item; const { closing: _closing, ...rest } = item; return { ...rest, waits: item.waits.map(wait => mine(wait) ? again(wait, now, pause) : wait) }; }) });
/** 세 번 불러도 알리지 못한 것 */
export const lostOf = (ledger: Ledger): Due[] => ledger.wake ? [] : dues(ledger).filter(({ wait }) => wait.tries >= LIMITS.retry.length);
/** 업무를 보는 대기는 번호가 모두 같아 일의 번호와 함께 부른다 */
export const dueKey = ({ item, wait }: Due) => `${item.id}/${wait.id}`;
export const giveUp = (ledger: Ledger, keys: readonly string[], now: string): Ledger => ({ ...ledger, items: ledger.items.map(item => told(item, now, wait => wait.state === "due" && keys.includes(dueKey({ item, wait })), true)) });

/** 끝나거나 그만둔 지 오래된 줄을 뺀다. 넘긴 업무는 남긴다. 빼면 다시 올라온다. */
export const tidy = (ledger: Ledger, now: string): Ledger => { const items = ledger.items.filter(item => item.state === "active" || item.run || Date.parse(now) - Date.parse(item.at) < 30 * 24 * 60 * MIN); return items.length === ledger.items.length ? ledger : { ...ledger, items }; };
