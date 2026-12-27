// 멈춘 업무. 맨 위 대화의 기록 한 곳에만 적고, 그 아래 대화까지 세운다. 늦게 온 완료 알림이 대화를 다시 돌리면 또 세운다. 풀리는 것은 사용자가 그 대화에 직접 말씀하셨을 때와 비서에게 다시 하라고 하셨을 때뿐이다.
import { execCommand } from "@getpaseo/plugin/server";
import { rootOf, team, workSchema, type Agent, type World } from "../shared/record";
import { change, readAgent, type Paseo, type Snapshot } from "./store";

/** 플러그인이 스스로 보낸 글. 단추로 하신 답(ez-<문서 번호>)과, 비서에게 다시 하라고 하신 말씀을 옮긴 글(ez-more-)은 여기에 들지 않는다. */
const OWN = /^ez-(wake|again|tell)-/;
/** 그 뒤에 사용자가 이 대화에 직접 말씀하셨는가. 완료 알림과 다른 대화가 보낸 글은 user_message가 아니다. */
export async function spoke(paseo: Paseo, id: string, since: number): Promise<boolean> {
  const page: any = await paseo.agents.ref(id).timeline.refetch({ direction: "tail", limit: 200 });
  return page.entries.some(({ item, timestamp }: any) => item.type === "user_message" && Date.parse(timestamp) > since && !OWN.test(item.clientMessageId ?? item.messageId ?? ""));
}
const workNow = (meta: Record<string, any> | null | undefined) => workSchema.safeParse(meta?.["ez.work"]).data;
/** 멈춘 것을 푼다. 이미 풀렸으면 그대로 둔다. since를 주면 그때 멈춘 것만 푼다. 그사이 다시 멈추셨으면 그것이 맞다. */
export const release = (paseo: Paseo, id: string, since?: string) => change(paseo, id, meta => { const work = workNow(meta); return work?.state === "stopped" && (!since || work.at === since) ? { patch: { "ez.work": { ...work, state: "doing", line: "다시 시작함", at: new Date().toISOString() } }, out: true } : { out: false }; });
/** 그 업무의 맨 위 대화 */
export async function topOf(paseo: Paseo, agent: Snapshot): Promise<Snapshot | null> { let top: Snapshot | null = agent; for (let left = 8, up; left && top && (up = top.labels?.["paseo.parent-agent-id"]); left--) top = await readAgent(paseo, up); return top; }
export const isStopped = (agent: Snapshot | null) => workNow(agent?.metadata)?.state === "stopped";
/** 멈춘 업무의 대화에서 도구를 불렀다. 그 대화에 직접 말씀하셨으면 false(맨 위 대화면 풀기도 한다), 아니면 true. */
export async function halted(paseo: Paseo, id: string): Promise<boolean> {
  const mine = await readAgent(paseo, id), top = mine && await topOf(paseo, mine);
  const work = workNow(top?.metadata); if (!mine || !top || work?.state !== "stopped") return false; const since = Date.parse(work.at);
  if (Date.parse((mine as { createdAt?: string }).createdAt ?? "") > since || !await spoke(paseo, id, since)) return true;
  if (top.id !== id) return false; await release(paseo, id, work.at); return isStopped(await readAgent(paseo, id)); // 살피는 사이에 다시 멈추셨으면 풀리지 않는다
}
export const HALTED = "사용자가 멈추라고 하신 업무입니다. 더 하지 않고 여기서 마칩니다";

/** 도는 대화를 세운다. 플러그인이 받는 paseo에는 세우는 길이 없어 paseo 명령을 부른다. */
const cut = (ids: readonly string[]) => Promise.all(ids.map(id => execCommand(process.env.PASEO_CLI ?? "paseo", ["stop", id, "--json"], { timeout: 20_000 })));
/** 먼저 적고 세운다. 세우다 만 것은 sweep이 마저 한다. 세운 대화의 수를 준다. */
export async function halt(paseo: Paseo, world: World, top: Agent): Promise<number> {
  await change(paseo, top.id, meta => { const work = workNow(meta), at = new Date().toISOString(); return { patch: { "ez.work": { ...(work ?? { v: 1, run: top.run, item: "0", items: [], redo: 0 }), state: "stopped", line: "멈추라고 하심", at } }, out: null }; });
  const live = team(world, top.id).agents.filter(agent => agent.running).map(agent => agent.id); await cut(live); return live.length;
}

const seen = new Set<string>();
/** 멈춘 업무의 대화가 다시 도는가. 직접 하신 말씀으로 도는 것이면 풀고, 아니면 다시 세운다. 막 시작한 답변은 그 글이 아직 적히지 않았을 수 있어 다음 차례에 본다. */
export async function sweep(paseo: Paseo, world: World) {
  const live = world.agents.filter(agent => agent.running && world.by[rootOf(world, agent.id)]?.work?.state === "stopped"); for (const id of seen) if (!live.some(agent => agent.id === id)) seen.delete(id);
  for (const agent of live) {
    if (!seen.has(agent.id)) { seen.add(agent.id); continue; } const top = world.by[rootOf(world, agent.id)]!, since = Date.parse(top.work!.at);
    // 멈춘 뒤에 새로 생긴 대화의 첫 글은 맡긴 쪽이 쓴 것이다.
    if (agent.startedAt < since && await spoke(paseo, agent.id, since)) { if (agent.id === top.id) await release(paseo, top.id, top.work!.at); }
    else if (workNow((await readAgent(paseo, top.id))?.metadata)?.state === "stopped") await cut([agent.id]); // 그사이 풀렸으면 세우지 않는다
  }
}
