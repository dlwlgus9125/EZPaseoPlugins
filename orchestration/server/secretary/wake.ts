// 챙기는 일을 지켜보다 볼 때가 되면 비서를 깨운다. 살펴보는 데는 AI를 쓰지 않는다. 무엇이 볼 때인지는 care.ts가 정하고, 여기서는 읽고 보내고 적는다.
import { createHash } from "node:crypto"; import fs from "node:fs";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { secretaryOf, worldOf, type Entry, type World } from "../../shared/record";
import { sweep } from "../stop";
import { readAgent, type Paseo } from "../store";
import { listAll, seat } from "./agents";
import { adopt, aim, dueKey, dues, giveUp, look, lostOf, readBy, readCare, readDue, readers, ring, sent, settle, tidy, unread, unsent, untold, updateCare, type Due, type Ledger } from "./care";

/** 작업자가 쓴 글은 싣지 않는다. 내용은 비서가 도구로 읽는다. */
/** 비서 대화에 그대로 보이는 글이다. 읽는 법은 비서의 지침에 있다. */
export const CALL = "[챙기는 일] 볼 때가 된 일이 있습니다.";
const TICK = 5000, BIG = 256 * 1024 * 1024, now = () => new Date().toISOString(), note = (what: string) => (error: unknown) => console.error(`[${what}]`, error);

const stats = new Map<string, { stat: string; at: number; mark?: string }>();
/** 내용의 지문. 256MB가 넘으면 크기와 앞뒤 1MB만 본다. 다 읽으면 그동안 다른 일이 멈춘다. */
function digest(file: string, size: number): string {
  const span = 1024 * 1024, part = Buffer.alloc(span), hash = createHash("sha256").update(String(size)), handle = fs.openSync(file, "r");
  try { for (let at = 0; at < size; at += span) { if (size > BIG && at && at < size - span) at = size - span; hash.update(part.subarray(0, fs.readSync(handle, part, 0, span, at))); } } finally { fs.closeSync(handle); }
  return hash.digest("hex").slice(0, 16);
}
/** 파일의 지문. 크기와 고친 때가 그대로면 다시 읽지 않고, 쓰는 중일 수 있어 두 번 잇따라 같을 때만 읽는다. 아직 모르면 undefined. */
export function fileMark(file: string, fresh = false): string | undefined {
  const stat = fs.statSync(file, { throwIfNoEntry: false }), key = stat?.isFile() ? `${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}` : "none", old = stats.get(file); if (key === "none") { stats.delete(file); return "none"; }
  if (old?.stat === key && old.mark) return old.mark; if (!fresh && old?.stat !== key) { stats.set(file, { stat: key, at: Date.now() }); return undefined; }
  const mark = digest(file, stat!.size); stats.set(file, { stat: key, at: Date.now(), mark }); return mark;
}

/** 넘긴 업무의 부름은 업무에 적힌 채널과 맡긴 대화를 따른다. */
export function destination(seen: World, { item, wait }: Due): string | undefined {
  const work = item.agent && seen.by[item.agent];
  if (work && work.channel && wait.kind === "work") {
    const source = work.from && seen.by[work.from.agentId];
    if (source && source.role === "secretary" && source.channel === work.channel && !source.archived && !source.parent && !source.consultation) return source.id;
    return secretaryOf(seen, work.channel)?.id ?? secretaryOf(seen)?.id;
  }
  return secretaryOf(seen)?.id;
}

