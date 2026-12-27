// 배치 두 가지. 가로 정렬은 일을 왼쪽에서 오른쪽으로 세우고, 폭이 모자라면 다음 줄로 내린다. 끄면 위에서 아래로 갈래대로 펼친다.
import { card, edgeText, padding, rowHeight, type Box, type Edge, type Graph, type Node, type Plot, type Point } from "./shape";

const tall = (node: Node) => node.members ? rowHeight : card.height, back = (edge: Edge) => edge.kind === "revise";
const wide = (edge: Edge) => 8 + [...edgeText(edge)].reduce((size, one) => size + (one === " " ? 4 : one < "\x80" ? 10 : 14), 0);
const group = <T, K>(all: readonly T[], key: (one: T) => K) => { const map = new Map<K, T[]>(); for (const one of all) map.set(key(one), [...map.get(key(one)) ?? [], one]); return map; };

/** 앞일이 모두 끝나야 하는 순서대로 층을 매긴다. 되돌아가는 선은 세지 않는다. */
function levels(graph: Graph) {
  const level = new Map(graph.nodes.map(node => [node.id, 0])), ahead = graph.edges.filter(edge => !back(edge));
  for (let turn = 0; turn < graph.nodes.length; turn++) for (const edge of ahead) level.set(edge.to, Math.max(level.get(edge.to)!, Math.min(level.get(edge.from)! + 1, graph.nodes.length - 1)));
  return level;
}
/** 꺾이는 곳을 둥글게. */
function round(points: readonly Point[], bend = 9): Point[] {
  return points.flatMap((at, index) => {
    const before = points[index - 1], after = points[index + 1]; if (!before || !after) return [at];
    const a = Math.hypot(at.x - before.x, at.y - before.y), b = Math.hypot(after.x - at.x, after.y - at.y), r = Math.min(bend, a / 2, b / 2); if (r < 1) return [at];
    const p = { x: at.x + (before.x - at.x) / a * r, y: at.y + (before.y - at.y) / a * r }, q = { x: at.x + (after.x - at.x) / b * r, y: at.y + (after.y - at.y) / b * r };
    return [0, 0.25, 0.5, 0.75, 1].map(t => ({ x: (1 - t) ** 2 * p.x + 2 * t * (1 - t) * at.x + t * t * q.x, y: (1 - t) ** 2 * p.y + 2 * t * (1 - t) * at.y + t * t * q.y }));
  });
}
const curve = (a: Point, b: Point): Point[] => Math.abs(a.x - b.x) < 1 ? [a, b] : Array.from({ length: 15 }, (_, i) => { const t = i / 14, m = (a.y + b.y) / 2, u = 1 - t; return { x: u ** 3 * a.x + 3 * u * u * t * a.x + 3 * u * t * t * b.x + t ** 3 * b.x, y: u ** 3 * a.y + 3 * u * u * t * m + 3 * u * t * t * m + t ** 3 * b.y }; });

