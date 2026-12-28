// 완료 접기: 앞의 일까지 모두 끝난 일을 완료 줄 하나로 모은다. 줄을 누르면 그 안의 노드가 나온다.
import { gather, layered, type Flow } from "./flow";
import { finished, type Node } from "./shape";

/** 번호가 없으면 그림의 차례를 그대로 둔다. */
export const byNumber = (a: Node, b: Node) => a.number && b.number ? a.number.localeCompare(b.number, "en", { numeric: true }) : 0;

export function foldDone(flow: Flow): Flow {
  const by = new Map(flow.nodes.map(node => [node.id, node])), { behind } = layered(flow.nodes, flow.edges.filter(edge => edge.kind !== "revise"));
  const done = flow.nodes.filter(node => finished(node) && [...behind.get(node.id)!].every(id => finished(by.get(id)!)));
  return done.some(node => node.status === "complete") ? gather(flow, [done]) : flow; // 생략한 일뿐이면 완료 줄이 아니다
}
/** 완료 n/m. 사용자가 답하는 자리도 한 칸으로 세고, 맨 위 대화는 세지 않는다. */
export const doneCount = (nodes: readonly Node[]) => { const all = nodes.filter(node => node.kind !== "lead"); return `완료 ${all.filter(node => node.status === "complete").length}/${all.filter(node => node.status !== "skipped").length}`; };
