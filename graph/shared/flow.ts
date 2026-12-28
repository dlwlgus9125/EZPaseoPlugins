// 화면에 그릴 흐름. 맨 위 대화는 떼어 내고, 일을 끝난 순서대로 잇고, 선에는 하는 일을, 카드에는 모델과 프로필을 적는다.
import { busy, markedRole, roleName, type Agent, type World } from "./record";
import { flowing } from "./derive";
import { finished, lasted, live, metaOf, spentOf, type Badge, type Edge, type Graph, type Node } from "./shape";

/** 설정에 있는 프로필에서 쓰는 칸만 */
export interface Profile { name: string; icon?: string; color?: string; model?: string; thinkingOptionId?: string; systemPrompt?: string }
/** nodes와 edges에는 맨 위 대화가 없다 */
export interface Flow extends Graph { lead: Node }

/** 이보다 많은 대화가 기록 없이 한 층에서 끝났으면 한 줄로 모은다. */
const CROWD = 12;
/** 앞의 것이 걸린 시간의 이만큼 지난 뒤에 시작했으면 이어진 일로 본다. 다음 일은 마지막 답을 쓰는 동안 맡기기도 한다. */
const ENOUGH = 0.95;
const group = <T, K>(all: readonly T[], key: (one: T) => K) => { const map = new Map<K, T[]>(); for (const one of all) { const at = key(one), have = map.get(at); if (have) have.push(one); else map.set(at, [one]); } return map; };
const stageName = (node: Node) => node.row?.stage?.trim().replace(/^\d+\s*(?:단계\s*[:.·-]?|[.:)])\s*/, "").trim() || undefined;
/** "자문 · 저장 방식 확인"에서 앞은 하는 일이고 뒤가 제목이다. */
const splitTitle = (title: string) => { const [, what, rest] = /^(.{1,10}?) · (.+)$/s.exec(title) ?? []; return what && rest ? { what, title: rest } : { title }; };

/** 앞에서부터의 차례와 층. 고리를 만드는 선과, 다른 길로 이미 이어진 선은 뺀다. */
export function layered(nodes: readonly Node[], edges: readonly Edge[]) {
  const ids = new Set(nodes.map(node => node.id)), into = group(edges.filter(edge => ids.has(edge.from) && ids.has(edge.to) && edge.from !== edge.to), edge => edge.to);
  const level = new Map<string, number>(), behind = new Map<string, Set<string>>(), kept: Edge[] = [], left = new Set(ids);
  while (left.size) {
    const all = [...left], next = all.find(id => !into.get(id)?.some(edge => left.has(edge.from))) ?? all[0]!; left.delete(next);
    const before = (into.get(next) ?? []).filter(edge => level.has(edge.from)), further = new Set(before.flatMap(edge => [...behind.get(edge.from)!])), direct = before.filter(edge => !further.has(edge.from));
    level.set(next, Math.max(-1, ...direct.map(edge => level.get(edge.from)!)) + 1);
    behind.set(next, new Set(direct.flatMap(edge => [edge.from, ...behind.get(edge.from)!]))); kept.push(...direct);
  }
  return { level, edges: kept, behind };
}