/** 선 이름의 자리. 카드·다른 이름·화살표를 비키고, 되도록 다른 선도 비킨다. 자리가 없으면 이름을 쓰지 않는다. */
function finish(graph: Graph, boxes: Map<string, Box>, paths: Map<string, Point[]>): Plot {
  // 왼쪽으로 돌린 선이 밖으로 나가면 전체를 그만큼 오른쪽으로 민다.
  const over = padding - Math.min(...[...boxes.values()].map(box => box.x), ...[...paths.values()].flatMap(points => points.map(point => point.x)));
  if (over > 0) { for (const box of boxes.values()) box.x += over; for (const [id, points] of paths) paths.set(id, points.map(point => ({ x: point.x + over, y: point.y }))); }
  const hit = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  const taken: Box[] = [...boxes.values()].map(box => ({ x: box.x - 3, y: box.y - 2, width: box.width + 6, height: box.height + 4 })), tips = [...paths.values()].map(points => ({ x: points.at(-1)!.x - 11, y: points.at(-1)!.y - 11, width: 22, height: 22 }));
  const lines = [...paths].flatMap(([id, points]) => points.slice(1).map((b, i) => ({ id, x: Math.min(points[i].x, b.x), y: Math.min(points[i].y, b.y), width: Math.abs(points[i].x - b.x) + 1, height: Math.abs(points[i].y - b.y) + 1 })));
  const edges = graph.edges.map(edge => {
    const points = paths.get(edge.id)!, width = wide(edge), length = points.slice(1).reduce((sum, b, i) => sum + Math.hypot(b.x - points[i].x, b.y - points[i].y), 0);
    const at = (share: number) => { let left = share * length; for (const [i, b] of points.slice(1).entries()) { const a = points[i], step = Math.hypot(b.x - a.x, b.y - a.y); if (left <= step) return { x: a.x + (b.x - a.x) * left / (step || 1), y: a.y + (b.y - a.y) * left / (step || 1) }; left -= step; } return points.at(-1)!; };
    const spots = Array.from({ length: 33 }, (_, i) => 0.5 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.028).map(share => { const { x, y } = at(share); return { x: Math.round(x - width / 2), y: Math.round(y - 10), width, height: 20 }; }).filter(box => box.x >= 2 && !taken.some(other => hit(box, other)) && !tips.some(tip => hit(box, tip)));
    const spot = spots.find(box => !lines.some(line => line.id !== edge.id && hit(box, line))) ?? spots[0]; if (spot) taken.push(spot);
    return { ...edge, points, labelAt: spot ? { x: spot.x, y: spot.y } : at(0.5), labelWidth: spot ? width : 0 };
  });
  const xs = [...[...boxes.values()].map(box => box.x + box.width), ...lines.map(line => line.x + line.width), ...edges.map(edge => edge.labelAt.x + edge.labelWidth)], ys = [...[...boxes.values()].map(box => box.y + box.height), ...lines.map(line => line.y + line.height)];
  return { width: Math.max(...xs) + padding, height: Math.max(...ys) + padding, nodes: graph.nodes.map(node => ({ ...node, ...boxes.get(node.id)! })), edges };
}

