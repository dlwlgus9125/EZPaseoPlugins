// 위에서 아래로 놓는 자리와 선. 나란히 하는 일은 옆에, 이어지는 일은 그 아래에 놓고 곡선으로 잇는다.
import { awaiting } from "./derive";
import { layered, type Flow } from "./flow";
import { card, noteOf, padding, rowHeight, type Belt, type Box, type Label, type Line, type Node, type PlacedNode, type Plot, type Point, type Size } from "./shape";

/** stub: 카드 위로 곧게 들어가는 길이. hide: 선이 카드 밑으로 들어가는 길이. 원이 카드 밑에서 나와 카드 밑으로 들어간다. */
export const hide = 14; const stub = 30, turn = 16;
export const group = <T, K>(all: readonly T[], key: (one: T) => K) => { const map = new Map<K, T[]>(); for (const one of all) { const at = key(one), have = map.get(at); if (have) have.push(one); else map.set(at, [one]); } return map; };
/** 한글 한 자의 폭. 글자 크기에 견준 비율이고, 기본은 PC와 웹의 글꼴이다. 휴대폰 앱의 글꼴은 더 좁아 client/look.ts가 바꾼다. */
export const font = { hangul: 1.03 };
/** 수가 아주 많아도 되는 Math.min, Math.max. 펼쳐 넘기면 십만 개쯤에서 죽는다. */
export const lowest = (all: readonly number[], first = Infinity) => all.reduce((low, one) => Math.min(low, one), first), highest = (all: readonly number[], first = -Infinity) => all.reduce((high, one) => Math.max(high, one), first);
/** 글자 폭의 어림. 글꼴을 재기 전에 두 줄이 될 제목과 선 이름의 폭을 안다. */
export const textWidth = (text: string, size: number) => [...text].reduce((sum, one) => sum + size * (one === " " ? 0.3 : one < "\x80" ? 0.6 : font.hangul), 0);
export const labelWidth = (text: string) => Math.ceil(textWidth(text, 12)) + 10;
/** 휴대폰에서 둘이 나란한 카드. 모델과 노력도가 상태 옆에 다 들어가지 않아 한 줄을 따로 쓴다. */
export const isTight = (width: number) => width < 186;
/** 번호도 모델도 없는 카드(계획서 승인)는 맡은 이를 첫 줄에 적는다. */
export const isHeaded = (node: Node) => !!node.badge && !node.number && !node.meta;
/** 카드의 높이. 상태, 제목, 맡은 프로필, 알릴 것이 차례로 한 줄씩이다. */
export function sized(node: Node, width: number): Size & { titleLines: number } {
  const titleLines = !node.members && textWidth(node.title, 14) > width - (isTight(width) ? 22 : 28) ? 2 : 1, rows = 1 + titleLines + (node.badge && !isHeaded(node) || node.spent || node.retry || node.traits ? 1 : 0) + (noteOf(node) ? 1 : 0) + (isTight(width) && node.meta ? 1 : 0);
  return { width, height: node.members ? rowHeight : card.height + Math.max(0, rows - 3) * 20, titleLines };
}
/** 맨 위 대화의 카드: 넓으면 왼쪽 위에 따로, 좁으면 맨 위에 한 줄로 */
export const isNarrow = (width: number) => width < 640;
export function leadBox(lead: Node, width: number): PlacedNode { const narrow = isNarrow(width); return { ...lead, ...(narrow ? { x: 16, y: 16, width: width - 32, height: lead.warn || lead.status === "failed" ? 76 : 56, titleLines: 1 } : { x: 24, y: 20, width: 272, height: 96, titleLines: 2 }) }; }

