// 이미 열린 대화에서 바꾼 특성을 붙인다. 글은 여는 때에만 붙으므로 쉬는 대화를 다시 연다. 답하는 중에 다시 열면 그 답이 끊기므로 끝난 뒤에 한다.
import { pending } from "../shared/state";
import { written, type Paseo } from "./open";

const queue = new Map<string, Promise<void>>();
/** 쉬고 있고, 고른 것이 아직 붙지 않았다. */
async function ready(paseo: Paseo, id: string) {
  const agent = (await paseo.agents.ref(id).refresh())?.agent;
  return !!agent && !agent.archivedAt && !agent.background && agent.status !== "running" && agent.status !== "initializing" && pending(agent.metadata ?? {}, agent.labels ?? {});
}
/** 한 대화는 하나씩 차례로. 답하는 중이면 그만둔다. 그 답변이 끝나면 agent.turn.after가 다시 부른다. */
export function reopen(paseo: Paseo, id: string): Promise<void> {
  const next = (queue.get(id) ?? Promise.resolve()).then(async () => {
    await written(id); if (!await ready(paseo, id)) return;
    // 줄 서 있던 글이나 방금 보낸 글로 답변이 막 시작될 수 있어, 잠깐 뒤 다시 열기 직전에 한 번 더 읽는다.
    await new Promise(done => setTimeout(done, 150)); if (!await ready(paseo, id)) return;
    await paseo.agents.ref(id).reload(); await written(id);
  }).catch(error => console.error("[특성을 붙이려고 다시 열기]", error)).finally(() => { if (queue.get(id) === next) queue.delete(id); });
  queue.set(id, next); return next;
}
/** 방금 "적용"을 누른 대화 하나를 표로 찾아 다시 연다. */
export async function reopenPicked(paseo: Paseo, pick: string) {
  for (let cursor: string | undefined, more = true; more;) {
    const page = await paseo.agents.list({ filter: { includeBackground: true }, page: { limit: 200, ...(cursor ? { cursor } : {}) } }), hit = page.entries.find(({ agent }) => agent.metadata?.["ez.traits.pick"] === pick);
    if (hit) { void reopen(paseo, hit.agent.id); return; }
    cursor = page.pageInfo?.nextCursor ?? undefined; more = !!page.pageInfo?.hasMore && !!cursor;
  }
}