/** 갈래대로: 먼저 할 일이 위, 함께 도는 일은 옆. 여러 층을 건너는 선은 사이 층에 자리를 하나 얻어 카드를 비켜 간다. */
function spread(graph: Graph): Plot {
  type Slot = { id: string; w: number; x: number; node?: Node };
  const gap = 32, rank = 72, level = levels(graph), ahead = graph.edges.filter(edge => !back(edge));
  const layers: Slot[][] = Array.from({ length: Math.max(...level.values()) + 1 }, () => []), links: [string, string][] = [], through = new Map<string, string[]>();
  for (const node of graph.nodes) layers[level.get(node.id)!].push({ id: node.id, w: card.width, x: 0, node });
  for (const edge of ahead) { const path = [edge.from]; for (let at = level.get(edge.from)! + 1; at < level.get(edge.to)!; at++) { const id = `${edge.id}@${at}`; layers[at].push({ id, w: 20, x: 0 }); path.push(id); } path.push(edge.to); through.set(edge.id, path); for (let i = 1; i < path.length; i++) links.push([path[i - 1], path[i]]); }
  const slot = new Map(layers.flat().map(one => [one.id, one])), ups = group(links, link => link[1]), downs = group(links, link => link[0]);
  const near = (id: string, up: boolean) => (up ? ups : downs).get(id)?.map(link => slot.get(link[up ? 0 : 1])!.x) ?? [], mean = (all: number[]) => all.length ? all.reduce((sum, x) => sum + x, 0) / all.length : undefined;
  const settle = (layer: Slot[], want: (one: Slot) => number) => {
    const goal = new Map(layer.map(one => [one, want(one)])); layer.sort((a, b) => goal.get(a)! - goal.get(b)!); let edge = -Infinity;
    for (const one of layer) { one.x = Math.max(goal.get(one)!, edge + one.w / 2); edge = one.x + one.w / 2 + gap; }
    const shift = layer.reduce((sum, one) => sum + goal.get(one)! - one.x, 0) / layer.length; for (const one of layer) one.x += shift;
  };
  for (const layer of layers) settle(layer, one => mean(near(one.id, true)) ?? 0);
  const sweep = (up: boolean) => (up ? layers : [...layers].reverse()).forEach(layer => settle(layer, one => mean(near(one.id, up)) ?? one.x)); for (let turn = 0; turn < 8; turn++) sweep(turn % 2 > 0);
  const deep = layers.map(layer => Math.max(0, ...layer.map(one => one.node ? tall(one.node) : 0))), tops: number[] = []; let y = padding as number; for (const height of deep) { tops.push(y); y += height + rank; }
  const left = Math.min(...layers.flat().map(one => one.x - one.w / 2)) - padding; for (const one of slot.values()) one.x = Math.round(one.x - left);
  const boxes = new Map(graph.nodes.map(node => { const at = level.get(node.id)!; return [node.id, { x: slot.get(node.id)!.x - card.width / 2, y: tops[at] + (deep[at] - tall(node)) / 2, width: card.width, height: tall(node) }]; }));
  // 한 변에 여러 선이 닿으면 고르게 나눈다.
  const port = (id: string, other: string, up: boolean) => { const one = slot.get(id)!, all = ((up ? ups : downs).get(id) ?? []).map(link => slot.get(link[up ? 0 : 1])!).sort((a, b) => a.x - b.x); return one.node ? one.x + (all.indexOf(slot.get(other)!) - (all.length - 1) / 2) * Math.min(30, (card.width - 60) / all.length) : one.x; };
  const used: number[] = [], outer = Math.max(...layers.flat().map(one => one.x + one.w / 2));
  const paths = new Map(graph.edges.map(link => {
    const from = boxes.get(link.from)!, to = boxes.get(link.to)!;
    if (back(link)) {
      // 되돌아가는 선은 카드 옆으로 돌린다. 다른 카드에 닿지 않는 가장 가까운 쪽을 고른다.
      const y1 = from.y + from.height / 2 + 18, y2 = to.y + to.height / 2 + 18, sides = [Math.max(from.x, to.x) + card.width + 18, Math.min(from.x, to.x) - 18, ...[1, 2, 3, 4].map(at => outer + at * 18)];
      const free = (x: number) => !used.some(one => Math.abs(one - x) < 12) && ![...boxes.values()].some(box => box !== from && box !== to && (x > box.x - 6 && x < box.x + box.width + 6 && box.y < Math.max(y1, y2) && box.y + box.height > Math.min(y1, y2) || [[from, y1], [to, y2]].some(([end, y]) => { const [a, b] = [x, (end as Box).x + card.width / 2].sort((p, q) => p - q); return box.x < b && box.x + box.width > a && box.y < (y as number) && box.y + box.height > (y as number); })));
      const x = sides.find(free) ?? sides.at(-1)!; used.push(x); const at = (box: Box) => x > box.x ? box.x + box.width : box.x;
      return [link.id, round([{ x: at(from), y: y1 }, { x, y: y1 }, { x, y: y2 }, { x: at(to), y: y2 }])];
    }
    const path = through.get(link.id)!, first = level.get(link.from)!;
    return [link.id, path.slice(1).flatMap((id, i) => curve({ x: port(path[i], id, false), y: i ? tops[first + i] + deep[first + i] : from.y + from.height }, { x: port(id, path[i], true), y: id === link.to ? to.y - 14 : tops[first + i + 1] })).concat({ x: port(link.to, path.at(-2)!, true), y: to.y }).filter((at, i, all) => !i || at.x !== all[i - 1].x || at.y !== all[i - 1].y)];
  }));
  return finish(graph, boxes, paths);
}

