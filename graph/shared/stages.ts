// 기록을 단계로 묶고, 기록이 없으면 직계 자식의 시각으로 띠를 추정한다.
import { busy, kids, type Agent, type World } from "./record";
import type { Graph, Node, Status } from "./shape";

export interface Stage { id: string; title: string; nodes: Node[]; status: Status; /** 상태 낱말을 바꿔 적을 때 */ word?: string; spent?: number; foldedTitle?: string; inferred?: boolean }
export interface Return { from: string; to: string; happened: boolean; revise?: string }
export interface Stages { bands: Stage[]; returns: Return[] }

export const finished = (node: Pick<Node, "status">) => node.status === "complete" || node.status === "skipped";
/** 단계 보기의 맨 위 카드는 업무의 목표다. 계획을 다 맡겼어도 일과 재확인이 남았으면 끝난 것이 아니다. 답을 기다리거나 오류인 상태는 그대로 둔다. */
export function stageGraph(graph: Graph, top: Pick<Agent, "running" | "work">): Graph {
  if (graph.nodes.every(node => node.kind !== "work" && node.kind !== "judgment" || finished(node))) return graph;
  return { ...graph, nodes: graph.nodes.map(node => {
    if (node.kind !== "lead" || node.status === "failed") return node;
    return { ...node, status: "running", still: !!node.still || !top.running, activity: node.status === "complete" ? top.work?.line : node.activity };
  }) };
}
const stageName = (node: Node) => node.row?.stage?.trim().replace(/^\d+\s*(?:단계\s*[:.·-]?|[.:)])\s*/, "").trim() || undefined;

/** 고리에서는 먼저 적힌 줄부터 꺼낸다. 읽지 못한 앞일은 순서에 넣지 않는다. */
export function workOrder(nodes: Node[]) {
  const left = new Set(nodes.map(node => node.id)), depth = new Map<string, number>(), order: Node[] = [];
  while (left.size) {
    const next = nodes.find(node => left.has(node.id) && !node.before?.some(id => left.has(id))) ?? nodes.find(node => left.has(node.id))!;
    const ahead = (next.before ?? []).flatMap(id => depth.get(id) ?? []);
    depth.set(next.id, ahead.length ? 1 + Math.max(...ahead) : 0);
    left.delete(next.id); order.push(next);
  }
  return { order, depth };
}

function band(nodes: Node[], id: string, title: string, now: number): Stage {
  const status = nodes.every(finished) ? "complete" : nodes.some(node => node.status === "running") ? "running" :
    nodes.some(node => node.status === "failed") ? "failed" : nodes.every(node => node.status === "waiting") ? "waiting" : "running";
  const starts = nodes.flatMap(node => node.began ?? []), ends = nodes.flatMap(node => node.ended ?? []);
  const end = status === "running" ? nodes.some(node => node.status === "running" && !node.still) ? now : 0 : Math.max(0, ...ends);
  const live = nodes.filter(node => node.status === "running"), word = live.length && live.every(node => node.word === live[0].word) ? live[0].word : undefined;
  return { id, title, nodes, status, word, spent: starts.length && end > Math.min(...starts) ? end - Math.min(...starts) : undefined };
}

