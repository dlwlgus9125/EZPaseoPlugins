// 한 업무의 보관된 대화. Paseo의 목록에서는 빠지지만, 끝난 일을 보관해도 누가 누구에게 맡겼는지는 남아야 한다.
import { usePaseo } from "@getpaseo/plugin/client";
import { useEffect, useMemo, useRef, useState } from "react";
import { rootOf, team, worldOf, type Entry, type World } from "../shared/record";
import { findPast, PARENT } from "../shared/past";

/** 살아 있는 대화에, 이 업무에서 빠진 대화를 더한다. done: 보관된 것까지 다 찾아보았는가 */
export function usePast(world: World | null, agentId: string): { world: World | null; done: boolean } {
  const paseo = usePaseo(), kept = useRef<World>(worldOf([])), [found, setFound] = useState<{ of: string } | null>(null), ready = !!world, now = useRef(world); now.current = world;
  useEffect(() => {
    if (!ready) return; let alive = true; const entries = new Map<string, Entry>();
    void (async () => {
      let root = agentId; // 부모를 따라 맨 위까지 올라간 뒤, 거기서부터 불린 대화를 찾는다.
      for (let id: string | undefined = agentId; id && alive;) { const one = await paseo.agents.ref(id).refresh() as Entry | null; if (!one) break; entries.set(root = id, one); id = one.agent.labels?.[PARENT]; }
      const find = async (label: string, value: string) => {
        const ids: string[] = []; let cursor: string | undefined;
        do {
          const page = await paseo.agents.list({ filter: { includeArchived: true, labels: { [label]: value } }, page: { limit: 200, ...(cursor ? { cursor } : {}) } });
          for (const entry of page.entries as Entry[]) { entries.set(entry.agent.id, entry); ids.push(entry.agent.id); }
          cursor = page.pageInfo?.hasMore ? page.pageInfo.nextCursor ?? undefined : undefined;
        } while (cursor && alive);
        return ids;
      };
      await findPast(root, worldOf([...entries.values()]).by[root] ?? now.current?.by[root], find, () => alive);
    })().catch(error => console.warn("보관된 대화", error)).finally(() => { if (alive) { kept.current = join(worldOf([...entries.values()]), kept.current); setFound({ of: agentId }); } });
    return () => { alive = false; };
  }, [paseo, agentId, ready]);
  return { done: found?.of === agentId, world: useMemo(() => { if (!world) return null; const all = join(world, kept.current), root = rootOf(all, agentId); if (all.by[root]) kept.current = join(team(all, root), kept.current); return all; }, [world, found, agentId]) };
}
/** 앞의 것이 새것이다. 앞에 없는 대화는 보관된 것으로 본다. 부모가 보관되면 앞의 것은 맨 위 대화로 나오므로 알던 부모를 다시 잇는다. */
function join(fresh: World, old: World): World {
  const gone = old.agents.filter(agent => !fresh.by[agent.id]); if (!gone.length) return fresh;
  const agents = [...fresh.agents.map(agent => agent.parent || !old.by[agent.id]?.parent ? agent : { ...agent, parent: old.by[agent.id]!.parent }), ...gone.map(agent => ({ ...agent, archived: true, running: false, pending: [] }))].sort((a, b) => a.startedAt - b.startedAt);
  return { ...fresh, agents, by: Object.fromEntries(agents.map(agent => [agent.id, agent])), docs: [...fresh.docs, ...old.docs.filter(doc => !fresh.by[doc.agentId])] };
}