/** 나란한 길의 순서와 자리. a와 b는 길 양 끝에서 앞쪽(왼쪽·위)과 뒤쪽(오른쪽·아래)으로 붙는 가지의 위치다. */
interface Run { edge: Edge; lo: number; hi: number; before: number[]; after: number[] }
function lanes(runs: Run[], tail = false) {
  const inside = (at: number[], run: Run) => at.filter(one => one > run.lo && one < run.hi).length, cost = (a: Run, b: Run) => inside(b.before, a) + inside(a.after, b), order: Run[] = [];
  // 앞 가지는 앞에 선 길을 지나고, 뒤 가지는 뒤에 선 길을 지난다. 서로 가장 덜 겹치는 자리에 하나씩 끼운다.
  for (const run of runs) { let best = 0, least = Infinity; for (let at = 0; at <= order.length; at++) { const sum = order.reduce((all, other, index) => all + (index < at ? cost(other, run) : cost(run, other)), 0); if (sum < least) { least = sum; best = at; } } order.splice(best, 0, run); }
  const lane = new Map<Edge, number>(), walk = tail ? [...order].reverse() : order;
  for (const [index, run] of walk.entries()) lane.set(run.edge, Math.max(-1, ...walk.slice(0, index).filter(other => other.lo < run.hi + 12 && run.lo < other.hi + 12).map(other => lane.get(other.edge)!)) + 1);
  return { lane, count: Math.max(0, ...[...lane.values()].map(one => one + 1)) };
}

