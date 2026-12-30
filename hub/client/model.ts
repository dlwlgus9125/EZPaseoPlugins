// 화면에 무엇을 보일지 정하는 곳. 그리지 않는다. 기록을 읽는 법은 shared/record에 있고 여기서는 줄의 순서와 이름만 만든다(docs/structure.md 4절).
import { busy, docName, itemsOf, kids, owes, roleName, rootOf, runTitle, secretaryOf, type Agent, type Doc, type Pending, type World } from "../shared/record";

export type RowKind = "permission" | "question" | "plan" | "handoff" | "report";
/** 답을 기다리는 한 줄 */
export interface Row { key: string; agentId: string; kind: RowKind; title: string; label: string; /** 권한 대기의 명령 */ command?: string; at: number; doc?: Doc; /** 문서가 아니라 Paseo가 묻는 것 */ paseo?: boolean }
export interface Running { key: string; agentId: string; title: string; label: string; stopped: boolean }

const MINUTE = 60_000, STOPPED = 10 * MINUTE, URGENT = 30 * MINUTE;
const rank: Record<RowKind, number> = { permission: 0, question: 1, plan: 2, handoff: 2, report: 3 };
export const kindName: Record<RowKind, string> = { ...docName, handoff: "인계 제안", permission: "권한" };
const text = (value: unknown) => typeof value === "string" && value.trim() ? value.trim() : undefined;
const join = (parts: (string | null | undefined)[]) => parts.filter(Boolean).join(" · ");
/** 비서의 자리는 업무 폴더가 아니므로 프로젝트 이름을 적지 않는다. */
const place = (agent: Agent) => [agent.role && roleName[agent.role], agent.role === "secretary" ? null : agent.project];

/** 무엇을 하려는지 적혀 오지 않으면 종류를 큰 글로 쓴다. */
function wants(pending: Pending): { title: string; command?: string } {
  const input = pending.input ?? {}, detail = (pending.detail ?? {}) as Record<string, unknown>, command = text(input.command) ?? text(detail.command), file = text(input.file_path) ?? text(detail.filePath), name = `${pending.name ?? ""} ${text(detail.type) ?? ""}`;
  const kind = command || /bash|shell/i.test(name) ? "명령 실행" : /edit|write|patch/i.test(name) ? "파일 고치기" : /read/i.test(name) ? "파일 읽기" : /fetch|search/i.test(name) ? "웹 찾기" : "도구 쓰기";
  return { title: text(pending.description) ?? kind, command: command ?? file ?? text(input.url) ?? (kind === "도구 쓰기" ? pending.name : undefined) };
}
function asked(world: World, agent: Agent): Row | null {
  const pending = agent.pending.find(one => one.kind !== "question" && one.kind !== "plan") ?? agent.pending.find(one => one.kind === "question") ?? agent.pending[0]; if (!pending || agent.archived) return null;
  const base = { key: `${agent.id}:${pending.id}`, agentId: agent.id, at: agent.updatedAt, paseo: true }, root = world.by[rootOf(world, agent.id)]!;
  if (pending.kind === "question") { const first = (pending.input?.questions as { question?: unknown }[] | undefined)?.[0]; return { ...base, kind: "question", title: text(first?.question) ?? text(pending.description) ?? "질문", label: join(["질문", ...place(agent)]) }; }
  if (pending.kind === "plan") return { ...base, kind: "plan", title: runTitle(root), label: join(["계획", ...place(agent)]) };
  return { ...base, kind: "permission", ...wants(pending), label: join(["권한 대기", agent.role === "secretary" ? roleName.secretary : agent.role ? `${runTitle(root)}의 ${roleName[agent.role]}` : runTitle(root)]) };
}