export const lengthOf = (points: readonly Point[]) => points.slice(1).reduce((sum, b, i) => sum + Math.hypot(b.x - points[i]!.x, b.y - points[i]!.y), 0);
/** 곧게 나와 가운데에서 눕고 다시 곧게 들어가는 곡선. 많이 꺾이는 곳만 잘게 나눈다. */
function bend(a: Point, b: Point, rough: number): Point[] {
  if (Math.abs(a.x - b.x) < 1) return [a, b]; const reach = (b.y - a.y) * 0.92;
  const at = (t: number): Point => { const u = 1 - t; return { x: a.x * (u ** 3 + 3 * u * u * t) + b.x * (3 * u * t * t + t ** 3), y: a.y * (u ** 3) + 3 * u * u * t * (a.y + reach) + 3 * u * t * t * (b.y - reach) + b.y * t ** 3 }; };
  const split = (t: number, p: Point, s: number, q: Point, deep: number): Point[] => { const m = at((t + s) / 2), angle = Math.abs(Math.atan2(m.y - p.y, m.x - p.x) - Math.atan2(q.y - m.y, q.x - m.x)); return deep > 4 || angle < rough || Math.hypot(q.x - p.x, q.y - p.y) < 3 ? [q] : [...split(t, p, (t + s) / 2, m, deep + 1), ...split((t + s) / 2, m, s, q, deep + 1)]; };
  return [a, ...Array.from({ length: 8 }, (_, i) => split(i / 8, at(i / 8), (i + 1) / 8, at((i + 1) / 8), 0)).flat()];
}
const alongAt = (rough: number) => (stops: readonly Point[]) => stops.slice(1).reduce((all, b, i) => [...all, ...bend(stops[i]!, b, rough).slice(1)], [stops[0]!]);
/** 꺾이는 곳을 둥글게. */
export function round(points: readonly Point[], most = turn): Point[] {
  return points.flatMap((at, index) => {
    const before = points[index - 1], after = points[index + 1]; if (!before || !after) return [at];
    const a = Math.hypot(at.x - before.x, at.y - before.y), b = Math.hypot(after.x - at.x, after.y - at.y), r = Math.min(most, a / 2, b / 2); if (r < 1) return [at];
    const p = { x: at.x + (before.x - at.x) / a * r, y: at.y + (before.y - at.y) / a * r }, q = { x: at.x + (after.x - at.x) / b * r, y: at.y + (after.y - at.y) / b * r };
    return Array.from({ length: 7 }, (_, i) => { const t = i / 6; return { x: (1 - t) ** 2 * p.x + 2 * t * (1 - t) * at.x + t * t * q.x, y: (1 - t) ** 2 * p.y + 2 * t * (1 - t) * at.y + t * t * q.y }; });
  });
}

/** 자리가 정해진 것을 한꺼번에 옮긴다. */
export function shifted<T extends Pick<Plot, "nodes" | "lines" | "labels" | "belts">>(plot: T, dx: number, dy: number): T {
  const move = <P extends Point>(at: P): P => ({ ...at, x: at.x + dx, y: at.y + dy });
  return { ...plot, nodes: plot.nodes.map(move), lines: plot.lines.map(line => ({ ...line, points: line.points.map(move), ...(line.tip ? { tip: move(line.tip) } : {}) })), labels: plot.labels.map(move), belts: plot.belts.map(belt => ({ ...belt, dots: belt.dots.map(dot => ({ ...dot, points: dot.points.map(move) })) })) };
}
const hit = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
/** 선 이름을 놓을 자리. 앞에서부터 보고 카드와 다른 이름, 다른 선에 가장 덜 닿는 곳을 고른다. */
export function spotOf<T extends Point>(spots: readonly T[], width: number, cards: readonly Box[], labels: readonly Label[], lines: readonly Line[]): T {
  const cost = (spot: T) => { const box = { x: spot.x - 2, y: spot.y, width: width + 4, height: 16 }; return [...cards, ...labels.map(one => ({ ...one, height: 16 }))].filter(one => hit(box, one)).length * 100 + lines.filter(line => line.points.some((b, i) => { const a = line.points[i - 1]; return !!a && hit(box, { x: Math.min(a.x, b.x) - 1, y: Math.min(a.y, b.y) - 1, width: Math.abs(a.x - b.x) + 2, height: Math.abs(a.y - b.y) + 2 }); })).length; };
  let best = spots[0]!, least = Infinity; for (const spot of spots) { const sum = cost(spot); if (sum < least) { best = spot; least = sum; } } return best;
}