export function caring(server: PluginServerContext) {
  let paseo: Paseo | null = null, entries: Map<string, Entry> | null = null, readAt = 0, following = false, busy = false, off = () => {}, closed = false, linked = true; const turns = new Map<string, string>();
  /** 닫힌 뒤에는 기다리던 것이 돌아와도 장부를 고치지 않는다. 새로 읽힌 플러그인이 이미 쓰고 있다. */
  const save = (make: (ledger: Ledger) => Ledger, at?: string) => { if (closed) throw new Error("닫힘"); return updateCare(make, at); };
  const world = (): World | null => entries && worldOf([...entries.values()]);
  const put = (update: any) => { if (update.kind === "remove") entries?.delete(update.agentId); else if (update.agent) entries?.set(update.agent.id, { agent: update.agent, project: update.project ?? entries.get(update.agent.id)?.project }); };
  /** 다 읽는다. 처음에만 구독을 걸고(다시 붙으면 SDK가 이어 준다), 그 뒤에는 놓친 것이 없는지 맞춰 본다. */
  async function follow(given: Paseo) {
    if (following) return; following = true; const touched = new Set<string>(), first = !entries;
    const watch = given.agents.subscribe((update: any) => { touched.add(update.agentId ?? update.agent?.id); if (first) put(update); }); if (first) { off(); off = watch; }
    try {
      if (first) entries = new Map(); const fresh = new Map<string, Entry>();
      for (const entry of await listAll(given, first ? { subscribe: {} } : {})) fresh.set(entry.agent.id, entry);
      // 보관된 대화는 목록에 없다. 챙기던 업무의 대화면 하나씩 불러 보관된 것을 안다.
      for (const item of readCare()?.items ?? []) if (item.state === "active" && item.agent && !fresh.has(item.agent)) { const agent = await readAgent(given, item.agent).catch(() => null); if (agent) fresh.set(agent.id, { agent } as unknown as Entry); }
      for (const id of touched) { const newer = entries!.get(id); if (newer) fresh.set(id, newer); else fresh.delete(id); } // 읽는 사이에 온 것이 더 새것이다
      entries = fresh; readAt = Date.now();
    } catch (error) { if (first) entries = null; throw error; } finally { following = false; if (!first) watch(); }
  }
  /** 그 글이 그 대화에 들어갔는가 */
  const arrived = async (given: Paseo, to: string, id: string) => (await given.agents.ref(to).timeline.refetch({ direction: "tail", limit: 100 }) as any).entries.some(({ item }: any) => item.type === "user_message" && item.clientMessageId === id);
  /** 줄에서 거둔다. 이미 나가는 중이면 false. 그때는 그 글이 읽히거나 지나가기를 기다린다. */
  const withdraw = async (given: Paseo, wake: Ledger["wake"]) => { if (!wake?.to) return true; const out = await given.agents.ref(wake.to).queue.withdraw(wake.id); return out.withdrawn || out.reason !== "already_dispatching"; };

  const forWake = (ledger: Ledger) => dues(ledger).filter(({ wait }) => wait.call === ledger.wake?.id);
  const target = (seen: World, ledger: Ledger) => {
    const first = forWake(ledger)[0];
    return first ? destination(seen, first) : undefined;
  };

  async function send(given: Paseo, seen: World, ledger: Ledger, wake: NonNullable<Ledger["wake"]>) {
    if (wake.next && Date.parse(wake.next) > Date.now()) return;
    if (wake.fails >= 6) { save(old => unread(old, wake.id, now())); return; }
    try {
      const here = target(seen, ledger) ?? await seat(given, false); let to = wake.to ?? here;
      // 보내려던 대화가 그사이 보관되었거나 새 비서 대화가 열렸으면, 거기에 들어가지 않은 것을 확인하고 옮긴다.
      if (to !== here && !await arrived(given, to, wake.id) && await withdraw(given, wake)) to = here;
      save(old => aim(old, wake.id, to)); await given.agents.ref(to).send(CALL, { activeTurnBehavior: "queue", messageId: wake.id }); save(old => sent(old, wake.id, now())); if (readCare()?.wake?.id !== wake.id) await withdraw(given, { ...wake, to }).catch(() => {}); // 보내는 사이에 이미 읽었다
    } catch (error) { if (!closed) save(old => unsent(old, wake.id, now())); throw error; }
  }

  /** 보낸 글이 어떻게 됐는지 본다. 답변하는 중이면 기다리고, 읽지 않고 끝났으면 쉬었다가 다시 부른다. */
  async function check(given: Paseo, seen: World, ledger: Ledger, wake: NonNullable<Ledger["wake"]>) {
    const to = seen.by[wake.to!];
    if (to?.running) { // 다른 답변이 길거나 허락을 기다리며 멈춰 있다. 줄은 그대로 두고, 10분이 넘으면 알림으로 먼저 알린다
      if (wake.noticed || Date.now() - Date.parse(wake.sent!) < 600_000) return;
      if (await notify("비서가 다른 답변을 하고 있어 아직 알리지 못했습니다", forWake(readCare()!))) save(old => old.wake?.id === wake.id ? { ...old, wake: { ...old.wake, noticed: true } } : old); return;
    }
    if (to && !to.archived) {
      if (Date.now() - Math.max(to.updatedAt, Date.parse(wake.sent!)) < 20_000) return; // 줄 선 글이 막 나가는 중일 수 있다
      const queue: any = await given.agents.ref(wake.to!).queue.list(); // 읽지 못하면 던진다. 모르는 채로 다시 부르지 않는다
      // 중지를 누르신 뒤에는 글이 줄에 남아 다음 말씀과 함께 나간다. 10분을 기다려도 그대로면 거두고 다시 부른다.
      if (queue.items.some((one: any) => (one.messageId ?? one.id) === wake.id) && target(seen, ledger) === wake.to && Date.now() - Date.parse(wake.sent!) < 600_000) return;
    }
    if (await withdraw(given, wake)) save(old => unread(old, wake.id, now()));
  }

  /** 앱의 알림. 정말 나갔을 때만 true. 그 화면을 보고 계셔서 울리지 않았거나 너무 잦아 막혔으면 다음 차례에 다시 한다. */
  const notify = async (title: string, list: ReturnType<typeof dues>) => (await server.notifications.send({ title, body: list.map(({ item }) => item.title).join(", ").slice(0, 200) || "챙기는 일", key: list.map(dueKey).join().slice(0, 128) || "care", open: { type: "screen", screenId: "main" } })).status.match(/^(sent|deduplicated)$/) !== null;
  /** 읽은 뒤에 정말 무언가 적었는가. 읽기만 하고 끝난 답변은 알린 것이 아니다. 확인할 수 없으면 적은 것으로 본다. */
  async function spoken(given: Paseo, id: string, turn: string | null): Promise<boolean> {
    const page: any = await given.agents.ref(id).timeline.refetch({ direction: "tail", limit: 3, wholeTurns: true } as any), rows = page.entries.filter((row: any) => !turn || row.turnId === turn), calls = (op?: string) => ({ item }: any) => item.type === "tool_call" && /ez_care$/.test(item.name) && (!op || item.detail?.input?.op === op), exact = rows.findLastIndex(calls("due")), read = exact < 0 ? rows.findIndex(calls()) : exact;
    return read < 0 || rows.slice(read + 1).some(({ item }: any) => item.type === "assistant_message" && item.text?.trim());
  }

  async function tick() {
    if (busy || closed) return; busy = true;
    try {
      const state = (paseo as any)?.getConnectionState?.()?.status, live = !state || state === "connected";
      if (paseo && live && (!entries || !linked || Date.now() - readAt > 600_000)) await follow(paseo).catch(note("대화 목록")); linked = live;
      const before = readCare(), seen = live ? world() : null, at = now(), files: Record<string, string> = {}; if (!before && !seen) return;
      for (const item of before?.items ?? []) if (item.state === "active") for (const wait of item.waits) if (wait.kind === "file" && wait.state === "armed") { try { const mark = fileMark(wait.path!); if (mark !== undefined) files[wait.path!] = mark; } catch (error) { note("파일 보기")(error); } }
      const ledger = save(old => ring(look(tidy(seen ? adopt(old, seen, at) : old, at), at, { world: seen, files }), at, -new Date().getTimezoneOffset(), seen ? one => destination(seen, one) : undefined), at);
      if (!paseo || !seen) return; await sweep(paseo, seen).catch(note("멈춘 업무"));
      const lost = lostOf(ledger); // 끝내 깨우지 못한 것은 알림으로 한 번. 알림이 나가야 끝난 것으로 적는다
      if (lost.length && await notify("비서를 깨우지 못했습니다", lost)) save(old => giveUp(old, lost.map(dueKey), now()));
      // 답변이 끝난 것을 놓쳤으면(훅이 오지 않음) 다시 부른다.
      for (const by of readers(ledger)) { const reader = seen.by[by]; if (!reader?.running && Date.now() - (reader?.updatedAt ?? 0) > 60_000) save(old => untold(old, now(), 0, readBy(by))); }
      if (before?.wake && !ledger.wake) await withdraw(paseo, before.wake).catch(() => {}); // 볼 것이 그사이 풀렸으면 줄 서 있는 글을 거둔다
      if (ledger.wake) await (ledger.wake.sent ? check : send)(paseo, seen, ledger, ledger.wake);
    } catch (error) { if (!closed) note("챙기는 일")(error); } finally { busy = false; }
  }
  let timer: ReturnType<typeof setInterval> | undefined;

  return {
    world,
    /** 읽던 중에 꺼졌으면 아직 알리지 못한 것이다. 아직 답변하는 중이면(플러그인만 다시 읽힘) 그 답변이 끝나는 것을 기다린다. */
    async start(given: Paseo) {
      paseo = given; await follow(given).catch(note("대화 목록")); const seen = world(); if (closed) return;
      if (seen) for (const by of readers(readCare())) if (!seen.by[by]?.running) save(old => untold(old, now(), 0, readBy(by)));
      timer = setInterval(() => void tick(), TICK); await tick();
    },
    /** 비서가 볼 것을 읽는다. 줄 서 있던 깨우는 글은 거둔다. */
    async due(given: Paseo, reader: string): Promise<ReturnType<typeof dues>> {
      const before = readCare(), seen = world();
      if (!before || !seen) return [];
      const mine = (one: Due) => one.wait.call && one.wait.call === before.wake?.id && before.wake.to
        ? before.wake.to === reader
        : destination(seen, one) === reader;
      const list = dues(before).filter(mine);
      if (list.length) {
        const next = save(old => readDue(old, reader, turns.get(reader), mine));
        if (before.wake && !next.wake) await withdraw(given, before.wake).catch(() => {});
      }
      return list;
    },
    began(agent: string, turn: string | null) { if (turn) turns.set(agent, turn); else turns.delete(agent); },
    /** 비서의 답변이 끝났다. 끝까지 마친 답변만 알린 것이다. 중지하셨으면 10분, 실패했으면 정해 둔 만큼 쉬었다가 다시 부른다. */
    async ended(given: Paseo, agent: string, turn: string | null, outcome: string) {
      const mine = readBy(agent, turn); if (!readCare()?.items.some(item => item.waits.some(mine))) return; // 읽은 것이 없거나, 앞선 답변이 끝난 것이다
      const good = outcome === "completed" && await spoken(given, agent, turn).catch(() => true); if (!closed) save(old => good ? settle(old, now(), mine) : untold(old, now(), outcome === "canceled" ? 600_000 : undefined, mine));
    },
    soon: () => void tick(),
    close() { closed = true; clearInterval(timer); off(); },
  };
}
export type Caring = ReturnType<typeof caring>;
