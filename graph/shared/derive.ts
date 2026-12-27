// 노드와 선. 대화에 남은 기록(ez.work)과 문서에서 만들고, 기록이 없으면 누가 누구를 불렀는지로 만든다.
import { busy, itemsOf, kids, roleName, rootOf, team, type Agent, type Doc, type WorkItem, type World } from "./record";
import { asking, brokenOf, checking, doingOf, pendingOf, plainOf, replying, restingOf, stalledOf, type Eye, type Say } from "./judge";
import { lasted, modelName, spentOf, type Edge, type EdgeKind, type Graph, type Node, type Todo } from "./shape";

const status = { planned: "waiting", doing: "running", accepted: "complete", failed: "failed", dropped: "skipped" } as const;
const todoStatus = { planned: "pending", doing: "in_progress", accepted: "completed", failed: "in_progress", dropped: "completed" } as const;
const time = (at?: string) => at ? Date.parse(at) || 0 : 0;
const settled = (row: WorkItem) => row.state === "accepted" || row.state === "dropped";
/** 뒤에 이어지는 일이 없는 줄 */
const lastOf = (rows: WorkItem[]) => rows.filter(row => !rows.some(other => other !== row && other.after.includes(row.item)));
const todosOf = (rows: WorkItem[]): Todo[] | undefined => { const all = rows.filter(row => row.state !== "dropped"); return all.length > 1 ? all.map(row => ({ text: row.title ?? row.item, status: todoStatus[row.state] })) : undefined; };
/** 단추로 고칠 것을 보낸 문서. 말로 답한 것(said)은 무엇이라고 했는지 모르므로 받아들인 것으로 본다. */
const sentBack = (doc?: Doc) => doc?.answer?.choice === "fix" && !doc.said;
const chosen = (doc?: Doc) => !doc?.answer || doc.said ? undefined : doc.answer.choice === "yes" ? doc.kind === "plan" ? "승인" : "확인" : doc.answer.text;

/** 계획서의 일과 목록의 줄을 번호로 합친다. 승인 전이거나 아직 안 맡긴 일은 계획서에만 있다. 보고한 뒤에는 목록만 믿는다. */
function rowsOf(items: WorkItem[], plan: Extract<Doc, { kind: "plan" }> | undefined, over: boolean, children: Agent[]): WorkItem[] {
  const steps = new Map((plan?.input.steps ?? []).map(step => [step.item, step])), have = new Set(items.map(row => row.item));
  return [...items.map(row => { const step = steps.get(row.item); return { ...row, title: row.title ?? step?.title, after: row.after.length ? row.after : step?.after ?? [], stage: row.stage ?? step?.stage, who: row.who ?? step?.owner, back: row.back ?? step?.back }; }),
    ...(over ? [] : [...steps.values()].filter(step => !have.has(step.item)).map((step): WorkItem => {
      const child = children.findLast(one => one.item === step.item);
      return { item: step.item, title: step.title, state: child ? "doing" : "planned", agentId: child?.id, stage: step.stage, who: step.owner, after: step.after ?? [], back: step.back, fails: [] };
    }))];
}