/** 답을 기다리는 것. 권한 대기 → 질문 → 계획서·인계 → 보고서, 같은 종류끼리는 오래 기다린 것이 위. 비서의 인계 제안을 빼면 대화 하나에 한 줄이다. */
export function waitingOf(world: World): Row[] {
  const rows = world.agents.flatMap(agent => asked(world, agent) ?? []);
  for (const doc of world.open) rows.push({ key: doc.agentId + ":" + doc.id, agentId: doc.agentId, kind: doc.kind, title: doc.input.title, at: Date.parse(doc.shown ?? doc.at), doc, label: join([docName[doc.kind] + (doc.turn ? ` ${doc.turn}` : ""), ...place(world.by[doc.agentId]!)]) });
  rows.sort((a, b) => rank[a.kind] - rank[b.kind] || a.at - b.at);
  const seen = new Set<string>();
  return rows.filter(row => { if (row.kind === "handoff" || row.doc?.kind === "plan" && row.doc.dispatch) return true; if (seen.has(row.agentId)) return false; seen.add(row.agentId); return true; });
}
/** 오래 막혀 있는 권한 대기. 지금 허브의 "긴급"과 같은 30분이다. */
export const urgent = (row: Row, now: number) => row.kind === "permission" && now - row.at > URGENT;

/** 사용자가 연 대화. 비서는 뺀다. */
const opened = (world: World) => world.agents.filter(agent => !agent.parent && !agent.archived && agent.role !== "secretary");
const team = (world: World, id: string): Agent[] => [world.by[id]!, ...kids(world, id).flatMap(agent => team(world, agent.id))];

/** 진행 중. 답을 기다리는 업무는 다시 쓰지 않고, 멈춘 것이 맨 위다. */
export function runningOf(world: World, waiting: readonly Row[], now: number): Running[] {
  const asking = new Set(waiting.map(row => rootOf(world, row.agentId)));
  return opened(world).flatMap((agent): Running[] => {
    const live = busy(world, agent.id); if (asking.has(agent.id) || !live && !owes(agent)) return [];
    const all = team(world, agent.id), stopped = !live && now - Math.max(...all.map(one => one.updatedAt)) >= STOPPED, title = runTitle(agent), line = agent.work?.line, below = all.length - 1;
    return [{ key: agent.id, agentId: agent.id, title, stopped, label: stopped ? "멈춤 · 보고 없음" : line && line !== title ? line : agent.work || agent.role ? "시작하는 중" : join([agent.project, below ? `맡긴 대화 ${below}개` : null]) }];
  }).sort((a, b) => +b.stopped - +a.stopped);
}

export interface Project { agent: Agent; name: string; title: string; /** 답을 기다리는 것 */ row?: Row; line: string; done: number; doing: number; all: number; talking: number }
/** 도는 업무나 답을 기다리는 업무가 있는 것만. 답을 기다리는 것이 위로 온다. */
export function projectsOf(world: World, waiting: readonly Row[]): Project[] {
  return opened(world).flatMap((agent): Project[] => {
    const row = waiting.find(one => rootOf(world, one.agentId) === agent.id), talking = team(world, agent.id).filter(one => one.running).length; if (!row && !talking) return [];
    const items = itemsOf(world, agent).filter(item => item.state !== "dropped"), plan = world.docs.findLast(doc => doc.agentId === agent.id && doc.kind === "plan"), steps = plan?.kind === "plan" ? plan.input.steps.length : 0;
    return [{ agent, name: agent.project, title: runTitle(agent), row, talking, line: agent.work?.line || (agent.work || agent.role ? "계획을 세우는 중" : `도는 대화 ${talking}개`), done: items.filter(item => item.state === "accepted").length, doing: items.filter(item => item.state === "doing").length, all: items.length || steps }];
  }).sort((a, b) => +!!b.row - +!!a.row);
}