function recorded(graph: Graph, top: Agent, world: World, now: number): Stages | undefined {
  const work = graph.nodes.filter(node => node.kind === "work"), rows = work.filter(node => node.ownerId === top.id);
  if (!rows.length) return;
  const { order, depth } = workOrder(rows), named = rows.some(stageName), groups: { title?: string; nodes: Node[] }[] = [], index = new Map<string, number>();
  if (!named) for (let i = 0; i <= Math.max(...depth.values()); i++) groups.push({ nodes: [] });
  for (const node of order) {
    const name = stageName(node), first = Math.max(-1, ...(node.before ?? []).flatMap(id => index.get(id) ?? []));
    let at = named ? (name ? groups.findIndex((group, i) => group.title === name && i >= first) : first >= 0 ? first : groups.length - 1) : depth.get(node.id)!;
    if (at < 0) { at = groups.length; groups.push({ title: name, nodes: [] }); }
    groups[at].nodes.push(node); index.set(node.id, at);
  }
  const starts = groups.map(group => Math.min(Infinity, ...group.nodes.flatMap(node => node.began ?? [])));
  work.forEach(node => {
    if (index.has(node.id)) return;
    const parent = index.get(node.under ?? ""), created = world.by[node.agentId ?? ""]?.startedAt;
    const at = parent ?? Math.max(0, starts.findLastIndex(start => created !== undefined && start <= created));
    groups[at].nodes.push(node); index.set(node.id, at);
  });
  const returns = new Map<string, Return>(), by = new Map(work.map(node => [node.id, node]));
  const keep = (from: Node, to: Node, happened: boolean, revise?: string) => {
    if (from === to || finished(from) && finished(to)) return;
    returns.set(JSON.stringify([from.id, to.id]), { from: from.id, to: to.id, happened, ...(revise ? { revise } : {}) });
  };
  for (const from of work) {
    if (!from.row?.back || from.row.back === from.number) continue;
    const matches = work.filter(node => node.number === from.row!.back);
    const to = matches.find(node => node.ownerId === from.ownerId) ?? matches.find(node => node.ownerId === top.id);
    if (!to || finished(from) && finished(to)) continue;
    const happened = from.row.state === "failed" || !!from.row.fails.length || !!from.began && !!to.row?.fails.some(fail => Date.parse(fail.at) >= from.began!);
    keep(from, to, happened);
  }
  for (const edge of graph.edges) if (edge.kind === "revise") {
    const from = by.get(edge.from), to = by.get(edge.to);
    if (from && to) keep(from, to, true, edge.id);
  }
  return { bands: groups.map(({ title, nodes }, i) => {
    const number = `${i + 1}단계`, stage = band(nodes, `stage:${i}`, title ? `${number} ${title}` : number, now);
    return title ? stage : { ...stage, foldedTitle: `${number} ${nodes[0].title}` };
  }), returns: [...returns.values()] };
}

function inferred(graph: Graph, top: Agent, world: World, now: number): Stages | undefined {
  const children = kids(world, top.id);
  if (children.length < 3) return;
  const groups: Agent[][] = [];
  let until = 0;
  for (const child of children) {
    const began = groups.at(-1)?.[0].startedAt;
    if (began === undefined || child.startedAt >= began + (until - began) * 0.95) { groups.push([]); until = 0; }
    groups.at(-1)!.push(child);
    until = busy(world, child.id) ? Infinity : Math.max(until, child.updatedAt, child.startedAt);
  }
  if (groups.length < 2 || groups.length > 8 || groups.every(group => group.length === 1) || groups.some(group => group.length > children.length * 0.6)) return;
  const heads = new Map(groups.flatMap((group, i) => group.map(child => [child.id, i] as const))), nodes = groups.map((): Node[] => []);
  for (const node of graph.nodes) {
    if (node.kind !== "work") continue;
    const at = heads.get(node.id) ?? heads.get(node.under ?? "");
    if (at !== undefined) { nodes[at].push(node); heads.set(node.id, at); }
  }
  const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  return { bands: groups.map((group, i) => ({ ...band(nodes[i], `stage:${i}`, `${clock.format(group[0].startedAt)}~${clock.format(Math.max(...group.map(child => child.updatedAt)))} · 추정`, now), inferred: true })), returns: [] };
}

export function stagesOf(graph: Graph, world: World, root: string, now = world.t): Stages | undefined {
  const top = world.by[root];
  if (!top) return;
  return top.work || graph.nodes.some(node => node.paper === "plan") ? recorded(graph, top, world, now) : inferred(graph, top, world, now);
}
