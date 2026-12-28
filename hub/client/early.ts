import { workSchema } from "../shared/record";

/** 계획을 적은 뒤 누군가에게 일을 맡긴 대화에만 미리 연다. */
export function hasDelegatedWork(value: unknown): boolean {
  const work = workSchema.safeParse(value);
  return work.success && (work.data.state === "doing" || work.data.state === "waiting") &&
    work.data.items.some(item => !!item.agentId);
}

// 대화가 다시 그려져도 이미 열었던 탭은 사용자가 닫은 대로 둔다.
const session = globalThis as typeof globalThis & { __ezHubOpenedGraphs?: Set<string> };
const opened = session.__ezHubOpenedGraphs ??= new Set<string>();
export function openGraphEarly(key: string, ready: boolean, available: boolean, open: () => void) {
  if (!ready || !available || opened.has(key)) return;
  open();
  opened.add(key);
}