/** 번호 없이 부른 대화의 앞일. 시작하기 전에 끝난 형제 가운데 다른 형제에 가려지지 않은 것이다. */
function timed(nodes: Node[], edges: Edge[], world: World, top: string): Edge[] {
  const by = new Map(nodes.map(node => [node.id, node])), home = (node: Node) => node.under && by.has(node.under) && by.get(node.under)!.kind === "work" ? node.under : top;
  const span = (node: Node) => { const agent = world.by[node.agentId ?? ""], from = node.began ?? agent?.startedAt ?? 0, to = !finished(node) && !node.ended ? Infinity : Math.max(from, node.ended ?? (agent && !busy(world, agent.id) ? agent.updatedAt : Infinity)); return { from, enough: from + (to - from) * ENOUGH }; };
  const found = [...group(nodes.filter(node => node.kind === "work"), home)].flatMap(([parent, family]): [string, string, boolean][] => {
    const at = new Map(family.map(node => [node.id, span(node)]));
    return family.filter(node => !node.row).flatMap((node): [string, string, boolean][] => {
      const mine = at.get(node.id)!, start = (one: Node) => at.get(one.id)!.from, before = mine.from ? family.filter(one => one !== node && start(one) && at.get(one.id)!.enough <= mine.from) : [], last = before.reduce<Node | undefined>((late, one) => late && start(late) >= start(one) ? late : one, undefined);
      const near = before.filter(one => one === last || at.get(one.id)!.enough > start(last!));
      return near.length ? near.map(one => [one.id, node.id, true]) : parent === top ? [] : [[parent, node.id, false]];
    });
  });
  // 앞의 일이 다시 나눠 맡겼으면 그 안의 마지막 일에서 이어진다.
  const below = group(nodes.filter(node => node.under), node => node.under!), next = group([...edges.map(edge => [edge.from, edge.to] as const), ...found.map(([from, to]) => [from, to] as const)], pair => pair[0]), known = new Map<string, string[]>();
  const inside = (id: string): string[] => [id, ...(below.get(id) ?? []).flatMap(node => inside(node.id))];
  const ends = (id: string) => { const before = known.get(id); if (before) return before; const mine = inside(id), own = new Set(mine), last = mine.filter(one => !next.get(one)?.some(([, to]) => own.has(to))), all = last.length ? last : [id]; known.set(id, all); return all; };
  return found.flatMap(([from, to, after]) => (after ? ends(from) : [from]).map((end): Edge => ({ id: `${end}>${to}:deliver`, from: end, to, kind: "deliver" })));
}

/** 되돌아갈 길. 계획에 적힌 것(back)과 실제로 돌려보낸 것을 함께 본다. 둘 다 끝난 일이면 지난 일이라 그리지 않는다. */
function returnsOf(graph: Graph, top: string): Edge[] {
  const by = new Map(graph.nodes.map(node => [node.id, node])), work = graph.nodes.filter(node => node.kind === "work"), moving = flowing(graph), found = new Map<string, Edge>();
  const keep = (from: Node, to: Node, happened: boolean, on: boolean) => { if (from === to || finished(from) && finished(to)) return; const id = `${from.id}>${to.id}:revise`; found.set(id, { id, from: from.id, to: to.id, kind: "revise", label: happened ? "재작업" : "실패", ...(happened ? {} : { tentative: true }), ...(on ? { on } : {}) }); };
  for (const from of work) {
    if (!from.row?.back || from.row.back === from.number) continue;
    const matches = work.filter(node => node.number === from.row!.back), to = matches.find(node => node.ownerId === from.ownerId) ?? matches.find(node => node.ownerId === top); if (!to) continue;
    // 돌아갈 일이 실패로 적힌 때에 가장 나중에 시작해 있던 검증이 돌려보낸 것이다. 검증을 합격으로 적고 그 결과를 보고 앞일을 실패로 적기도 하므로 끝난 검증도 센다.
    const senders = (at: number) => work.filter(one => one.row?.back === from.row!.back && one.ownerId === from.ownerId && !!one.began && one.began <= at).sort((a, b) => b.began! - a.began!);
    // 이 일의 실패만으로는 모른다. 뒤의 검증에서 되돌아온 것일 수도 있으므로, 돌아갈 일이 다시 열렸는지도 본다.
    const happened = from.row.state === "failed" || !!from.row.fails.length && !finished(from) && !finished(to) || !!to.row?.fails.some(fail => senders(Date.parse(fail.at))[0] === from);
    keep(from, to, happened, happened && live(to) && !live(from));
  }
  // 맨 위 대화가 직접 돌려보낸 일은 나가는 노드가 없다. 카드의 "재작업 n회"로 보인다.
  for (const edge of graph.edges) if (edge.kind === "revise") { const from = by.get(edge.from), to = by.get(edge.to); if (from && to && from.kind !== "lead" && to.kind !== "lead" && !(from.paper === "plan")) keep(from, to, true, moving.has(edge.id)); }
  const real = new Set([...found.values()].filter(edge => edge.on && moving.has(edge.id)).map(edge => edge.to));
  return [...found.values()].map(edge => edge.on && real.has(edge.to) && !moving.has(edge.id) ? { ...edge, on: false } : edge);
}