/** 가로로: 층 하나가 세로 칸 하나다. 선은 오른쪽으로 나가 왼쪽으로 들어간다. */
function align(graph: Graph, columns: number): Plot {
  const stack = 24, laneX = 12, laneY = 22, level = levels(graph), sorted = [...group(graph.nodes, node => level.get(node.id)!)].sort((a, b) => a[0] - b[0]).map(one => one[1]), index = new Map<string, number>();
  for (const layer of sorted) { const want = new Map(layer.map((node, at) => { const all = graph.edges.filter(edge => edge.to === node.id && !back(edge)).map(edge => index.get(edge.from) ?? 0); return [node, all.length ? all.reduce((sum, one) => sum + one, 0) / all.length + at * 0.001 : at * 0.001]; })); layer.sort((a, b) => want.get(a)! - want.get(b)!).forEach((node, at) => index.set(node.id, at)); }
  const bands = Math.ceil(sorted.length / columns), wideColumns = Math.min(columns, sorted.length), cell = new Map(sorted.flatMap((layer, at) => layer.map((node, order) => [node.id, { band: Math.floor(at / columns), column: at % columns, order }])));
  const kinds = new Map(graph.edges.map(edge => { const a = cell.get(edge.from)!, b = cell.get(edge.to)!, near = a.band === b.band ? b.column - a.column : 0; return [edge, near === 1 ? "next" : near === -1 && back(edge) ? "prev" : "round"] as const; }));
  const hall = (edge: Edge) => { const a = cell.get(edge.from)!, b = cell.get(edge.to)!; return b.band > a.band ? b.band : b.band + 1; };
  const halls = group(graph.edges.filter(edge => kinds.get(edge) === "round"), hall), heights = sorted.map(layer => layer.reduce((sum, node) => sum + tall(node) + stack, -stack)), bandHeight = Array.from({ length: bands }, (_, band) => Math.max(...heights.slice(band * columns, (band + 1) * columns)));
  let counts = Array.from({ length: bands + 1 }, (_, at) => halls.get(at)?.length ?? 0), boxes = new Map<string, Box>(), hallTop: number[] = [], xs: number[] = [];
  const hallSize = (at: number) => counts[at] ? 36 + (counts[at] - 1) * laneY : at && at < bands ? 28 : 0;
  const place = () => {
    boxes = new Map(); hallTop = []; let y = padding as number;
    for (let band = 0; band <= bands; band++) { hallTop[band] = y; y += hallSize(band); if (band === bands) break; sorted.slice(band * columns, (band + 1) * columns).forEach((layer, column) => { let top = y + (bandHeight[band] - heights[band * columns + column]) / 2; for (const node of layer) { boxes.set(node.id, { x: xs[column] ?? 0, y: top, width: card.width, height: tall(node) }); top += tall(node) + stack; } }); y += bandHeight[band]; }
  };
  place();
  // 카드 한쪽에 닿는 선의 높이. 위에서 오는 선은 위에, 아래로 가는 선은 아래에 닿게 한다.
  const side = (id: string, right: boolean) => {
    const own = cell.get(id)!, all = graph.edges.filter(edge => kinds.get(edge) === "prev" ? (right ? edge.to : edge.from) === id : (right ? edge.from : edge.to) === id);
    const key = (edge: Edge) => { const other = cell.get(edge.from === id ? edge.to : edge.from)!, turn = kinds.get(edge) !== "round" ? 1 : hall(edge) <= own.band ? 0 : 2; return turn * 1e6 + other.band * 1e4 + other.column * 1e2 + other.order + (kinds.get(edge) === "prev" ? 0.5 : 0); };
    return all.sort((a, b) => key(a) - key(b));
  };
  const ports = new Map(graph.nodes.flatMap(node => [false, true].map(right => [`${node.id}:${right}`, side(node.id, right)] as const)));
  const port = (edge: Edge, id: string, right: boolean) => { const all = ports.get(`${id}:${right}`)!, box = boxes.get(id)!; return box.y + box.height / 2 + (all.indexOf(edge) - (all.length - 1) / 2) * Math.min(22, (box.height - 16) / all.length); };
  // 세로 길: 칸 사이마다. 지나는 줄이 달라도 칸의 자리가 같으므로 한 길을 나눠 쓴다.
  const upright: Run[][] = Array.from({ length: wideColumns + 1 }, () => []), middle = (at: number) => hallTop[at] + hallSize(at) / 2, straight = new Set<Edge>();
  const run = (gap: number, edge: Edge, before: number[], after: number[], ends: number[]) => upright[gap].push({ edge, before, after, lo: Math.min(...ends), hi: Math.max(...ends) });
  const enter: Run[][] = Array.from({ length: wideColumns + 1 }, () => []);
  for (const edge of graph.edges) {
    const a = cell.get(edge.from)!, b = cell.get(edge.to)!, kind = kinds.get(edge)!;
    if (kind === "round") { const y = middle(hall(edge)), out = port(edge, edge.from, true), into = port(edge, edge.to, false); run(a.column + 1, edge, [out], [], [out, y]); enter[b.column].push({ edge, before: [], after: [into], lo: Math.min(y, into), hi: Math.max(y, into) }); continue; }
    const l = kind === "next" ? port(edge, edge.from, true) : port(edge, edge.to, true), r = kind === "next" ? port(edge, edge.to, false) : port(edge, edge.from, false);
    if (Math.abs(l - r) < 1) straight.add(edge); else run(kind === "next" ? b.column : a.column, edge, [l], [r], [l, r]);
  }
  // 나가는 길과 들어오는 길이 한 칸 사이를 함께 쓸 때는 따로 세어 나란히 둔다.
  const out = upright.map(runs => lanes(runs)), into = enter.map(runs => lanes(runs, true));
  const gaps = upright.map((_, gap) => {
    const edge = gap === 0 || gap === wideColumns, lanesHere = out[gap].count + into[gap].count, labels = graph.edges.filter(one => kinds.get(one) !== "round" && (kinds.get(one) === "next" ? cell.get(one.to)! : cell.get(one.from)!).column === gap).map(wide);
    return Math.max(edge ? 0 : 56, lanesHere ? (edge ? 20 : 40) + lanesHere * laneX : 0, labels.length ? Math.max(...labels) + 34 : 0);
  });
  xs = []; let x = padding as number; for (let column = 0; column < wideColumns; column++) { x += gaps[column]; xs.push(x); x += card.width; }
  const outX = (edge: Edge, gap: number) => { const start = gap ? xs[gap - 1] + card.width : padding, only = !into[gap].count && gap < wideColumns; return start + (only ? (gaps[gap] - (out[gap].count - 1) * laneX) / 2 : 18) + out[gap].lane.get(edge)! * laneX; };
  const inX = (edge: Edge, gap: number) => xs[gap] - 24 - into[gap].lane.get(edge)! * laneX;
  const level2 = new Map([...halls].map(([at, edges]) => [at, lanes(edges.map(edge => {
    const from = cell.get(edge.from)!, to = cell.get(edge.to)!, a = outX(edge, from.column + 1), b = inX(edge, to.column), fromAbove = from.band < at, toBelow = to.band >= at;
    return { edge, lo: Math.min(a, b), hi: Math.max(a, b), before: [...(fromAbove ? [a] : []), ...(toBelow ? [] : [b])], after: [...(fromAbove ? [] : [a]), ...(toBelow ? [b] : [])] };
  }))]));
  counts = counts.map((_, at) => level2.get(at)?.count ?? 0); place();
  const paths = new Map(graph.edges.map(edge => {
    const a = cell.get(edge.from)!, b = cell.get(edge.to)!, kind = kinds.get(edge)!, from = boxes.get(edge.from)!, to = boxes.get(edge.to)!, right = kind !== "prev";
    const start = { x: right ? from.x + from.width : from.x, y: port(edge, edge.from, right) }, end = { x: right ? to.x : to.x + to.width, y: port(edge, edge.to, !right) };
    if (straight.has(edge)) return [edge.id, [start, end]];
    if (kind !== "round") { const x = outX(edge, right ? b.column : a.column); return [edge.id, round([start, { x, y: start.y }, { x, y: end.y }, end])]; }
    const at = hall(edge), y = hallTop[at] + 18 + level2.get(at)!.lane.get(edge)! * laneY, x1 = outX(edge, a.column + 1), x2 = inX(edge, b.column);
    return [edge.id, round([start, { x: x1, y: start.y }, { x: x1, y }, { x: x2, y }, { x: x2, y: end.y }, end])];
  }));
  return finish(graph, boxes, paths);
}

