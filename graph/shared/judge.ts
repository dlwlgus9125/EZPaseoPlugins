// 노드에 적는 상태 낱말. 위에서부터 먼저 맞는 것을 쓴다(표는 docs/plugins/graph.md).
import { busy, kids, type Agent, type World } from "./record";
import type { Node, Status } from "./shape";

/** 아무도 움직이지 않은 지 이만큼 지나면 멈춘 것으로 본다. */
export const STALL = 10 * 60_000;
/** 도는 대화가 이만큼 소식이 없으면 알린다. 명령 하나가 오래 걸리는 동안에도 소식이 없으므로 멈춤보다 길게 잡는다. */
export const QUIET = 30 * 60_000;
/** broken: Paseo가 오류라고 한 대화. silent: 도는데 소식이 없는 것을 Paseo에 다시 물어 확인한 대화와, 마지막으로 움직인 때 */
export interface Eye { world: World; now: number; broken: ReadonlySet<string>; silent?: ReadonlyMap<string, number> }
export type Say = Pick<Node, "status" | "activity" | "still" | "warn" | "word">;

export const checking = "보고함 · 확인 중", asking = "승인 기다림", replying = "답을 기다림";
/** Paseo가 사용자를 기다리는 대화. 질문과 계획은 답이고, 나머지는 권한이다. */
export const pendingOf = (agent?: Agent): Say | undefined => agent?.pending.length ? { status: "running", activity: agent.pending.some(one => one.kind === "question" || one.kind === "plan") ? replying : "권한 대기", still: true, warn: true } : undefined;
export const brokenOf = (eye: Eye, agent?: Agent): Say | undefined => agent && eye.broken.has(agent.id) ? { status: "failed", activity: "오류" } : undefined;
const moved = (world: World, agent: Agent): number => Math.max(agent.updatedAt, ...kids(world, agent.id).map(child => moved(world, child)));
export const stalledOf = (eye: Eye, agent?: Agent): Say | undefined => agent && !busy(eye.world, agent.id) && eye.now - moved(eye.world, agent) >= STALL ? { status: "running", activity: "멈춤 · 보고 없음", still: true, warn: true } : undefined;

/** 도는 대화가 마지막으로 움직인 때. 오래돼 보여도 다시 물어 확인하기 전에는 지금 움직인 것으로 본다. 부른 대화가 움직이면 함께 움직인 것이다. */
const heard = (eye: Eye, agent: Agent): number => { const said = eye.silent?.get(agent.id) ?? 0; return Math.max(!agent.running || eye.now - agent.updatedAt < QUIET || said >= agent.updatedAt ? Math.max(agent.updatedAt, said) : eye.now, ...kids(eye.world, agent.id).map(child => heard(eye, child))); };
const since = (ms: number) => { const hours = Math.floor(ms / 3_600_000); return hours < 1 ? `${Math.floor(ms / 60_000)}분째` : hours < 24 ? `${hours}시간째` : `${Math.floor(hours / 24)}일째`; };
/** Paseo는 돌고 있다는데 오래 소식이 없는 대화. 먹통인지 긴 명령을 돌리는 중인지는 알 수 없어, 실행 중으로 두고 빛만 끈다. */
export const quietOf = (eye: Eye, agent?: Agent): Say | undefined => { const quiet = agent?.running ? eye.now - heard(eye, agent) : 0; return quiet >= QUIET ? { status: "running", word: "실행 중", activity: `${since(quiet)} 소식 없음`, still: true, warn: true } : undefined; };
/** 맡은 대화는 끝났거나 멈췄는데, 맡긴 쪽이 합격으로 적지 않았다. 끝난 일인지 알 수 없으므로 완료로 세지 않는다. */
export const unproven: Say = { status: "running", word: "확인 기록 없음", still: true };

/** 역할 없는 대화가 남은 단계를 두고 쉰다. 보고할 곳이 없으니 다음 차례는 사용자다. */
export const restingOf = (eye: Eye, agent?: Agent): Say | undefined => agent && !agent.role && !busy(eye.world, agent.id) ? { status: "running", activity: replying, still: true } : undefined;

/** 맡은 일이 아직 끝나지 않았을 때의 낱말. mine: 이 대화의 ez.work가 지금 이 일을 말하고 있는가 */
export function doingOf(eye: Eye, agent: Agent | undefined, mine: boolean): Say {
  const reported = mine && agent?.work?.state === "reported";
  return pendingOf(agent) ?? brokenOf(eye, agent) ?? (agent?.archived && !reported ? { status: "failed", activity: "닫힘" } : undefined)
    ?? (reported ? { status: "running", activity: checking, still: true } : undefined) ?? restingOf(eye, agent) ?? stalledOf(eye, agent) ?? quietOf(eye, agent) ?? { status: "running", activity: mine ? agent?.work?.line : undefined, ...(agent?.running ? {} : { still: true }) };
}
/** 기록이 없는 대화. 부른 대화가 돌면 그 위도 도는 것으로 본다. */
export function plainOf(eye: Eye, agent: Agent): Say {
  const status: Status = busy(eye.world, agent.id) ? "running" : "complete";
  return pendingOf(agent) ?? brokenOf(eye, agent) ?? quietOf(eye, agent) ?? { status, activity: agent.work?.line, ...(status === "running" && !agent.running ? { still: true } : {}) };
}
