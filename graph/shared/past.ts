// 보관된 대화를 찾을 때 쓸 라벨과 순서.
import type { Agent } from "./record";

export const PARENT = "paseo.parent-agent-id";
export async function findPast(root: string, top: Pick<Agent, "role" | "run"> | undefined, find: (label: string, value: string) => Promise<string[]>, alive: () => boolean) {
  if (top?.run) { await find("ez.run", top.run); if (top.role) return; }
  const seen = new Set([root]);
  for (let ids = [root]; ids.length && alive();) ids = (await Promise.all(ids.map(id => find(PARENT, id)))).flat().filter(id => !seen.has(id) && seen.add(id));
}
