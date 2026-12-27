// 노드에 적는 상태 낱말. 위에서부터 먼저 맞는 것을 쓴다(표는 docs/plugins/graph.md).
import { busy, kids, type Agent, type World } from "./record";
import type { Node, Status } from "./shape";

/** 아무도 움직이지 않은 지 이만큼 지나면 멈춘 것으로 본다. */
export const STALL = 10 * 60_000;
/** broken: Paseo가 오류라고 한 대화 */
export interface Eye { world: World; now: number; broken: ReadonlySet<string> }
export type Say = Pick<Node, "status" | "activity" | "still" | "warn">;

export const checking = "보고함 · 확인 중", asking = "승인 기다림", replying = "답을 기다림";
/** Paseo가 사용자를 기다리는 대화. 질문과 계획은 답이고, 나머지는 권한이다. */
export const pendingOf = (agent?: Agent): Say | undefined => agent?.pending.length ? { status: "running", activity: agent.pending.some(one => one.kind === "question" || one.kind === "plan") ? replying : "권한 대기", still: true, warn: true } : undefined;
export const brokenOf = (eye: Eye, agent?: Agent): Say | undefined => agent && eye.broken.has(agent.id) ? { status: "failed", activity: "오류" } : undefined;
const moved = (world: World, agent: Agent): number => Math.max(agent.updatedAt, ...kids(world, agent.id).map(child => moved(world, child)));
export const stalledOf = (eye: Eye, agent?: Agent): Say | undefined => agent && !busy(eye.world, agent.id) && eye.now - moved(eye.world, agent) >= STALL ? { status: "running", activity: "멈춤 · 보고 없음", still: true, warn: true } : undefined;

/** 역할 없는 대화가 남은 단계를 두고 쉰다. 보고할 곳이 없으니 다음 차례는 사용자다. */
export const restingOf = (eye: Eye, agent?: Agent): Say | undefined => agent && !agent.role && !busy(eye.world, agent.id) ? { status: "running", activity: replying, still: true } : undefined;

/** 맡은 일이 아직 끝나지 않았을 때의 낱말. mine: 이 대화의 ez.work가 지금 이 일을 말하고 있는가 */
export function doingOf(eye: Eye, agent: Agent | undefined, mine: boolean): Say {
  const reported = mine && agent?.work?.state === "reported";
  return pendingOf(agent) ?? brokenOf(eye, agent) ?? (agent?.archived && !reported ? { status: "failed", activity: "닫힘" } : undefined)
    ?? (reported ? { status: "running", activity: checking, still: true } : undefined) ?? restingOf(eye, agent) ?? stalledOf(eye, agent) ?? { status: "running", activity: mine ? agent?.work?.line : undefined };
}
/** 기록이 없는 대화. 부른 대화가 돌면 그 위도 도는 것으로 본다. */
export function plainOf(eye: Eye, agent: Agent): Say {
  const called = kids(eye.world, agent.id).length, status: Status = busy(eye.world, agent.id) ? "running" : "complete";
  return pendingOf(agent) ?? brokenOf(eye, agent) ?? { status, activity: agent.work?.line || (called ? `부른 대화 ${called}` : undefined), ...(status === "running" && !agent.running ? { still: true } : {}) };
}