/** root: 업무의 맨 위 대화. 그 아래만 그린다. */
export function graphOf(whole: Eye, root: string): Graph {
  const world = team(whole.world, root), eye = { ...whole, world }, top = world.by[root], nodes: Node[] = [], edges: Edge[] = []; if (!top) return { nodes, edges };
  const drawn = new Map<string, string>([[top.id, top.id]]), places = new Map<string, string>(), tails = new Map<string, string[]>(), links: (() => void)[] = [];
  const used = new Set([top.id, "plan", "check", "report"]);
  const reserve = (name: string, other: string) => { let id = used.has(name) || /^(stage|done|called):/.test(name) ? other : name; while (used.has(id)) id += "~"; used.add(id); return id; };
  const link = (from: string, to: string, kind: EdgeKind, condition?: string) => { const id = `${from}>${to}:${kind}`; if (!edges.some(edge => edge.id === id)) edges.push({ id, from, to, kind, ...(condition ? { condition } : {}) }); };
  /** 이 대화의 redo와 line은 지금 하는 번호의 것이다. 번호를 바꾸지 않고 이어 일하는 대화는 적은 때로 가른다. */
  const speaks = (agent: Agent | undefined, row: WorkItem) => !!agent?.work && (agent.work.item === row.item || !!row.began && time(agent.work.at) > time(row.began));

  /** 한 대화가 나눠 맡긴 일을 그린다. 맡은 대화가 다시 나눠 맡겼으면 그 아래로 이어진다. */
  function grow(owner: Agent, rows: WorkItem[], under: string, kind: EdgeKind, group?: string) {
    rows = [...new Map(rows.map(row => [row.item, row])).values()];
    const local = new Map(rows.map(row => [row.item, reserve(row.item, `${under}/${row.item}`)])), ids = [...local.values()];
    const reviews: WorkItem[] = []; for (const [item, id] of local) if (!places.has(item)) places.set(item, id);
    rows.forEach(row => { // 아래의 links가 나중에 row와 id를 읽는다. 휴대폰 앱은 반복문의 변수를 하나로 나눠 쓰므로 for로 쓰면 모두 마지막 줄을 가리킨다
      const id = local.get(row.item)!, held = row.agentId && row.agentId !== owner.id ? world.by[row.agentId] : undefined, direct = !row.agentId && row.state !== "planned" || row.agentId === owner.id, agent = held ?? (direct ? owner : undefined);
      const turns = held ? rows.filter(one => one.agentId === held.id).sort((a, b) => time(a.began) - time(b.began)) : [], turn = turns.indexOf(row), before = rows.filter(one => one !== row && row.after.includes(one.item));
      const failed = (one: WorkItem) => one.fails.some(fail => !!row.began && fail.at > row.began), fixed = before.filter(one => one.fails.length ? failed(one) : (other => other?.work?.item === one.item && other.work.redo)(world.by[one.agentId ?? ""]));
      // 검토하는 일: 이름이나 켜 둔 "결과 판정"이 그렇게 말하거나, 이 일을 시작한 뒤에 앞일이 실패로 돌아갔다. "사전 검토"는 검토하는 일이 아니다.
      const review = !!held && before.length > 0 && (/검토|판정|리뷰|review|judge/i.test(row.title ?? "") || !!held.traitsOn?.names.some(name => /결과 판정/.test(name)) || before.some(failed)); if (review) reviews.push(row);
      const below = owner.role === "command" ? roleName.lead : roleName.worker, name = held?.role ? roleName[held.role] : below;
      const role = held && !held.role || !owner.role && !held ? row.who ?? "" : direct ? roleName[owner.role!] : row.state === "planned" ? group ? "" : below : review ? `${name} · 검토` : turn > 0 ? `${name} · ${turns[0]!.item}번과 같은 대화` : name;
      const current = held && turn === turns.length - 1;
      const plain: Say | undefined = held && !held.role ? pendingOf(held) ?? brokenOf(eye, held) ?? (busy(world, held.id) ? { status: "running", ...(held.running ? {} : { still: true }) } :
        !busy(world, top.id) || rows.some(other => other !== row && other.after.includes(row.item) && other.state !== "planned") ? { status: "complete" } : { status: "running", activity: checking, still: true }) : undefined;
      const say: Say = current && pendingOf(held) || (row.state === "doing" ? plain ?? doingOf(eye, agent, direct || speaks(held, row)) : { status: status[row.state], activity: row.state === "failed" ? row.fails.at(-1)?.why : undefined });
      // 직접 한 일은 시작을 적지 않고 합격만 적기도 한다. 그때는 앞일이 끝난 때부터로 본다. 역할 없는 대화는 그사이 사용자의 다음 말을 기다렸을 수 있어 걸린 시간은 적지 않는다.
      const began = time(row.began) || held?.startedAt || (direct ? Math.max(0, ...before.map(one => time(one.ended))) : 0), ended = settled(row) ? time(row.ended) : plain?.status === "complete" ? held!.updatedAt : 0;
      const mine = held && !drawn.has(held.id) || turn > 0 ? itemsOf(world, held!).filter(one => (turns.find(other => one.item.startsWith(`${other.item}-`)) ?? turns.findLast(other => time(other.began) <= time(one.began)) ?? turns[0]) === row) : [];
      if (held && !drawn.has(held.id)) drawn.set(held.id, id);
      nodes.push({ id, kind: "work", number: row.item, role, assignee: row.who, title: row.title ?? row.item, ...say, model: agent?.model, agentId: agent?.id, ownerId: owner.id, row, under, group: group ?? row.item.replace(/-\d+$/, ""),
        ...(began && (owner.role || row.began || held) ? { began } : {}), ...(ended ? { ended } : {}), slice: direct ? [began, ended || Infinity] : [turn > 0 ? time(row.began) : 0, time(turns[turn + 1]?.began) || Infinity], ...(todosOf(mine) ? { todos: todosOf(mine) } : {}) });
      // 같은 번호를 앞서 맡았던 대화는 따로 그리지 않는다. 그 까닭은 fails에 있다.
      for (const old of world.agents) if (old.parent === owner.id && old.item === row.item && !drawn.has(old.id)) drawn.set(old.id, id);
      if (mine.length) grow(held!, mine, id, "forward", group ?? row.item.replace(/-\d+$/, ""));
      tails.set(id, mine.length ? lastOf(mine).flatMap(one => tails.get(nodes.find(node => node.row === one)?.id ?? "") ?? []) : [id]);
      links.push(() => {
        const froms = row.after.flatMap(item => local.get(item) ?? places.get(item) ?? []).filter(from => from !== id);
        if (froms.length) nodes.find(node => node.id === id)!.before = [...new Set(froms)];
        if (froms.length) for (const from of froms) for (const end of tails.get(from) ?? [from]) link(end, id, "deliver"); else link(under, id, kind);
        const again = owner.role === "lead" ? "팀장이 다시 맡김" : "다시 맡김"; if (review) for (const one of fixed) link(id, local.get(one.item)!, "revise", again);
        // 검토가 시작되기 전의 실패는 맡긴 쪽이 직접 보고 돌려보낸 것이다.
        if (held && row.state !== "failed" && row.fails.some(fail => !reviews.some(other => other.after.includes(row.item) && !!other.began && fail.at > other.began))) link(owner.id === top.id ? top.id : under, id, "revise", again);
      });
    });
    return ids;
  }

  const mine = world.docs.filter(doc => doc.agentId === top.id), plans = mine.filter(doc => doc.kind === "plan"), plan = plans.at(-1), report = mine.filter(doc => doc.kind === "report").at(-1);
  if (top.work || plan) {
    const over = !!report && !sentBack(report), rows = rowsOf(itemsOf(world, top), plan, over, kids(world, top.id)), asked = world.open.some(doc => doc.agentId === top.id && doc.kind === "question");
    const all = rows.length > 0 && rows.every(settled), end = all ? Math.max(...rows.map(row => time(row.ended))) : 0;
    // 계획을 내고, 승인받아 모두 맡기는 것까지가 이 노드다.
    const given = plan ? !!plan.answer && !sentBack(plan) && rows.every(row => row.state !== "planned") : top.work!.state === "reported" || all;
    const say: Say = pendingOf(top) ?? (asked ? { status: "running", activity: replying, still: true, warn: true } : undefined) ?? (given ? { status: "complete" } : undefined) ?? brokenOf(eye, top) ?? (plan && !plan.answer ? { status: "running", activity: asking, still: true } : undefined) ?? restingOf(eye, top) ?? stalledOf(eye, top) ?? { status: "running", activity: top.work?.line };
    nodes.push({ id: top.id, kind: "lead", role: top.role ? roleName[top.role] : "목표", title: top.work?.title ?? plan?.input.title ?? top.title, ...say, model: top.model, agentId: top.id, group: top.id, began: top.startedAt, ended: end || Math.max(0, ...rows.map(row => Math.max(time(row.began), time(row.ended)))), slice: [0, end || Infinity] });
    if (plan) {
      nodes.push({ id: "plan", kind: "userDecision", paper: "plan", role: "사용자", title: `계획서 ${plan.version}판 승인`, status: plan.answer ? "complete" : "waiting", choice: chosen(plan), ...(plan.said ? { activity: "대화에서 답함" } : {}), agentId: top.id, group: "plan" });
      link(top.id, "plan", "requestConfirm"); if (plans.length > 1 || sentBack(plan)) link("plan", top.id, "revise");
    }
    grow(top, rows, plan ? "plan" : top.id, plan ? "confirmed" : "forward");
    for (const run of links) run();
    if (plan || report) {
      nodes.push({ id: "check", kind: "judgment", role: roleName[top.role ?? "lead"], title: "합친 상태에서 재확인", status: over ? "complete" : all ? "running" : "waiting", model: top.model, agentId: top.id, group: "tail", ...(end ? { began: end } : {}), ...(over ? { ended: time(report!.at) } : {}), slice: [end, Infinity] },
        { id: "report", kind: "userDecision", paper: "report", role: "사용자", title: "보고서 확인", status: over && report!.answer ? "complete" : "waiting", choice: over ? chosen(report) : undefined, ...(report?.said ? { activity: "대화에서 답함" } : {}), agentId: top.id, group: "tail" });
      const ends = lastOf(rows).flatMap(row => tails.get(places.get(row.item)!) ?? []); for (const id of ends.length ? ends : [plan ? "plan" : top.id]) link(id, "check", "deliver");
      link("check", "report", "requestConfirm"); if (sentBack(report)) link("report", "check", "revise");
    }
  } else nodes.push({ id: top.id, kind: "lead", role: top.role ? roleName[top.role] : "목표", title: top.title, ...plainOf(eye, top), model: top.model, agentId: top.id, group: top.id, slice: [0, Infinity] });

  // 목록에 없는 대화. 번호 없이 부른 것이거나, 기록을 남기지 않는 대화다.
  const called = (agent: Agent) => {
    if (drawn.has(agent.id)) return; const parent = world.by[agent.parent ?? ""]; if (parent) called(parent); // 부른 쪽을 먼저 그려야 그 아래에 이어진다
    if (drawn.has(agent.id)) return;
    const from = drawn.get(agent.parent ?? "") ?? top.id;
    const id = reserve(agent.id, `${from}/${agent.id}`); drawn.set(agent.id, id);
    nodes.push({ id, kind: "work", role: agent.role ? roleName[agent.role] : "에이전트", title: agent.title, ...plainOf(eye, agent), model: agent.model, agentId: agent.id, under: from, group: id, slice: [0, Infinity] });
    link(from, id, "spawned");
  };
  world.agents.forEach(called);
  // 멈추라고 하신 업무는 맨 위 대화에만 적혀 있다. 그 아래의 돌던 일도 모두 함께 멈춘 것이다.
  if (world.by[rootOf(world, top.id)]?.work?.state === "stopped") { const live = nodes.filter(node => node.status === "running"); for (const node of live.length ? live : nodes.slice(0, 1)) Object.assign(node, { status: "running", word: "멈춤", still: true, warn: undefined, activity: undefined }); }
  // 끝난 일에는 쓴 모델과 걸린 시간을 남긴다.
  for (const node of nodes) { const spent = spentOf(node); if (node.status === "complete" && node.kind !== "userDecision" && spent) node.activity = [node.model && modelName(node.model), lasted(spent)].filter(Boolean).join(" · "); }
  return { nodes, edges };
}

