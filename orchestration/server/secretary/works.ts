// 넘긴 업무와 도는 업무가 지금 어떤지. 비서가 짐작하지 않고 이 글로 답한다. 기록만 읽고 아무것도 바꾸지 않는다.
import { defineAgentTool, type AgentToolContext } from "@getpaseo/plugin/server";
import { z } from "zod";
import { busy, clock, docLabel, itemsOf, kids, owes, roleName, runTitle, tops, worldOf, type Agent, type Entry, type World } from "../../shared/record";
import { dayOf } from "../../shared/rpc";
import { readAgent } from "../store";
import { listAll } from "./agents";

const stateName = { planned: "시작 전", doing: "하는 중", accepted: "합격", failed: "실패", dropped: "뺌" } as const, SHOWN = 15;
const when = (at: number) => `${dayOf(new Date(at).toISOString())} ${clock(at)}`;
const below = (world: World, id: string): Agent[] => kids(world, id).flatMap(agent => [agent, ...below(world, agent.id)]);
const reportOf = (world: World, id: string) => world.docs.filter(doc => doc.agentId === id && doc.kind === "report").at(-1);
/** 가장 나중에 움직인 때. 맡은 대화가 쉬어도 그 아래가 움직이면 그때다. */
const moved = (world: World, top: Agent) => Math.max(...[top, ...below(world, top.id)].map(agent => agent.updatedAt));

export function stateOf(world: World, top: Agent): string {
  const asks = [top, ...below(world, top.id)].flatMap(agent => agent.pending).length, doc = world.open.find(doc => doc.agentId === top.id), report = reportOf(world, top.id);
  if (top.work?.state === "stopped") return "멈춰 둠. 멈추라고 하심";
  if (asks) return `멈춤. 사용자의 허락이나 답을 기다림 ${asks}건`;
  if (doc) return doc.kind === "report" ? "끝남. 보고서 확인을 기다림" : `멈춤. ${docLabel(doc)}의 답을 기다림`;
  if (busy(world, top.id)) return "일하는 중";
  if (top.work?.state === "reported" && report) return "끝남. 보고함";
  return (top.archived ? "보관됨" : "쉬는 중") + (top.role ? ". 보고 없음" : "");
}
function lineOf(world: World, top: Agent): string {
  const items = itemsOf(world, top).filter(row => row.state !== "dropped"), report = top.work?.state === "reported" ? reportOf(world, top.id) : undefined;
  return [`- ${runTitle(top)} (run ${top.run ?? "없음"})`, `  ${top.role ? `${roleName[top.role]} 대화` : "보통 대화"} · ${stateOf(world, top)} · 마지막으로 움직인 때 ${when(moved(world, top))}`,
    ...(top.work?.line ? [`  ${busy(world, top.id) ? "지금" : "마지막으로 적은 것"}: ${top.work.line}`] : []), ...(items.length ? [`  나눠 맡긴 일 ${items.length}개 중 ${items.filter(row => row.state === "accepted").length}개 합격`] : []),
    ...(report?.kind === "report" ? [`  된 것: ${report.input.done.join(" / ")}`, `  안 된 것: ${report.input.notDone.join(" / ") || "없음"}`] : [])].join("\n");
}
function detailOf(world: World, top: Agent): string {
  const report = reportOf(world, top.id), rows = (agent: Agent, deep: string): string[] => itemsOf(world, agent).flatMap(row => { const child = row.agentId && world.by[row.agentId]?.parent === agent.id ? world.by[row.agentId] : undefined; // 직접 한 일에는 자기 번호가 적히기도 한다
    return [`${deep}- ${row.item} ${row.title ?? ""}: ${stateName[row.state]}${row.result ? ` (${row.result})` : ""}${row.state === "doing" && child?.work?.line ? ` · 지금: ${child.work.line}` : ""}`, ...(child ? rows(child, deep + "  ") : [])]; });
  return [lineOf(world, top), ...(rows(top, "  ").length ? ["  맡긴 일", ...rows(top, "  ")] : []),
    ...(report?.kind === "report" ? [`  스스로 정한 것: ${report.input.decided.join(" / ") || "없음"}`, `  확인한 것: ${report.input.verified.map(one => `${one.command} → ${one.result}`).join(" / ")}`, ...(report.input.made?.length ? [`  만든 파일: ${report.input.made.join(" / ")}`] : [])] : [])].join("\n");
}

/** run을 주면 그 업무만 자세히. 없으면 넘긴 것과 아직 끝나지 않은 것을 최근 것부터. */
export function worksText(world: World, run?: string): string {
  if (run) { const top = tops(world).find(agent => agent.run === run); return top ? detailOf(world, top) : `그 번호의 업무가 없습니다: ${run}`; }
  const waiting = world.open.filter(doc => doc.kind === "handoff").map(doc => `- ${doc.input.title}: 인계 제안. 넘기기를 누르시기를 기다림`);
  const list = tops(world).filter(agent => agent.from || !agent.archived && (busy(world, agent.id) || owes(agent) || world.open.some(doc => doc.agentId === agent.id))).sort((a, b) => moved(world, b) - moved(world, a));
  if (!waiting.length && !list.length) return "넘긴 업무도, 지금 도는 업무도 없습니다.";
  return [`지금 ${when(world.t)}`, ...waiting, ...list.slice(0, SHOWN).map(agent => lineOf(world, agent)), ...(list.length > SHOWN ? [`그 밖에 ${list.length - SHOWN}건은 줄였습니다.`] : [])].join("\n");
}

export const worksTool = defineAgentTool({
  name: "ez_works", title: "업무 상태", description: "넘긴 업무와 지금 도는 업무의 상태를 기록에서 읽는다. 업무에 대해 물으시면 짐작하지 않고 이것으로 답한다.",
  input: z.object({ run: z.string().optional().describe("업무 하나를 자세히 볼 때 그 번호") }),
  execute: async ({ run }, { paseo }: AgentToolContext) => {
    const entries = await listAll(paseo), have = new Set(entries.map(entry => entry.agent.id));
    // 보관된 대화는 천 개가 넘기도 해서 다 읽지 않고, 비서가 넘긴 것만 하나씩 부른다.
    const gone = worldOf(entries).docs.flatMap(doc => doc.opened && !have.has(doc.opened) ? [doc.opened] : []);
    const past = await Promise.all(gone.slice(-SHOWN).map(id => readAgent(paseo, id).catch(() => null)));
    return { text: worksText(worldOf([...entries, ...past.flatMap(agent => agent ? [{ agent } as unknown as Entry] : [])]), run) };
  },
});
