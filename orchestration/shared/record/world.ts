// 복사본. 원본은 plugins/record/world.ts. 고칠 때는 원본을 고치고 node plugins/sync.mjs
// Paseo의 대화 목록을 화면이 읽는 모습(World)으로 바꾼다. 기록이 없거나 깨진 칸은 없는 것으로 본다.
import { answerKey, answerSchema, dispatchAnswerKey, dispatchAnswerSchema, dispatchedPlanKey, docSchema, each, fromSchema, guideSchema, ROLES, traitsOnSchema, workSchema, type Answer, type Guide, type Role, type StoredDoc, type Work, type WorkItem } from "./shape";

/** agents.list의 한 줄에서 쓰는 칸만 */
export interface Entry {
  agent: {
    id: string; title?: string | null; provider: string; model?: string | null; thinkingOptionId?: string | null; effectiveThinkingOptionId?: string | null; status: string; cwd: string; workspaceId?: string | null; background?: boolean;
    createdAt: string; updatedAt: string; lastUserMessageAt?: string | null; archivedAt?: string | null;
    labels?: Record<string, string> | null; metadata?: Record<string, unknown> | null; pendingPermissions?: Pending[] | null; requiresAttention?: boolean; attentionReason?: string | null;
  };
  project?: { projectKey?: string; projectName?: string } | null;
}
export interface Pending { id: string; kind: string; name?: string; title?: string; description?: string; input?: Record<string, unknown>; detail?: unknown }

export interface Agent {
  id: string; title: string; provider: string; model: string; /** 고른 노력도의 id. 고르지 않았거나 없는 모델이면 비어 있다 */ effort: string; cwd: string; workspaceId: string | null; project: string; projectKey: string;
  parent: string | null; role: Role | null; run: string | null; item: string | null; from: { agentId: string; doc: string } | null;
  running: boolean; archived: boolean; startedAt: number; updatedAt: number; lastUserAt: number;
  work?: Work; guides: Guide[]; traits: string[]; traitsOn?: { names: string[]; about?: string[]; at: string; by?: string }; pending: Pending[];
  channel?: string;
  consultation?: boolean;
  /** 답이 끝났고 아직 열어 보지 않으셨다. Paseo가 적고 지운다 */ unread?: boolean;
}
export type Doc = StoredDoc & { agentId: string; answer?: Answer; answeredAt?: number; /** 단추가 아니라 대화에서 말로 답했거나 새 판이 나와 닫힘 */ said?: boolean; /** 비서가 넘긴 일은 확인이 두 번이다 */ turn?: "1/2" | "2/2" };
export interface World { t: number; agents: Agent[]; by: Record<string, Agent>; docs: Doc[]; open: Doc[] }

const PARENT = "paseo.parent-agent-id";
const one = <T,>(hit: { success: boolean; data?: T }) => hit.success ? hit.data : undefined;
const time = (value?: string | null) => value ? Date.parse(value) || 0 : 0;
export const CHIEF_CHANNEL = "chief";
export const CONSULTATION = "ez.consultation";
export const channelOf = (metadata?: Record<string, unknown> | null) => typeof metadata?.["ez.channel"] === "string" ? metadata["ez.channel"] : CHIEF_CHANNEL;