const made = new Map<string, Plot>();
/** 같은 그래프는 다시 셈하지 않는다. 시각이 흘러도 노드와 선이 같으면 자리가 그대로다. */
export function arrange(graph: Graph, aligned: boolean, width: number): Plot {
  if (!graph.nodes.length) return { width: 48, height: 48, nodes: [], edges: [] };
  const key = JSON.stringify([aligned && width, graph.nodes.map(node => [node.id, !!node.members]), graph.edges.map(edge => [edge.id, edge.from, edge.to, edgeText(edge)])]);
  let view = made.get(key);
  if (!view) {
    if (!aligned) view = spread(graph);
    else for (let columns = Math.max(1, Math.min(Math.max(...levels(graph).values()) + 1, Math.floor(width / card.width))); ; columns--) { view = align(graph, columns); if (view.width <= width || columns === 1) break; }
    if (made.size > 40) made.delete(made.keys().next().value!);
    made.set(key, view);
  }
  const box = new Map(view.nodes.map(({ id, x, y, width, height }) => [id, { x, y, width, height }])), line = new Map(view.edges.map(({ id, points, labelAt, labelWidth }) => [id, { points, labelAt, labelWidth }]));
  return { ...view, nodes: graph.nodes.map(node => ({ ...node, ...box.get(node.id)! })), edges: graph.edges.map(edge => ({ ...edge, ...line.get(edge.id)! })) };
}
