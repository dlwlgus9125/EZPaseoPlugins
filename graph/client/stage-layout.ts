// 띠와 카드의 자리. 되돌아가는 선은 줄 사이 여백과 오른쪽 통로를 쓴다.
import { space, type } from "./kit/style";
import { awaiting, flowing } from "../shared/derive";
import { foldDone } from "../shared/fold";
import { card, type Box, type Graph, type Node, type PlacedEdge, type PlacedNode, type Plot, type Point, type Size } from "../shared/shape";
import { finished, workOrder, type Return, type Stages } from "../shared/stages";
import { mapDockPadding, mapFrame } from "./viewport";

export const stageHead = space[32] + space[8];
const pad = space[12], gap = space[16], indent = space[12], label = space[32] + space[16], minCard = 160;
const heightOf = (node: Node) => node.members ? space[32] + space[12] : node.todos ? card.height : space[32] * 2 + (node.kind === "lead" || node.activity || node.choice ? space[24] : space[8]);
type Well = { box: Box; up: number; right: boolean };

/** 자식이 있는 카드는 바로 아래의 자식 줄과 떨어지지 않게 둔다. */
function rowsOf(nodes: Node[], columns: number) {
  const ids = new Set(nodes.flatMap(node => node.members ?? [node.id])), held = new Set(nodes.flatMap(node => node.under && ids.has(node.under) ? [node.under] : []));
  const holders = new Map(nodes.flatMap(node => (node.members ?? [node.id]).map(id => [id, node.id] as const)));
  const sorted = (some: Node[]) => workOrder(some.map(node => ({ ...node, before: node.before?.map(id => holders.get(id) ?? id).filter(id => id !== node.id) })));
  const children = (node: Node) => sorted(nodes.filter(one => one.id !== node.id && (node.members ?? [node.id]).includes(one.under ?? ""))).order;
  const roots = nodes.filter(node => !node.under || !ids.has(node.under) || node.members?.includes(node.under));
  const { order, depth } = sorted(roots), unchanged = new Map(nodes.map(node => [node.id, node]));
  const rows: { nodes: Node[]; inset: number; arrow: boolean }[] = [];
  const stack = (node: Node, inset: number, arrow: boolean) => {
    rows.push({ nodes: [node], inset, arrow });
    children(node).forEach((child, i) => stack(unchanged.get(child.id)!, Math.min(indent, inset + indent), i === 0 || !!child.before?.length));
  };
  const levels = Array.from({ length: 1 + Math.max(0, ...depth.values()) });
  levels.forEach((_, level) => {
    let pending: Node[] = [], arrow = level > 0;
    const flush = () => { if (pending.length) { rows.push({ nodes: pending, inset: 0, arrow }); pending = []; arrow = false; } };
    for (const key of order.filter(one => depth.get(one.id) === level)) {
      const node = unchanged.get(key.id)!;
      if ((node.members ?? [node.id]).some(id => held.has(id))) { flush(); stack(node, 0, arrow); arrow = false; }
      else { pending.push(node); if (pending.length === columns) flush(); }
    }
    flush();
  });
  return rows;
}

export function stagePlot(graph: Graph, stages: Stages, fold: boolean, size: Size): Plot {
  const wide = arrangeStages(graph, stages, fold, size.width);
  if (size.width < 440 || size.height < 360 || wide.height <= size.height - 90) return wide;
  return arrangeStages(graph, stages, fold, size.width - mapFrame(size, wide, true).width - mapDockPadding);
}

