// 완료 접기: 끝난 노드를 완료 줄로 바꾼다. 묶음은 맡긴 일의 번호(1과 1-1, 1-2)다. 줄을 누르면 그 안의 노드가 나온다.
import type { Edge, Graph, Node } from "./shape";

/** 번호가 없으면 그림의 차례를 그대로 둔다. */
export const byNumber = (a: Node, b: Node) => a.number && b.number ? a.number.localeCompare(b.number, "en", { numeric: true }) : 0;
/** 번호 없이 부른 대화는 이보다 많이 끝나면 한 줄로 묶는다. */
const FEW = 4;

/** 번호 없이 부른 끝난 대화 → 묶음의 이름. 끝난 대화가 부른 것까지 한 묶음이다. */
function loose(nodes: readonly Node[]): Map<string, string> {
  const done = new Map(nodes.filter(node => node.kind === "work" && !node.number && node.status === "complete").map(node => [node.id, node])), groups = new Map<string, string[]>();
  for (const node of done.values()) { let from = node.under; while (from && done.has(from)) from = done.get(from)!.under; groups.set(`called:${from}`, [...groups.get(`called:${from}`) ?? [], node.id]); }
  return new Map([...groups].filter(([, ids]) => ids.length > FEW).flatMap(([name, ids]) => ids.map((id): [string, string] => [id, name])));
}

export function foldDone(graph: Graph): Graph {
  const into = new Map<string, string>(), rows = new Map<string, Node>(), groups = new Map<string, Node[]>(), called = loose(graph.nodes);
  // 맨 위 대화는 접지 않는다. 그래프가 누구의 일인지 늘 보여야 한다.
  for (const node of graph.nodes) if (node.kind !== "lead") {
    const name = node.kind === "work" ? `work:${called.get(node.id) ?? node.group}` : `paper:${node.group}`;
    groups.set(name, [...groups.get(name) ?? [], node]);
  }
  const row = (all: Node[]) => {
    const first = all[0]!, name = called.get(first.id), id = name ?? (all.length > 1 ? `done:${first.id}` : first.id), began = all.flatMap(one => one.began ?? []), ended = all.flatMap(one => one.ended ?? []); for (const one of all) into.set(one.id, id);
    rows.set(first.id, { id, kind: first.kind, paper: first.paper, role: first.role, status: "complete", number: first.number, title: name ? "부른 대화" : all.length > 1 && first.kind === "judgment" ? "재확인과 보고" : first.title, group: first.group, under: first.under, before: first.before, members: all.map(one => one.id), ...(began.length && ended.length ? { began: Math.min(...began), ended: Math.max(...ended) } : {}) });
  };
  for (const all of groups.values()) {
    const done = all.filter(node => node.status === "complete").sort(byNumber); if (!done.length) continue; if (done.length === all.length) { row(done); continue; }
    // 아직 도는 묶음에서는 끝난 것끼리 이어진 만큼만 한 줄로 묶는다.
    const left = new Set(done.map(node => node.id));
    for (const node of done) { if (!left.delete(node.id)) continue; const part = [node]; for (const one of part) for (const edge of graph.edges) for (const [a, b] of [[edge.from, edge.to], [edge.to, edge.from]]) if (a === one.id && left.delete(b!)) part.push(done.find(other => other.id === b)!); row(part.sort(byNumber)); }
  }
  const edges = new Map<string, Edge>();
  for (const edge of graph.edges) {
    const from = into.get(edge.from) ?? edge.from, to = into.get(edge.to) ?? edge.to;
    // 되돌아간 선은 지금 고치는 동안만 남긴다. 같은 두 끝을 잇는 선은 하나만 남긴다.
    if (from === to || edge.kind === "revise" && !graph.nodes.some(node => node.id === edge.to && node.kind === "work" && node.status === "running")) continue;
    const key = `${from}>${to}:${edge.kind}`; if (!edges.has(key)) edges.set(key, { ...edge, id: key, from, to });
  }
  return { nodes: graph.nodes.flatMap(node => rows.get(node.id) ?? (into.has(node.id) ? [] : [node])), edges: [...edges.values()] };
}
/** 완료 n/m. 사용자가 답하는 자리도 한 칸으로 센다. */
export const doneCount = (nodes: readonly Node[]) => `완료 ${nodes.filter(node => node.status === "complete").length}/${nodes.filter(node => node.status !== "skipped").length}`;
