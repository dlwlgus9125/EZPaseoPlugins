// 배치 두 가지. 보통은 위에서 아래로 놓고(lines.ts), 가로 정렬은 일을 왼쪽에서 오른쪽으로 세우고 폭이 모자라면 다음 줄로 내린다.
import { awaiting } from "./derive";
import { layered, type Flow } from "./flow";
import { group, hide, highest, labelWidth, leadBox, lengthOf, round, shifted, sized, weave } from "./lines";
import { card, padding, type Belt, type Box, type Edge, type Label, type Line, type Node, type Plot, type Point, type Size } from "./shape";

const tall = (node: Node) => sized(node, card.width).height, back = (edge: Edge) => edge.kind === "revise";
const wide = (edge: Edge) => edge.label ? labelWidth(edge.label) : 0;
const levels = (flow: Flow) => layered(flow.nodes, flow.edges.filter(edge => !back(edge))).level;

/** 선 이름의 자리. 카드·다른 이름·화살표를 비키고, 되도록 다른 선도 비킨다. 자리가 없으면 이름을 쓰지 않는다. */
function finish(flow: Flow, boxes: Map<string, Box>, paths: Map<string, Point[]>): Omit<Plot, "awaiting"> {
  const hit = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height, by = new Map(flow.nodes.map(node => [node.id, node]));
  const taken: Box[] = [...boxes.values()].map(box => ({ x: box.x - 3, y: box.y - 2, width: box.width + 6, height: box.height + 4 })), tips = [...paths.values()].map(points => ({ x: points.at(-1)!.x - 11, y: points.at(-1)!.y - 11, width: 22, height: 22 }));
  const parts = [...paths].flatMap(([id, points]) => points.slice(1).map((b, i) => ({ id, x: Math.min(points[i]!.x, b.x), y: Math.min(points[i]!.y, b.y), width: Math.abs(points[i]!.x - b.x) + 1, height: Math.abs(points[i]!.y - b.y) + 1 })));
  const labels: Label[] = [], soft = (edge: Edge) => !back(edge) && by.get(edge.to)!.status === "waiting";
  flow.edges.forEach(edge => {
    const text = edge.label, points = paths.get(edge.id)!, width = wide(edge), length = lengthOf(points); if (!text) return;
    const at = (share: number) => { let left = share * length; for (const [i, b] of points.slice(1).entries()) { const a = points[i]!, step = Math.hypot(b.x - a.x, b.y - a.y); if (left <= step) return { x: a.x + (b.x - a.x) * left / (step || 1), y: a.y + (b.y - a.y) * left / (step || 1) }; left -= step; } return points.at(-1)!; };
    const spots = Array.from({ length: 33 }, (_, i) => 0.5 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.028).map(share => { const { x, y } = at(share); return { x: Math.round(x - width / 2), y: Math.round(y - 8), width, height: 16 }; }).filter(box => box.x >= 2 && !taken.some(other => hit(box, other)) && !tips.some(tip => hit(box, tip)));
    const spot = spots.find(box => !parts.some(line => line.id !== edge.id && hit(box, line))) ?? spots[0]; if (!spot) return; taken.push(spot);
    labels.push({ id: edge.id, text, x: spot.x, y: spot.y, width, align: "center", on: !!edge.on, soft: soft(edge) || !!edge.tentative, solid: true });
  });
  const lines = flow.edges.map((edge): Line => { const points = paths.get(edge.id)!, end = points.at(-1)!, last = points.findLast(at => at.x !== end.x || at.y !== end.y) ?? end; return { id: edge.id, points, back: back(edge), tentative: edge.tentative, on: !!edge.on, soft: soft(edge), tip: { ...end, angle: Math.atan2(end.y - last.y, end.x - last.x) * 180 / Math.PI } }; });
  // 한 일로 모이는 선의 원은 함께 닿는다. 가까운 쪽이 카드 밑에서 그만큼 기다린다.
  const under = (points: Point[]) => { const a = points[0]!, b = points.at(-1)!, way = Math.sign(points[1]!.x - a.x) || 1, into = Math.sign(b.x - points.at(-2)!.x) || 1; return [{ x: a.x - way * hide, y: a.y }, ...points, { x: b.x + into * hide, y: b.y }]; };
  const belts = [...group(flow.edges.filter(edge => edge.on), edge => back(edge) ? edge.id : edge.to)].map(([id, all]): Belt => { const ways = all.map(edge => under(paths.get(edge.id)!)), total = Math.max(...ways.map(lengthOf)); return { id, total, dots: ways.map(points => ({ points, wait: total - lengthOf(points) })) }; });
  const xs = [...[...boxes.values()].map(box => box.x + box.width), ...parts.map(line => line.x + line.width), ...labels.map(label => label.x + label.width)], ys = [...[...boxes.values()].map(box => box.y + box.height), ...parts.map(line => line.y + line.height)];
  return { width: highest(xs, 0) + padding, height: highest(ys, 0) + padding, nodes: flow.nodes.map(node => ({ ...node, ...sized(node, card.width), ...boxes.get(node.id)! })), lines, labels, belts };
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
function align(graph: Flow, columns: number): Omit<Plot, "awaiting"> {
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
  // 앞에서 들어오는 선은 한 점으로 모인다. 되돌아가는 선은 따로 닿는다.
  const port = (edge: Edge, id: string, right: boolean) => { const slot = (one: Edge) => right || back(one) ? one.id : "into", all = [...new Set(ports.get(`${id}:${right}`)!.map(slot))], box = boxes.get(id)!; return box.y + box.height / 2 + (all.indexOf(slot(edge)) - (all.length - 1) / 2) * Math.min(22, (box.height - 16) / all.length); };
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

/** 가로로 세운 그림. 맨 위 대화의 카드는 그 위에 따로 놓는다. */
function across(flow: Flow, size: Size): Plot {
  const lead = leadBox(flow.lead, size.width), under = lead.y + lead.height + 8; if (!flow.nodes.length) return { nodes: [lead], lines: [], labels: [], belts: [], awaiting: [], width: size.width, height: under + 8 };
  // 선 이름은 받는 일마다 한 번만 적는다.
  const named = new Set<string>(), once = { ...flow, edges: flow.edges.map(edge => { if (back(edge) || !edge.label) return edge; const again = named.has(edge.to); named.add(edge.to); return again ? { ...edge, label: undefined } : edge; }) };
  let columns = Math.max(1, Math.min(Math.max(...levels(flow).values()) + 1, Math.floor(size.width / card.width))), plot = align(once, columns); while (plot.width > size.width && columns > 1) plot = align(once, --columns);
  const width = Math.max(size.width, plot.width), moved = shifted(plot, Math.round((width - plot.width) / 2), under);
  return { ...moved, nodes: [lead, ...moved.nodes], awaiting: [...awaiting(flow)], width, height: plot.height + under };
}
export const arrange = (flow: Flow, horizontal: boolean, size: Size): Plot => horizontal ? across(flow, size) : weave(flow, size);