export function arrangeStages(graph: Graph, stages: Stages, fold: boolean, available: number): Plot {
  const { bands, returns } = stages, nodes: PlacedNode[] = [], edges: PlacedEdge[] = [], boxes: NonNullable<Plot["stages"]> = [], moving = new Set<string>(), active = flowing(graph);
  const minRight = returns.length ? label + space[16] : 0;
  const columns = Math.max(1, Math.floor((available - 4 * pad - minRight + gap) / (card.width + gap)));
  const wells = new Map<string, Well>(), rows: { cards: PlacedNode[]; inset: number }[] = [], arrows: { id: string; from: number; to: number; on: boolean }[] = [];
  const backBy = new Map<string, Return[]>(), outgoing = new Map<Return, number>();
  for (const back of returns) backBy.set(back.from, [...backBy.get(back.from) ?? [], back]);
  const original = new Map(graph.nodes.map(node => [node.id, node]));
  const incoming = new Map<string, string[]>();
  for (const edge of graph.edges) if (edge.kind === "deliver" || edge.kind === "confirmed") incoming.set(edge.to, [...incoming.get(edge.to) ?? [], edge.from]);
  const ahead = new Set(graph.edges.filter(edge => edge.kind !== "revise" && active.has(edge.id)).map(edge => edge.to));
  const live = (id: string) => original.get(id)?.status === "running" && !original.get(id)?.still;
  const revising = new Set(graph.edges.filter(edge => edge.kind === "revise" && active.has(edge.id)).map(edge => edge.to));
  const returning = (back: Return) => back.revise ? active.has(back.revise) : back.happened && live(back.to) && !live(back.from) && !revising.has(back.to);
  const backing = new Set(returns.filter(returning).map(one => one.to));
  const lights = (ids: string[]) => ids.some(id => ahead.has(id) && !backing.has(id));
  const arrow = (id: string, from: number, to: number, on: boolean) => arrows.push({ id, from, to, on });

  let y: number = pad;
  const ports = (ids: string[], box: Box, right: boolean) => {
    const backs = ids.flatMap(id => backBy.get(id) ?? []);
    ids.forEach(id => wells.set(id, { box, right, up: right ? box.y + Math.round(box.height / 3) : box.y - space[8] }));
    backs.forEach((back, i) => {
      if (right) outgoing.set(back, box.y + Math.round(box.height * (0.55 + 0.35 * (i + 1) / (backs.length + 1))));
      else { y += space[24]; outgoing.set(back, y - space[12]); }
    });
  };
  const placeRow = (row: Node[], inset: number) => {
    const h = Math.max(...row.map(heightOf)), down = y + h;
    const cards = row.map(node => {
      const blocked = node.status === "waiting" && [...node.before ?? [], ...incoming.get(node.id) ?? []].some(id => original.has(id) && !finished(original.get(id)!));
      const retry = node.status === "running" || node.status === "complete" ? node.row?.fails.length : 0;
      const placed = { ...node, x: 0, y, width: 0, height: heightOf(node), role: node.assignee ?? node.role, blocked, retry };
      nodes.push(placed);
      return placed;
    });
    rows.push({ cards, inset });
    y = down;
    cards.forEach((node, i) => ports(node.members ?? [node.id], node, i === cards.length - 1));
  };
  const lead = graph.nodes[0]!;
  placeRow([lead], 0);
  const plan = graph.nodes.find(node => node.paper === "plan");
  const placePaper = (node: Node) => {
    arrow(`stage-paper:${node.id}`, y, y + gap, lights([node.id])); y += gap;
    placeRow(fold ? foldDone({ nodes: [node], edges: [] }).nodes : [node], 0);
  };
  if (plan) placePaper(plan);
  for (const band of bands) {
    const top = y + gap, folded = fold && !band.inferred && finished(band), ids = band.nodes.map(node => node.id);
    const more = folded && band.foldedTitle ? ids.length - 1 : 0;
    const title = folded ? (band.foldedTitle ?? band.title) + (more ? ` 외 ${more}` : "") : band.title;
    arrow(band.id, y, top, lights(ids)); y = top + stageHead;
    if (folded) {
      const row: PlacedNode = { id: band.id, title, group: band.id, role: "", kind: "work", status: "complete", members: ids, stageRow: true, x: 0, y: top, width: 0, height: stageHead };
      nodes.push(row);
      ports(ids, row, true);
    } else {
      const kept = new Set(ids), shown = !fold ? band.nodes : band.inferred ? band.nodes.map(node => node.status === "complete" ? { ...node, members: [node.id] } : node) :
        foldDone({ nodes: band.nodes, edges: graph.edges.filter(edge => kept.has(edge.from) && kept.has(edge.to)) }).nodes;
      y += pad;
      rowsOf(shown, columns).forEach((row, i) => {
        if (i) { if (row.arrow) arrow(`${band.id}:${i}`, y, y + gap, lights(row.nodes.flatMap(node => node.members ?? [node.id]))); y += gap; }
        placeRow(row.nodes, row.inset);
      });
      y += pad;
    }
    boxes.push({ x: 0, width: 0, y: top, height: folded ? stageHead : y - top, id: band.id, title, status: band.status, word: band.word, spent: band.spent, folded, ...(more ? { more } : {}) });
  }
  if (plan) graph.nodes.filter(node => node.kind === "judgment" || node.paper === "report").forEach(placePaper);
  const paths = new Map<string, Stages["returns"]>();
  for (const back of returns) { const key = `${back.to}:${back.happened}`; paths.set(key, [...paths.get(key) ?? [], back]); }
  const routes = [...paths.values()].flatMap(group => {
    const to = wells.get(group[0].to);
    if (!to) return [];
    const forks = group.flatMap(back => {
      const from = wells.get(back.from), at = outgoing.get(back);
      if (!from || at === undefined) return [];
      return [{ back, from, y: at, on: returning(back) }];
    }).sort((a, b) => Number(b.on) - Number(a.on) || Math.abs(b.y - to.up) - Math.abs(a.y - to.up));
    return forks.length ? [{ to, forks, lo: Math.min(to.up, ...forks.map(one => one.y)), hi: Math.max(to.up, ...forks.map(one => one.y)) }] : [];
  }).sort((a, b) => a.lo - b.lo);
  // 세로 구간을 다 지난 통로는 다음 선에서도 쓸 수 있다.
  const cols = Math.max(1, ...rows.map(row => row.cards.length)), minimum = minCard + Math.max(0, ...rows.map(row => row.inset));
  const base = cols * minimum + (cols - 1) * gap + 4 * pad;
  const maxLanes = Math.max(1, Math.floor((available - base - label) / space[8]) - 1);
  const ends: number[] = [], lanes = routes.map(({ lo, hi }) => {
    const free = ends.findIndex(end => end <= lo), lane = free < 0 ? Math.min(ends.length, maxLanes - 1) : free;
    ends[lane] = Math.max(hi, ends[lane] ?? 0);
    return lane;
  });
  const right = ends.length ? label + (ends.length + 1) * space[8] : 0;
  const width = Math.max(base + right, Math.min(available, cols * card.width + (cols - 1) * gap + 4 * pad + right));
  const ribbon = { x: pad, width: width - 2 * pad - right }, side = ribbon.x + ribbon.width, middle = ribbon.x + ribbon.width / 2;
  const w = Math.max(1, (ribbon.width - 2 * pad - (cols - 1) * gap) / cols);
  boxes.forEach(box => Object.assign(box, ribbon));
  nodes.filter(node => node.stageRow).forEach(node => Object.assign(node, ribbon));
  rows.forEach(({ cards, inset }) => {
    const wide = Math.max(1, w - inset), left = middle - (cards.length * wide + (cards.length - 1) * gap) / 2 + inset / 2;
    cards.forEach((node, i) => { node.x = left + i * (wide + gap); node.width = wide; });
  });

  const placeEdge = (id: string, points: Point[], on: boolean, back?: Stages["returns"][number], y = 0, branch = false) => {
    const labelAt = { x: side + right - label, y }, to = points.at(-1)!;
    edges.push({ id, from: back?.from ?? "", to: back?.to ?? "", points, kind: back ? "revise" : "forward", label: back && !branch ? back.happened ? "고칠 것" : "어긋나면" : "", tentative: back && !back.happened, labelAt: back ? labelAt : to, labelWidth: back && !branch ? label : 0, branch });
    if (on) moving.add(id);
  };
  arrows.forEach(({ id, from, to, on }) => placeEdge(id, [{ x: middle, y: from }, { x: middle, y: to }], on));
  routes.forEach(({ to, forks }, i) => {
    const lane = side + space[8] * (1 + lanes[i]), entry = to.box.x + to.box.width / 2, main = forks[0];
    const start = ({ from, y }: { from: Well; y: number }) => {
      const exit = from.box.x + from.box.width / 2;
      return from.right ? [{ x: from.box.x + from.box.width, y }, { x: lane, y }] : [{ x: exit, y: from.box.y + from.box.height }, { x: exit, y }, { x: lane, y }];
    };
    const end = to.right ? [{ x: to.box.x + to.box.width, y: to.up }] : [{ x: entry, y: to.up }, { x: entry, y: to.box.y }];
    placeEdge(`stage-back:${i}`, [...start(main), { x: lane, y: to.up }, ...end], main.on, main.back, main.y - type.caption.lineHeight / 2);
    forks.slice(1).forEach(fork => {
      const points = start(fork);
      const join = Math.max(Math.min(main.y, to.up), Math.min(Math.max(main.y, to.up), fork.y));
      if (join !== fork.y) points.push({ x: lane, y: join });
      placeEdge(`stage-back:${i}:${fork.back.from}`, points, fork.on, fork.back, 0, true);
    });
  });
  return { width, height: y + pad, nodes, edges, stages: boxes, flowing: [...moving], awaiting: [...awaiting(graph)] };
}