/** 맨 위 대화의 카드. 답이나 허락을 기다림, 오류, 멈춤은 그대로 둔다. 쉬는데 남은 일이 있으면 대기 중이다. */
function leadOf(node: Node, rest: Node[], top: Agent): Node {
  if (node.status === "failed" || node.word || node.warn) return node;
  if (top.running) return { ...node, status: "running", still: undefined, activity: top.work?.line };
  const left = rest.some(one => (one.kind === "work" || one.kind === "judgment") && !finished(one));
  return left ? { ...node, status: "running", still: true, word: "대기 중", activity: node.status === "complete" ? top.work?.line : node.activity } : node;
}

export function flowOf(graph: Graph, world: World, root: string, profiles: readonly Profile[] = [], now = world.t): Flow {
  const top = world.by[root]!, first = graph.nodes.find(node => node.id === root)!, rest = graph.nodes.filter(node => node !== first), name = first.role;
  const ofRole = profiles.find(profile => profile.name === name) ?? profiles.find(profile => markedRole(profile.systemPrompt) === (top.role ?? "lead"));
  const leadBadge: Badge = { name, icon: ofRole?.icon ?? "compass", color: ofRole?.color ?? "orange" };
  const badgeOf = (node: Node): Badge | undefined => {
    const who = node.assignee; if (who === "직접") return leadBadge; if (who === "사용자" || node.kind === "userDecision") return { name: "사용자", icon: "user" };
    const profile = profiles.find(one => one.name === who); return who ? { name: who, icon: profile?.icon, color: profile?.color } : node.kind === "judgment" || node.agentId === root ? leadBadge : node.row && node.role ? { name: node.role } : undefined;
  };
  const traitsOf = (agent?: Agent) => agent?.traitsOn?.names.length ? { traits: agent.traitsOn.names.map((name, index) => ({ name, about: agent.traitsOn!.about?.[index] })) } : {};
  /** 끝난 일과 합격 기록 없이 쉬는 일은 걸린 시간을, 도는 일은 지금까지를 분으로 적는다. */
  const spentText = (node: Node, agent?: Agent) => {
    if (finished(node) || node.kind !== "lead" && node.ended) { const spent = spentOf(node) ?? (node.row || !agent ? undefined : spentOf({ began: agent.startedAt, ended: agent.updatedAt })); return spent ? lasted(spent) : undefined; }
    const began = node.began ?? (node.row ? undefined : agent?.startedAt), minutes = live(node) && began ? Math.floor((now - began) / 60_000) : 0; return minutes < 1 ? undefined : minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  };
  const labels = new Map<string, string>();
  const nodes = rest.map((node): Node => {
    const held = node.agentId && node.agentId !== root ? world.by[node.agentId] : undefined, own = node.assignee === "직접" || node.assignee === name, named = own ? undefined : profiles.find(one => one.name === node.assignee);
    const split = node.kind === "work" && !stageName(node) ? splitTitle(node.title) : { title: node.title }, what = stageName(node) ?? ("what" in split ? split.what : undefined); if (what) labels.set(node.id, what);
    // 맡은 대화를 모르는 일에는 적힌 프로필의 설정을 적는다. 맨 위 대화의 모델은 직접 한 일에만 적는다.
    const agent = held ?? (own || node.agentId && !named ? top : undefined), retry = node.status === "running" || node.status === "complete" ? node.row?.fails.length : 0;
    return { ...node, title: split.title, meta: node.kind === "userDecision" || node.assignee === "사용자" ? undefined : metaOf(agent ? agent.model : named?.model, agent ? agent.effort : named?.thinkingOptionId), badge: badgeOf(node), ...traitsOf(held), spent: node.kind === "work" ? spentText(node, held) : undefined, ...(retry ? { retry } : {}) };
  });
  const lead: Node = { ...leadOf(first, rest, top), role: name, meta: metaOf(top.model, top.effort), badge: leadBadge, ...traitsOf(top) };
  lead.spent = spentText({ ...lead, began: top.startedAt, ended: lead.ended ?? top.updatedAt }, top);

  const known = new Set(nodes.map(node => node.id)), by = new Map(nodes.map(node => [node.id, node])), returns = returnsOf(graph, root), fixing = new Set(returns.filter(edge => edge.on).map(edge => edge.to));
  const given = graph.edges.filter(edge => edge.kind !== "revise" && edge.kind !== "spawned" && known.has(edge.from) && known.has(edge.to));
  const ahead = layered(nodes, [...given, ...timed(nodes, given, world, root)]).edges.map(edge => ({ ...edge, label: labels.get(edge.to), ...(live(by.get(edge.to)!) && !fixing.has(edge.to) ? { on: true } : {}) }));
  return { lead, nodes, edges: [...ahead, ...returns] };
}