/** 한 층에 놓이는 것: 카드 하나, 줄을 바꿔 쌓은 카드 여럿, 또는 카드가 없는 좁은 길 */
interface Unit { nodes: Node[]; w: number; x: number; columns: number }
/** 줄을 바꿔 쌓았을 때의 자리. lane: 위아래 줄을 지나는 카드 사이의 틈 */
interface Place { box: Box; row: number; lane: number; level: number }

/** 돌아가는 길이 양쪽에 생겨 옆으로 넘치면, 넘친 만큼 카드를 좁혀 한 번 더 놓는다. */
export function weave(flow: Flow, size: Size): Plot { const first = woven(flow, size, 0); if (first.width <= size.width) return first; const again = woven(flow, size, first.width - size.width); return again.width < first.width ? again : first; }
function woven(flow: Flow, size: Size, over: number): Plot {
  const { nodes } = flow, narrow = isNarrow(size.width), gapX = narrow ? size.width < 420 ? 16 : 24 : 44, gaps = narrow ? [48, 80, 104] as const : [58, 88, 116] as const, between = narrow ? 58 : 66, thin = narrow ? 14 : 20;
  const returns = flow.edges.filter(edge => edge.kind === "revise"), ahead = flow.edges.filter(edge => edge.kind !== "revise"), { level } = layered(nodes, ahead), by = new Map(nodes.map(node => [node.id, node])), into = group(ahead, edge => edge.to);
  const along = alongAt(ahead.length > 60 ? 0.15 : 0.07); // 선이 아주 많으면 조금 거칠게 나눈다. 토막 하나가 화면의 조각 하나다
  // 앞일이 같은 일끼리 묶는다. 앞일이 여럿이면 선이 한 점으로 모였다가 다시 갈라진다.
  const bundles = [...group(nodes.filter(node => into.has(node.id)), node => into.get(node.id)!.map(edge => edge.from).sort().join("\n")).entries()].map(([key, to]) => {
    const from = into.get(to[0]!.id)!.map(edge => by.get(edge.from)!), at = level.get(to[0]!.id)!, far = from.filter(node => level.get(node.id)! < at - 1);
    return { key, from, to, at, /** 층을 건너뛰는 앞일은 사이 층에 길을 하나 얻는다. 여럿이면 함께 쓴다 */ path: far.length > 1 ? key : far[0]?.id };
  });
  const depth = Math.max(0, ...level.values()) + 1, inLayer = Array.from({ length: depth }, (_, at) => nodes.filter(node => level.get(node.id) === at));
  const passes = Array.from({ length: depth }, (_, at) => [...new Set(bundles.flatMap(one => one.path && at < one.at && one.from.some(node => level.get(node.id)! < at) ? [one.path] : []))]);

  // 카드의 폭과 한 줄에 놓을 수. 한 층이 화면보다 넓으면 카드를 조금 줄이고, 그래도 넓으면 줄을 바꾼다.
  const least = narrow ? 146 : 200, room = size.width - over - 2 * padding - (returns.length ? narrow ? 32 : 60 + 16 * Math.min(2, new Set(returns.map(edge => edge.to)).size - 1) : 0), roomAt = (at: number) => room - (passes[at]!.length ? passes[at]!.length * thin + gapX / 2 : 0);
  const columns = inLayer.map((all, at) => { const most = Math.max(1, Math.floor((roomAt(at) + gapX) / (least + gapX))); return Math.ceil(all.length / Math.ceil(all.length / most)) || 1; });
  const fits = columns.map((count, at) => Math.max(least, Math.floor(Math.min(narrow && returns.length ? 220 : card.width, (roomAt(at) - (count - 1) * gapX - (count === 1 && inLayer[at]!.length > 1 ? 2 * gapX : 0)) / count) / 2) * 2)), same = Math.min(...fits);
  // 카드의 폭은 모두 같다. 휴대폰에서 둘이 나란히 놓여 너무 좁아지면 그 층만 좁힌다.
  const widths = fits.map(fit => same < 190 ? fit : same);
  const homes = new Map<string, Unit>(), lanes = new Map<string, Unit>(), layers = inLayer.map((all, at) => {
    const count = columns[at]!, width = widths[at]!, cards: Unit[] = all.length > count ? [{ nodes: all, w: count * width + (count - 1) * gapX + (count === 1 ? 2 * gapX : 0), x: 0, columns: count }] : all.map(node => ({ nodes: [node], w: width, x: 0, columns: 1 }));
    for (const unit of cards) for (const node of unit.nodes) homes.set(node.id, unit);
    return [...cards, ...passes[at]!.map(path => { const unit: Unit = { nodes: [], w: thin, x: 0, columns: 0 }; lanes.set(`${path}@${at}`, unit); return unit; })];
  });

  // 가로 자리: 위아래로 이어진 것의 가운데로 당기고 겹치면 민다. 가장 넓은 층의 폭을 넘지 않는다.
  const links = bundles.flatMap(one => one.from.flatMap(node => { const first = level.get(node.id)!, way = [homes.get(node.id)!, ...Array.from({ length: one.at - first - 1 }, (_, i) => lanes.get(`${one.path}@${first + 1 + i}`)!)]; return [...way.slice(1).map((unit, i) => [way[i]!, unit] as const), ...one.to.map(to => [way.at(-1)!, homes.get(to.id)!] as const)]; }));
  const ups = group(links, link => link[1]), downs = group(links, link => link[0]), space = (a: Unit, b: Unit) => a.nodes.length && b.nodes.length ? gapX : a.nodes.length || b.nodes.length ? gapX / 2 : 0;
  const widthOf = (layer: Unit[]) => layer.reduce((sum, unit, i) => sum + unit.w + (i ? space(layer[i - 1]!, unit) : 0), 0);
  const near = (unit: Unit, up: boolean) => { const all = (up ? ups : downs).get(unit)?.map(link => link[up ? 0 : 1].x); return all && all.reduce((sum, x) => sum + x, 0) / all.length; };
  const settle = (layer: Unit[], up: boolean, first = false) => {
    if (!layer.length) return; // 맨 위 대화만 있는 그림
    const goal = new Map(layer.map(unit => [unit, near(unit, up) ?? (first ? 0 : unit.x)])); layer.sort((a, b) => goal.get(a)! - goal.get(b)!); let edge = -Infinity;
    layer.forEach((unit, i) => { unit.x = Math.max(goal.get(unit)!, i ? edge + space(layer[i - 1]!, unit) + unit.w / 2 : -Infinity); edge = unit.x + unit.w / 2; });
    const half = Math.max(...layers.map(widthOf)) / 2, middle = layer.reduce((sum, unit) => sum + goal.get(unit)! - unit.x, 0) / layer.length, lo = layer[0]!.x - layer[0]!.w / 2, hi = edge, move = Math.min(Math.max(middle, -half - lo), half - hi); for (const unit of layer) unit.x += move;
  };
  for (const layer of layers) settle(layer, true, true);
  for (let turn = 0; turn < 8; turn++) if (turn % 2) for (const layer of layers) settle(layer, true); else for (const layer of [...layers].reverse()) settle(layer, false);
  for (const unit of layers.flat()) unit.x = Math.round(unit.x);

  const lead = leadBox(flow.lead, size.width), places = new Map<string, Place>(), tops: number[] = [], floors: number[] = [], rows: { top: number; floor: number }[][] = [], placed: PlacedNode[] = [];
  let y = narrow ? lead.y + lead.height + 32 : lead.y;
  inLayer.forEach((all, at) => {
    if (at) y += Math.max(...bundles.filter(one => one.at === at).map(one => gaps[(one.from.length > 1 ? 1 : 0) + (one.to.length > 1 ? 1 : 0)]!));
    const width = widths[at]!, count = Math.max(all.length > columns[at]! ? columns[at]! : all.length, 1); tops.push(y); rows.push([]);
    for (let from = 0; from < all.length; from += count) {
      const line = all.slice(from, from + count), empty = from && !((count - line.length) % 2) ? (count - line.length) / 2 : 0, row = rows[at]!.length, top = y; if (row) y = top;
      const boxes = line.map((node, i) => { const unit = homes.get(node.id)!, stacked = unit.nodes.length > 1, column = i + empty, full = count * width + (count - 1) * gapX, x = stacked ? unit.x - full / 2 + column * (width + gapX) : unit.x - width / 2, one = { ...node, x, y: top, ...sized(node, width) }; placed.push(one);
        places.set(node.id, { box: one, row, level: at, lane: count > 1 && column < count / 2 ? x + width + gapX / 2 : x - gapX / 2 }); return one; });
      const floor = top + Math.max(...boxes.map(box => box.height)); rows[at]!.push({ top, floor }); y = floor + (from + count < all.length ? between : 0);
    }
    floors.push(y);
  });

  const middle = (box: Box) => box.x + box.width / 2, tidy = (stops: Point[]) => stops.filter((at, i, all) => !i || at.y > all[i - 1]!.y + 0.5 || at.x !== all[i - 1]!.x);
  /** 카드에서 나와 그 층의 바닥까지 */
  const leave = (id: string): Point[] => { const { box, row, lane, level: at } = places.get(id)!, x = middle(box), bottom = box.y + box.height, next = rows[at]![row + 1]; return tidy([{ x, y: bottom - hide }, { x, y: bottom }, ...(next ? [{ x: lane + 5, y: next.top - 8 }, { x: lane + 5, y: floors[at]! }] : [{ x, y: floors[at]! }])]); };
  /** 그 층의 꼭대기에서 카드까지 */
  const enter = (id: string): Point[] => { const { box, row, lane, level: at } = places.get(id)!, x = middle(box); return [...(row ? [{ x: lane - 5, y: tops[at]! - 8 }, { x: lane - 5, y: rows[at]![row - 1]!.floor }] : []), { x, y: box.y - stub }, { x, y: box.y + hide }]; };
  const lines: Line[] = [], labels: Label[] = [], belts: Belt[] = [];
  /** 선마다 원 하나. 모이는 자리에는 함께 닿아 하나로 합쳐진다: 가까운 쪽이 카드 밑에서 그만큼 기다린다. */
  const send = (id: string, heads: Point[][], tails: Point[][]) => {
    const long = heads.map(stops => lengthOf(along(stops))), far = Math.max(...long), total = far + Math.max(...tails.map(stops => lengthOf(along(stops))));
    belts.push({ id, total, dots: Array.from({ length: Math.max(heads.length, tails.length) }, (_, i) => ({ points: along(tidy([...heads[i % heads.length]!, ...tails[i % tails.length]!])), wait: far - long[i % heads.length]! })) });
  };
  bundles.forEach(({ from, to, at, path }) => { // 반복문으로 쓰면 휴대폰에서 안의 함수가 마지막 묶음을 읽는다
    const onOf = (node: Node) => !!into.get(node.id)!.some(edge => edge.on), going = to.filter(onOf), top = tops[at]!, floor = floors[at - 1]!, soft = (node: Node) => node.status === "waiting", tipOf = (node: Node) => { const { box } = places.get(node.id)!; return { x: middle(box), y: box.y, angle: 90 }; };
    const heads = from.map(node => tidy([...leave(node.id), ...Array.from({ length: at - level.get(node.id)! - 1 }, (_, i) => { const pass = level.get(node.id)! + 1 + i, x = lanes.get(`${path}@${pass}`)!.x; return [{ x, y: tops[pass]! - 8 }, { x, y: floors[pass]! }]; }).flat()]));
    // 모이는 점이 받는 카드의 가운데와 조금 어긋나면 그 카드에 맞춘다. 짧게 꺾인 선은 떨린 것처럼 보인다.
    const ends = heads.map(stops => stops.at(-1)!.x), half = (Math.min(...ends) + Math.max(...ends)) / 2, close = to.map(node => enter(node.id)[0]!.x).find(x => Math.abs(x - half) < 30), join = to.length > 1 ? { x: close ?? half, y: floor + (top - stub - floor) / 2 } : enter(to[0]!.id)[0]!;
    if (from.length > 1) {
      heads.forEach((stops, i) => lines.push({ id: `${from[i]!.id}>${to.map(node => node.id).join("+")}`, points: along(tidy([...stops, join])), back: false, on: going.length > 0, soft: to.every(soft) }));
      const tail = (node: Node) => to.length > 1 ? [join, ...enter(node.id)] : enter(node.id);
      for (const node of to) lines.push({ id: `>${node.id}`, points: along(tail(node)), back: false, on: onOf(node), soft: soft(node), tip: tipOf(node) });
      if (going.length) send(going.map(node => node.id).join("+"), heads.map(stops => [...stops, join]), going.map(tail));
    } else for (const node of to) {
      lines.push({ id: `${from[0]!.id}>${node.id}`, points: along([...heads[0]!, ...enter(node.id)]), back: false, on: onOf(node), soft: soft(node), tip: tipOf(node) });
      if (onOf(node)) send(node.id, heads, [[heads[0]!.at(-1)!, ...enter(node.id)]]);
    }
  });
  for (const { from, to } of bundles) for (const node of to) {
    const text = into.get(node.id)!.find(edge => edge.label)?.label; if (!text) continue; const { box } = places.get(node.id)!, x = middle(box), wide = labelWidth(text), centre = from.reduce((sum, one) => sum + middle(places.get(one.id)!.box), 0) / from.length;
    const sides = [{ x: x + 10, y: box.y - 26, align: "left" as const }, { x: x - 10 - wide, y: box.y - 26, align: "right" as const }]; if (x < centre - 1) sides.reverse();
    labels.push({ id: node.id, text, width: wide, ...spotOf(sides, wide, placed, labels, lines), on: !!into.get(node.id)!.some(edge => edge.on), soft: node.status === "waiting", solid: false });
  }

  // 돌아가는 길은 카드 옆으로 돌린다. 같은 곳으로 가는 것은 길을 함께 쓴다.
  const ways: Box[] = [...placed, ...layers.flatMap((layer, at) => layer.filter(unit => !unit.nodes.length).map(unit => ({ x: unit.x - 4, y: tops[at]!, width: 8, height: floors[at]! - tops[at]! })))], used = new Map<number, { lo: number; hi: number; lane: number }[]>(), under = new Map<number, number>(), arrived = new Map<string, number>();
  const besideOf = (box: Box, side: number) => placed.some(other => other.id !== (box as PlacedNode).id && other.y < box.y + box.height && other.y + other.height > box.y && (side > 0 ? other.x > box.x : other.x < box.x));
  [...group(returns, edge => `${edge.to}\n${!!edge.tentative}`).values()].sort((a, b) => places.get(a[0]!.to)!.box.y - places.get(b[0]!.to)!.box.y).forEach(all => {
    const target = places.get(all[0]!.to)!, side = besideOf(target.box, 1) && !besideOf(target.box, -1) ? -1 : 1, order = arrived.get(all[0]!.to) ?? 0; arrived.set(all[0]!.to, order + 1);
    // 옆이 막힌 카드는 아래로 드나든다.
    const port = (place: Place, at: number): Point[] => { const { box } = place, x = side > 0 ? box.x + box.width : box.x; if (!besideOf(box, side)) return [{ x: x - side * hide, y: at }]; const floor = rows[place.level]![place.row]!.floor, turns = under.get(floor) ?? 0, down = floor + 10 + 8 * Math.min(2, turns), foot = box.x + box.width * (0.5 + side * 0.3); under.set(floor, turns + 1); return [{ x: foot, y: box.y + box.height - hide }, { x: foot, y: down }]; };
    const end = port(target, target.box.y + Math.min(26, target.box.height / 2) + order * 14), goal = end.at(-1)!.y, froms = all.map(edge => { const place = places.get(edge.from)!; return { edge, path: port(place, place.box.y + place.box.height - Math.min(24, place.box.height / 2)) }; }).sort((a, b) => Math.abs(b.path.at(-1)!.y - goal) - Math.abs(a.path.at(-1)!.y - goal));
    const heights = [goal, ...froms.map(one => one.path.at(-1)!.y)], lo = Math.min(...heights), hi = Math.max(...heights), beside = ways.filter(box => box.y < hi + 4 && box.y + box.height > lo - 4), taken = used.get(side) ?? [];
    let lane = 0; while (taken.some(one => one.lane === lane && one.lo < hi + 8 && lo < one.hi + 8)) lane++; used.set(side, [...taken, { lo, hi, lane }]);
    const x = side > 0 ? Math.max(...beside.map(box => box.x + box.width)) + (narrow ? 20 : 36) + lane * 16 : Math.min(...beside.map(box => box.x)) - (narrow ? 14 : 26) - lane * 16, below = end.length > 1, tip = below ? { x: end[0]!.x, y: target.box.y + target.box.height, angle: -90 } : { x: end[0]!.x + side * hide, y: goal, angle: side > 0 ? 180 : 0 };
    froms.forEach(({ edge, path }, i) => {
      const at = path.at(-1)!.y, whole = !i || !!edge.on, points = round([...path, { x, y: at }, ...(whole ? [{ x, y: goal }, ...[...end].reverse()] : [{ x, y: at + Math.sign(goal - at) * Math.min(18, Math.abs(goal - at)) }])]);
      lines.push({ id: edge.id, points, back: true, tentative: edge.tentative, on: !!edge.on, soft: false, ...(whole ? { tip } : {}) }); if (edge.on) belts.push({ id: edge.id, total: lengthOf(points), dots: [{ points, wait: 0 }] });
    });
    const text = all[0]!.label!, wide = labelWidth(text), last = froms.at(-1)!.path.at(-1)!.y, own = new Set(all.map(edge => edge.id)), heightsBetween = [(goal + last) / 2, ...tops.slice(1).map((top, at) => (floors[at]! + top) / 2), ...rows.flatMap(all => all.slice(1).map((row, i) => (all[i]!.floor + row.top) / 2))].filter(at => at > Math.min(goal, last) + 12 && at < Math.max(goal, last) - 12);
    const spots = [...heightsBetween.flatMap(at => (narrow ? [0.85, 0.5] : [0.5, 0.85]).map(share => side > 0 ? share : 1 - share).map(share => ({ x: x - wide * share, y: at - 8 }))), { x: x - wide / 2, y: (goal + last) / 2 - 8 }, ...[0.5, 0.25, 0.75].map(share => ({ x: side > 0 ? x - 6 : x + 6 - wide, y: goal + (last - goal) * share - 8 }))]; // 카드 사이에 자리가 없으면 카드 바깥쪽에 적는다
    labels.push({ id: `${all[0]!.id}`, text, width: wide, align: "center", ...spotOf(spots, wide, placed, labels, lines.filter(line => !own.has(line.id))), on: all.some(edge => edge.on), soft: !!all[0]!.tentative, solid: true });
  });

  const xs = [...placed.flatMap(box => [box.x, box.x + box.width]), ...lines.flatMap(line => line.points.map(at => at.x)), ...labels.flatMap(label => [label.x, label.x + label.width])], lo = lowest(xs, 0), hi = highest(xs, 0), whole = Math.max(size.width, Math.ceil(hi - lo) + 2 * padding);
  const dx = Math.round(Math.max(padding - lo, Math.min(whole / 2, whole - padding - hi))), first = shifted({ nodes: placed, lines, labels, belts }, dx, 0);
  // 맨 위 대화의 카드와 겹치면 그래프를 그 아래로 내린다.
  const corner = { x: 0, y: 0, width: lead.x + lead.width + 20, height: lead.y + lead.height + 20 }, clash = !narrow && [...first.nodes, ...first.labels.map(one => ({ ...one, height: 16 })), ...first.lines.flatMap(line => line.points.map(at => ({ ...at, width: 1, height: 1 })))].some(box => hit(box, corner));
  const drawn = clash ? shifted(first, 0, lead.height + 32) : first, bottom = highest([...drawn.nodes.map(box => box.y + box.height), ...drawn.lines.flatMap(line => line.points.map(at => at.y))], lead.y + lead.height);
  return { ...drawn, nodes: [lead, ...drawn.nodes], awaiting: [...awaiting(flow)], width: whole, height: Math.ceil(bottom) + padding };
}