/** 지금 일이 흐르는 선: 맡은 대화가 실제로 일하고 있는 노드로 들어가는 선. 보고했거나 답을 기다리는 노드는 뺀다. */
export function flowing({ nodes, edges }: Graph): ReadonlySet<string> {
  const by = new Map(nodes.map(node => [node.id, node])), live = (id: string) => { const node = by.get(id); return node?.status === "running" && !node.still; };
  // 검토한 쪽이 끝났는데 받는 쪽이 다시 일하면 고치는 중이다. 그때는 처음 맡긴 선이 아니라 "고칠 것" 선이 움직인다.
  // 맡긴 쪽이 돌려보낸 선은 맡긴 쪽이 도는 동안에도 움직인다. 그 뒤에 검토자도 돌려보냈으면 검토자의 선만 움직인다.
  const given = (edge: Edge) => !!by.get(edge.to)?.ownerId && by.get(edge.from)?.agentId === by.get(edge.to)!.ownerId, reviewed = new Set(edges.filter(edge => edge.kind === "revise" && !given(edge)).map(edge => edge.to));
  const fixing = (edge: Edge) => edge.kind === "revise" && live(edge.to) && (given(edge) ? !reviewed.has(edge.to) : by.get(edge.from)?.kind === "work" && !live(edge.from)), again = new Set(edges.filter(fixing).map(edge => edge.to));
  return new Set(edges.filter(edge => edge.kind === "revise" ? fixing(edge) : live(edge.to) && !again.has(edge.to)).map(edge => edge.id));
}
/** 앞일이 끝나 사용자의 답만 남은 자리 */
export function awaiting({ nodes, edges }: Graph): ReadonlySet<string> {
  const by = new Map(nodes.map(node => [node.id, node.status]));
  return new Set(nodes.filter(node => { const before = edges.filter(edge => edge.to === node.id && edge.kind !== "revise"); return node.kind === "userDecision" && node.status === "waiting" && before.length > 0 && before.every(edge => ["complete", "skipped"].includes(by.get(edge.from)!)); }).map(node => node.id));
}
/** 그 대화가 지금 맡은 노드. 맨 위 대화는 전체를 보이므로 없다. */
export const nodeFor = (graph: Graph, agentId: string): string | null => { const mine = graph.nodes.filter(node => node.agentId === agentId && node.kind === "work" && node.ownerId !== agentId); return (mine.find(node => node.status === "running") ?? mine.at(-1))?.id ?? null; };