export type RingKind = "connection-lost" | "connecting" | "no-secretary" | "attention" | "needs-check" | "working" | "idle";
export const ringWord: Record<RingKind, string> = { "connection-lost": "연결 끊김", connecting: "연결 중", "no-secretary": "비서 없음", attention: "답할 것", "needs-check": "점검 필요", working: "작업 중", idle: "대기" };
/** 링의 상태. 위에 적은 것이 먼저다. */
export function ringOf({ host, world, failed, noSecretary, waiting }: { host?: string; world: World | null; failed: boolean; noSecretary: boolean; waiting: number }): RingKind {
  if (host === "offline" || host === "error") return "connection-lost";
  if (host === "connecting" || !world && !failed) return "connecting";
  if (noSecretary) return "no-secretary";
  return waiting ? "attention" : failed ? "needs-check" : world!.agents.some(agent => agent.running) ? "working" : "idle";
}

/** 그 채널의 비서 대화. 가장 나중에 말한 것이 위다. */
export const secretariesOf = (world: World, channel: string) => world.agents.filter(agent => agent.role === "secretary" && agent.channel === channel && !agent.parent && !agent.archived).sort((a, b) => spoke(b) - spoke(a));
/** 허브에서 끝까지 본 답. Paseo는 대화가 화면에 새로 들어올 때만 읽음으로 적어, 보는 동안 온 답이 읽지 않은 채로 남는다. */
const seen = new Map<string, number>();
export const saw = (agent?: Agent) => { if (agent) agent.running ? seen.delete(agent.id) : seen.set(agent.id, agent.lastUserAt); };
/** 눌렀을 때 열리는 대화에 아직 보지 않으신 답이 있는 채널. 보고 있는 대화는 뺀다. */
export const unreadOf = (world: World, channels: readonly { id: string }[], shown: string | null) => new Set(channels.filter(({ id }) => { const last = secretaryOf(world, id); return !!last?.unread && last.id !== shown && seen.get(last.id) !== last.lastUserAt; }).map(({ id }) => id));
/** 머리줄에 다 들어가지 않으면 끝을 "더보기"에 내준다. 고른 채널은 그 안에 숨지 않는다. */
export function fitTabs<T extends { id: string }>(channels: readonly T[], widths: readonly number[], more: number, room: number, current: string): readonly T[] {
  if (widths.reduce((sum, one) => sum + one, 0) <= room) return channels;
  const wide = (one: T) => widths[channels.indexOf(one)]!, picked = channels.find(one => one.id === current), fit: T[] = []; let left = room - more;
  for (const one of channels) { if (wide(one) > left) break; fit.push(one); left -= wide(one); }
  if (picked && !fit.includes(picked)) { left -= wide(picked); while (fit.length && left < 0) left += wide(fit.pop()!); fit.push(picked); }
  return fit;
}
/** "더보기" 안에 새 답이 있는 채널이 있는가 */
export const unseen = (channels: readonly { id: string }[], shown: readonly { id: string }[], unread: ReadonlySet<string>) => channels.some(one => unread.has(one.id) && !shown.includes(one));
/** 메뉴의 어디인가. 뒤로 가기는 한 단계씩 돌아온다. */
export type Menu = { at: "past" } | { at: "all" } | { at: "manage" } | { at: "edit"; id: string } | { at: "old"; id: string };
export const menuBack = (menu: Menu): Menu | null => menu.at === "old" ? { at: "edit", id: menu.id } : menu.at === "edit" ? { at: "manage" } : menu.at === "manage" ? { at: "past" } : null;
export const spoke = (agent: Agent) => agent.lastUserAt || agent.startedAt;
const two = (value: number) => String(value).padStart(2, "0");
export const day = (at: number, now: number) => { const date = new Date(at).toDateString(); return date === new Date(now).toDateString() ? "오늘" : date === new Date(now - 24 * 60 * MINUTE).toDateString() ? "어제" : "이전 대화"; };
/** 오늘이면 시각만, 아니면 날짜까지 */
export const stamp = (at: number, now: number) => { const date = new Date(at), time = `${two(date.getHours())}:${two(date.getMinutes())}`; return day(at, now) === "오늘" ? time : `${date.getMonth() + 1}월 ${date.getDate()}일 ${time}`; };
export const lasted = (ms: number) => { const m = Math.max(1, Math.round(ms / MINUTE)); return m < 60 ? `${m}분째` : `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ""}째`; };