export function readAgent({ agent, project }: Entry): Agent {
  const labels = agent.labels ?? {}, meta = agent.metadata ?? {}, role = (meta["ez.role"] ?? labels["ez.role"]) as Role, work = one(workSchema.safeParse(meta["ez.work"]));
  const folder = agent.cwd.split(/[\\/]/).filter(Boolean).at(-1) ?? agent.cwd, traits = meta["ez.traits"];
  return {
    id: agent.id, title: agent.title || work?.title || "제목 없는 대화", provider: agent.provider.split("/")[0]!, model: agent.model ?? "", effort: agent.effectiveThinkingOptionId ?? agent.thinkingOptionId ?? "", cwd: agent.cwd, workspaceId: agent.workspaceId ?? null,
    project: project?.projectName ?? folder, projectKey: project?.projectKey ?? agent.cwd, parent: labels[PARENT] ?? null, role: ROLES.includes(role) ? role : null,
    run: (meta["ez.run"] as string) ?? labels["ez.run"] ?? work?.run ?? null, item: work?.item ?? labels["ez.item"] ?? null, from: one(fromSchema.safeParse(meta["ez.from"])) ?? null,
    running: !agent.archivedAt && (agent.status === "running" || agent.status === "initializing"), archived: !!agent.archivedAt, startedAt: time(agent.createdAt), updatedAt: time(agent.updatedAt), lastUserAt: time(agent.lastUserMessageAt),
    work, guides: Object.entries(meta).filter(([key]) => key.startsWith("ez.guide.")).flatMap(([, value]) => each(guideSchema, [value])),
    traits: Array.isArray(traits) ? traits.filter(id => typeof id === "string") : (labels["ez.traits"] ?? "").split(",").map(id => id.trim()).filter(Boolean),
    traitsOn: one(traitsOnSchema.safeParse(meta["ez.traits.on"])), pending: agent.pendingPermissions ?? [],
    ...(role === "secretary" || typeof meta["ez.channel"] === "string" ? { channel: channelOf(meta) } : {}),
    ...(typeof meta[CONSULTATION] === "string" ? { consultation: true } : {}),
    ...(agent.requiresAttention && agent.attentionReason === "finished" ? { unread: true } : {}),
  };
}

/** 한 대화의 문서와 그 답. 언제 답한 것으로 보는지는 여기 한 곳에만 있다(docs/structure.md 4절). */
export function readDocs(entry: Entry, agent = readAgent(entry)): Doc[] {
  const meta = entry.agent.metadata ?? {}, stored = each(docSchema, meta["ez.docs"]).filter(doc => doc.shown);
  return stored.map((doc, index): Doc => {
    const turn = doc.kind === "handoff" ? "1/2" as const : doc.kind === "plan" && agent.from && !meta[dispatchedPlanKey] ? "2/2" as const : undefined, base = { ...doc, agentId: agent.id, ...(turn ? { turn } : {}) };
    // 이미 연 제안은 그 뒤에 무엇을 눌렀든 넘긴 것이다.
    const proposal = doc.kind === "plan" && doc.dispatch;
    const given = proposal ? dispatchAnswerSchema.safeParse(meta[dispatchAnswerKey(doc.id)]).data?.answer : one(answerSchema.safeParse(meta[answerKey(doc.id)])), answer = !proposal && doc.opened && given?.choice !== "yes" ? { choice: "yes" as const, at: given?.at ?? doc.shown! } : given;
    if (answer) return { ...base, answer, answeredAt: time(answer.at), ...(answer.said ? { said: true } : {}) };
    // 계획서는 새 판이나 보고서로만 닫힌다. 그 뒤에 낸 질문의 답이 계획의 승인으로 읽히지 않게 한다.
    const later = stored.slice(index + 1), next = proposal ? later.find(other => other.kind === "plan" && other.dispatch && other.run === doc.run) : doc.kind === "handoff" ? later.find(other => other.kind === "handoff" && other.run === doc.run) : later.find(other => other.kind !== "handoff" && !(other.kind === "plan" && other.dispatch) && !(doc.kind === "plan" && other.kind === "question"));
    // 답이 적혀야 닫힌다. 그 사이 다른 이야기를 해도 그대로 남는다. 보고서만은 그 대화에서 이야기를 이어 가면 읽은 것으로 본다. 기다리는 일이 없기 때문이다.
    const said = doc.kind === "report" && agent.lastUserAt > time(doc.shown) ? agent.lastUserAt : 0;
    const at = next ? time(next.at) : said;
    return at ? { ...base, said: true, answer: { choice: "fix", at: new Date(at).toISOString() }, answeredAt: at } : base;
  });
}

/** 바뀌지 않은 대화는 다시 읽지 않는다. 대화가 수백 개여도 갱신 하나에 하나만 읽는다. */
const memo = new WeakMap<Entry, { agent: Agent; docs: Doc[] }>();
const read = (entry: Entry) => { let hit = memo.get(entry); if (!hit) { const agent = readAgent(entry); memo.set(entry, hit = { agent, docs: readDocs(entry, agent) }); } return hit; };

