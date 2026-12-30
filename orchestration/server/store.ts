// 대화의 기록을 읽고 고치는 한 곳. 도구 호출과 훅이 겹쳐도 한 대화의 기록은 하나씩 차례로 고친다.
import type { PluginHookContext } from "@getpaseo/plugin/server";

export type Paseo = PluginHookContext["paseo"];
export type Meta = Record<string, any>;
export interface Snapshot { id: string; title?: string | null; labels?: Record<string, string> | null; metadata?: Meta | null; workspaceId?: string | null; cwd: string; provider: string; model?: string | null; lastUserMessageAt?: string | null; archivedAt?: string | null; updatedAt?: string | null; status: string; activeTurn?: { turnId: string } | null }
const queues = new Map<string, Promise<unknown>>();

export const readAgent = async (paseo: Paseo, id: string) => ((await paseo.agents.ref(id).refresh())?.agent ?? null) as Snapshot | null;
/** 여는 훅에서 쓰는 적기. 새 대화는 아직 등록되기 전이라 "Agent not found"가 날 수 있어, 등록될 때까지 다시 해 본다. 훅에서는 기다리지 않는다. */
export async function settle(write: () => Promise<unknown>) {
  for (let left = 100; ; left--) try { return await write(); } catch (error) { if (!left || !/not found/i.test(String(error))) throw error; await new Promise(done => setTimeout(done, 100)); }
}
/** make가 돌려준 칸만 덮어쓴다. undefined를 돌려주면 아무것도 쓰지 않는다. */
export function change<T>(paseo: Paseo, id: string, make: (meta: Meta, agent: Snapshot) => { patch?: Meta; out: T } | Promise<{ patch?: Meta; out: T }>): Promise<T> {
  const run = async () => {
    const agent = await readAgent(paseo, id); if (!agent) throw new Error(`대화를 찾지 못했습니다: ${id}`);
    const { patch, out } = await make(agent.metadata ?? {}, agent);
    if (patch) await paseo.agents.ref(id).setMetadata(patch);
    return out;
  };
  const next = (queues.get(id) ?? Promise.resolve()).then(run, run), kept = next.catch(() => {});
  queues.set(id, kept); void kept.then(() => { if (queues.get(id) === kept) queues.delete(id); });
  return next;
}