/** 노드 여럿을 완료 줄 하나로 모은다. 선은 그 줄로 옮기고, 같은 두 끝을 잇는 선은 하나만 남긴다. */
export function gather(flow: Flow, groups: readonly (readonly Node[])[]): Flow {
  const into = new Map<string, string>(), rows = new Map<string, Node>();
  for (const all of groups) {
    const one = all[0]!, id = all.length > 1 ? `done:${one.id}` : one.id, began = all.flatMap(node => node.began ?? []), ended = all.flatMap(node => node.ended ?? []), whole = began.length && ended.length ? spentOf({ began: Math.min(...began), ended: Math.max(...ended) }) : undefined; for (const node of all) into.set(node.id, id);
    rows.set(one.id, { id, kind: "work", role: one.role, status: "complete", title: all.length > 1 ? "완료한 작업" : one.title, ...(all.length > 1 ? {} : { number: one.number, paper: one.paper }), members: all.flatMap(node => node.members ?? [node.id]), spent: all.length > 1 ? whole ? lasted(whole) : undefined : one.spent });
  }
  const nodes = flow.nodes.flatMap(node => rows.get(node.id) ?? (into.has(node.id) ? [] : [node])), moved = new Map<string, Edge>();
  for (const edge of flow.edges) { const from = into.get(edge.from) ?? edge.from, to = into.get(edge.to) ?? edge.to, id = `${from}>${to}:${edge.kind === "revise" ? "revise" : "deliver"}`; if (from !== to && !moved.has(id)) moved.set(id, { ...edge, id, from, to, ...(edge.kind !== "revise" && rows.size && into.has(edge.to) ? { label: nodes.find(node => node.id === to)!.members!.length > 1 ? undefined : edge.label } : {}) }); }
  const all = [...moved.values()], back = (edge: Edge) => edge.kind === "revise";
  return { ...flow, nodes, edges: [...layered(nodes, all.filter(edge => !back(edge))).edges, ...all.filter(back)] };
}
/** 기록 없이 한 층에서 끝난 대화가 너무 많으면 한 줄로 모은다. 그 이름을 늘어놓아도 무슨 일이었는지 읽을 수 없다. */
export function crowded(flow: Flow): Flow {
  const { level } = layered(flow.nodes, flow.edges.filter(edge => edge.kind !== "revise")), groups = [...group(flow.nodes.filter(node => node.kind === "work" && !node.row && finished(node)), node => level.get(node.id)!).values()].filter(all => all.length > CROWD);
  return groups.length ? gather(flow, groups) : flow;
}
