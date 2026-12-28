// 도는데 오래 소식이 없는 대화를 찾는다. Paseo는 일하는 동안 움직인 때를 앱에 매번 보내지는 않는다(사용량을 알리지 않는 에이전트는 답이 끝날 때까지 그대로다).
// 그래서 오래돼 보이는 대화는 1분에 한 번 다시 물어, 정말 소식이 없는 것만 센다.
import { usePaseo } from "@getpaseo/plugin/client";
import { useEffect, useState } from "react";
import { QUIET } from "../shared/judge";
import type { Entry, World } from "../shared/record";

/** 대화의 번호 → Paseo가 답한, 마지막으로 움직인 때 */
export function useSilent(world: World | undefined, now: number): ReadonlyMap<string, number> {
  const paseo = usePaseo(), [silent, setSilent] = useState<ReadonlyMap<string, number>>(new Map()), old = world?.agents.filter(agent => agent.running && now - agent.updatedAt >= QUIET).map(agent => agent.id).join() ?? "";
  useEffect(() => {
    if (!old) return; let alive = true;
    void Promise.all(old.split(",").map(async (id): Promise<[string, number]> => [id, Date.parse((await paseo.agents.ref(id).refresh() as Entry | null)?.agent.updatedAt ?? "")]))
      .then(rows => { if (alive) setSilent(new Map(rows.filter(([, at]) => now - at >= QUIET))); }).catch(error => console.warn("소식 없는 대화", error));
    return () => { alive = false; };
  }, [paseo, old, now]);
  return silent;
}
