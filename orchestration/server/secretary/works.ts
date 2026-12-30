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
  if (run) {
    const top = tops(world).find(agent => agent.run === run);
    if (top) return detailOf(world, top);
    const doc = world.docs.findLast(doc => doc.run === run && doc.kind === "plan" && doc.dispatch);
    if (doc) {
      const state = doc.opened ? "맡을 대화가 열림" : doc.answer?.choice === "yes" ? "맡을 대화를 여는 중" : doc.answer?.choice === "no" ? "그만둠" : doc.answer?.choice === "fix" ? "고칠 것을 받음" : "승인을 기다림";
      return `${doc.input.title} (run ${run}): ${docLabel(doc)}. ${state}`;
    }
    return `그 번호의 업무가 없습니다: ${run}`;
  }
  const waiting = world.open.flatMap(doc => doc.kind === "handoff" ? [`- ${doc.input.title}: 인계 제안. 넘기기를 누르시기를 기다림`] : doc.kind === "plan" && doc.dispatch ? [`- ${doc.input.title}: ${docLabel(doc)}. 승인을 기다림`] : []);
  const list = tops(world).filter(agent => agent.from || !agent.archived && (busy(world, agent.id) || owes(agent) || world.open.some(doc => doc.agentId === agent.id))).sort((a, b) => moved(world, b) - moved(world, a));
  if (!waiting.length && !list.length) return "넘긴 업무도, 지금 도는 업무도 없습니다.";
  return [`지금 ${when(world.t)}`, ...waiting, ...list.slice(0, SHOWN).map(agent => lineOf(world, agent)), ...(list.length > SHOWN ? [`그 밖에 ${list.length - SHOWN}건은 줄였습니다.`] : [])].join("\n");
}

const folded = (text: string) => text.normalize("NFKC").toLocaleLowerCase();
const fieldsOf = (value: unknown): string[] => typeof value === "string" ? [value] :
  value && typeof value === "object" ? Object.values(value).flatMap(fieldsOf) : [];

function matchingText(value: unknown, words: string[]): string | undefined {
  const fields = fieldsOf(value).map(text => ({ text, key: folded(text) }));
  const excerpts: string[] = [];
  for (const word of words) {
    const field = fields.find(({ key }) => key.includes(word));
    if (!field) return;
    const at = field.key.indexOf(word);
    excerpts.push(field.text.slice(Math.max(0, at - 30), at + Math.min(word.length, 90) + 40));
  }
  return [...new Set(excerpts)].join(" … ").slice(0, 200);
}

type Match = {
  agentId: string; run: string | null; title: string; archived: boolean; nameMatch: boolean;
  documents: { agentId: string; id: string; label: string; excerpt: string }[];
};

export function findWorks(world: World, query: string, run?: string) {
  const words = [...new Set(folded(query).trim().split(/\s+/u))];
  const names = (title: string) => words.every(word => folded(title).includes(word));
  const work = new Map<string, { at: number; found: Match }>(tops(world).filter(top => !run || top.run === run).map(top => {
    const title = runTitle(top);
    return [top.id, { at: top.updatedAt, found: {
      agentId: top.id, run: top.run, title, archived: top.archived, nameMatch: names(title), documents: [],
    } }];
  }));
  const documents = new Set<string>();
  const hits: { at: number; found: Match }[] = [];
  for (const doc of world.docs) {
    if (run && doc.run !== run) continue;
    const proposal = doc.kind === "handoff" || doc.kind === "plan" && doc.dispatch;
    const id = proposal ? doc.opened ?? `${doc.agentId}/${doc.run}` : doc.agentId;
    const at = Date.parse(doc.at);
    if (!work.has(id) && proposal) {
      const { title } = doc.input;
      work.set(id, { at, found: { agentId: doc.agentId, run: doc.run, title, archived: !!world.by[doc.agentId]?.archived, nameMatch: names(title), documents: [] } });
    }
    const matched = work.get(id), excerpt = matchingText(doc.input, words);
    if (!matched || excerpt === undefined) continue;
    documents.add(id);
    hits.push({ at, found: { ...matched.found, documents: [{ agentId: doc.agentId, id: doc.id, label: docLabel(doc), excerpt }] } });
  }
  for (const [id, row] of work) if (row.found.nameMatch && !documents.has(id)) hits.push(row);
  hits.sort((a, b) => b.at - a.at);
  return { matches: hits.slice(0, SHOWN).map(({ found }) => found), more: Math.max(0, hits.length - SHOWN) };
}

export const worksTool = defineAgentTool({
  name: "ez_works", title: "업무 상태", description: "넘긴 업무와 지금 도는 업무의 상태를 기록에서 읽는다. 계획서나 업무의 승인·실행·완료 상태를 말하기 전에 그 턴에 이 도구를 부른다. query에 낱말을 적으면 보관된 업무의 이름과 문서 글도 찾는다. 여러 낱말은 모두 들어 있어야 하며 최근 15건까지 돌려준다.",
  input: z.object({ run: z.string().optional().describe("업무 하나를 자세히 볼 때 그 번호"), query: z.string().trim().min(1).optional().describe("업무 이름과 문서에서 찾을 낱말") }),
  execute: async ({ run, query }, { paseo }: AgentToolContext) => {
    if (query) {
      const entries = await listAll(paseo, {}, { includeArchived: true, excludeSubagents: true });
      const { matches, more } = findWorks(worldOf(entries), query, run);
      const text = matches.flatMap(one => [
        `- ${one.title} (${one.run ?? one.agentId})${one.archived ? " · 보관됨" : ""}${one.nameMatch ? " · 이름 일치" : ""}`,
        ...one.documents.map(doc => `  ${doc.label} (${doc.agentId}/${doc.id}): ${doc.excerpt}`),
      ]).join("\n");
      return { text: (text || "낱말이 모두 들어 있는 업무나 문서를 찾지 못했습니다.") + (more ? `\n그 밖에 ${more}건이 더 있습니다.` : ""), structuredContent: { matches, more } };
    }
    const entries = await listAll(paseo), have = new Set(entries.map(entry => entry.agent.id));
    // 보관된 대화는 천 개가 넘기도 해서 다 읽지 않고, 비서가 넘긴 것만 하나씩 부른다.
    const gone = worldOf(entries).docs.flatMap(doc => doc.opened && !have.has(doc.opened) ? [doc.opened] : []);
    const past = await Promise.all(gone.slice(-SHOWN).map(id => readAgent(paseo, id).catch(() => null)));
    return { text: worksText(worldOf([...entries, ...past.flatMap(agent => agent ? [{ agent } as unknown as Entry] : [])]), run) };
  },
});