export function worldOf(entries: Entry[], t = Date.now()): World {
  const shown = entries.filter(entry => !entry.agent.background), agents = shown.map(entry => ({ ...read(entry).agent })).sort((a, b) => a.startedAt - b.startedAt || a.id.localeCompare(b.id)), by = Object.fromEntries(agents.map(agent => [agent.id, agent]));
  // 부모를 찾지 못하면 맨 위로 올리고, 서로 부모인 고리는 끊는다.
  for (const agent of agents) { const seen = new Set([agent.id]); let up = agent.parent; while (up && by[up] && !seen.has(up)) { seen.add(up); up = by[up]!.parent; } if (agent.parent && (!by[agent.parent] || up && seen.has(up))) agent.parent = null; }
  const docs = shown.filter(entry => !by[entry.agent.id]!.parent).flatMap(entry => read(entry).docs).sort((a, b) => time(a.shown) - time(b.shown));
  return { t, agents, by, docs, open: docs.filter(doc => !doc.answer && !by[doc.agentId]!.archived && by[doc.agentId]!.work?.state !== "stopped") }; // 멈춘 업무의 문서는 답을 기다리지 않는다
}

export const kids = (world: World, id: string) => world.agents.filter(agent => agent.parent === id);
export const rootOf = (world: World, id: string): string => { const parent = world.by[id]?.parent; return parent ? rootOf(world, parent) : id; };
/** 업무를 맡은 맨 위 대화. 비서와, 역할도 적은 단계도 없이 혼자인 대화는 뺀다. */
export const tops = (world: World) => world.agents.filter(agent => !agent.parent && agent.role !== "secretary" && (agent.role || agent.work || kids(world, agent.id).length));
/** 보고할 일이 남은 대화. 역할 없이 단계만 적은 대화는 보고서를 내지 않으므로 세지 않는다. */
export const owes = (agent: Agent) => !!agent.role && !!agent.work && agent.work.state !== "reported" && agent.work.state !== "stopped";
/** 한 업무만 남긴 세계. 그래프는 업무 하나를 그린다. */
export function team(world: World, root: string): World {
  const agents = world.agents.filter(agent => rootOf(world, agent.id) === root), mine = new Set(agents.map(agent => agent.id));
  return { t: world.t, agents, by: Object.fromEntries(agents.map(agent => [agent.id, agent])), docs: world.docs.filter(doc => mine.has(doc.agentId)), open: world.open.filter(doc => mine.has(doc.agentId)) };
}
/** 그 아래 누구라도 움직이면 도는 업무다. */
export const busy = (world: World, id: string): boolean => !!world.by[id]?.running || kids(world, id).some(agent => busy(world, agent.id));
/** 누가 맡았는지는 맡긴 쪽이 적은 번호가 먼저다. 적지 않았으면 그 번호의 대화 가운데 가장 나중 것이고, 대화가 있으면 시작한 일이다. */
export const itemsOf = (world: World, agent: Agent): WorkItem[] => (agent.work?.items ?? []).map(row => {
  const child = kids(world, agent.id).filter(other => other.item === row.item).at(-1), agentId = row.agentId && world.by[row.agentId] ? row.agentId : child?.id ?? row.agentId;
  return { ...row, ...(agentId ? { agentId } : {}), state: child && row.state === "planned" ? "doing" : row.state };
});
export const secretaryOf = (world: World, channel = CHIEF_CHANNEL) => world.agents.filter(agent => agent.role === "secretary" && (agent.channel ?? CHIEF_CHANNEL) === channel && !agent.consultation && !agent.parent && !agent.archived).sort((a, b) => Math.max(b.lastUserAt, b.startedAt) - Math.max(a.lastUserAt, a.startedAt))[0];
export const runTitle = (agent: Agent) => agent.work?.title ?? agent.title;
export const docName = { plan: "계획서", question: "질문", report: "보고서", handoff: "인계 제안" } as const;
export const docLabel = (doc: Doc) => [docName[doc.kind], doc.turn, doc.version > 1 || doc.kind === "plan" && !doc.turn ? `${doc.version}판` : null].filter(Boolean).join(" ");
const kst = new Intl.DateTimeFormat("ko-KR", { hour: "numeric", minute: "2-digit" });
export const clock = (at: number | string) => kst.format(typeof at === "string" ? Date.parse(at) : at);
