// 복사본. 원본은 plugins/kit/use-world.ts. 고칠 때는 원본을 고치고 node plugins/sync.mjs
// 대화 목록을 받아 World로. 플러그인 하나에 구독은 하나만 열고 여러 화면이 나눠 쓴다.
import { useEffect, useState } from "react";
import { usePaseo, type PluginClientContext } from "@getpaseo/plugin/client";
import { worldOf, type Entry, type World } from "../../shared/record";

type Paseo = PluginClientContext["paseo"];
interface Feed { world: World | null; failed: string | null; entries: Map<string, Entry>; listeners: Set<() => void>; /** 보관된 대화까지 불러온 업무 */ runs: Set<string>; stop?(): void }
const feeds = new WeakMap<object, Feed>();
const PAGE = 100;

function open(paseo: Paseo, feed: Feed) {
  let alive = true, timer: ReturnType<typeof setTimeout> | undefined, held: { release?(): void } | undefined;
  const tell = () => { if (timer || !alive) return; timer = setTimeout(() => { timer = undefined; feed.world = worldOf([...feed.entries.values()]); feed.listeners.forEach(run => run()); }, 30); };
  const off = paseo.agents.subscribe((update: any) => {
    if (update.kind === "remove") feed.entries.delete(update.agentId); else if (update.agent) feed.entries.set(update.agent.id, { agent: update.agent, project: update.project ?? feed.entries.get(update.agent.id)?.project });
    if (feed.world) tell();
  });
  void (async () => {
    // 보관된 대화는 천 개가 넘기도 해서 읽지 않는다. 한 업무의 보관된 대화는 useWorld(run)이 따로 부른다.
    const seen = new Map<string, Entry>(); let cursor: string | undefined;
    do {
      const page: any = await paseo.agents.list({ page: { limit: PAGE, ...(cursor ? { cursor } : {}) }, ...(cursor ? {} : { subscribe: {} }) } as any);
      if (page.subscription) held = page.subscription; if (!alive) { held?.release?.(); return; } // 읽는 사이에 화면을 떠났다
      for (const entry of page.entries) seen.set(entry.agent.id, entry);
      cursor = page.pageInfo?.hasMore ? page.pageInfo.nextCursor ?? undefined : undefined;
    } while (cursor && alive);
    // 읽는 사이에 온 갱신이 더 새것이다.
    for (const [id, entry] of seen) { const newer = feed.entries.get(id); if (!newer || Date.parse(newer.agent.updatedAt) < Date.parse(entry.agent.updatedAt)) feed.entries.set(id, entry); else if (!newer.project) newer.project = entry.project; }
    feed.failed = null; feed.world = worldOf([...feed.entries.values()]); feed.listeners.forEach(run => run());
  })().catch(error => { feed.failed = String(error?.message ?? error); feed.listeners.forEach(run => run()); });
  return () => { alive = false; clearTimeout(timer); off(); held?.release?.(); };
}

/** 업무 하나의 보관된 대화까지 불러온다. 맡긴 대화를 보관해도 그 업무의 기록은 남아야 한다. */
async function past(paseo: Paseo, feed: Feed, run: string) {
  if (feed.runs.has(run)) return; feed.runs.add(run);
  const page: any = await paseo.agents.list({ filter: { includeArchived: true, labels: { "ez.run": run } }, page: { limit: 200 } } as any);
  for (const entry of page.entries) if (!feed.entries.has(entry.agent.id)) feed.entries.set(entry.agent.id, entry);
  feed.world = worldOf([...feed.entries.values()]); feed.listeners.forEach(run => run());
}

/** 아직 읽는 중이면 world가 null이다. run을 주면 그 업무의 보관된 대화도 함께 온다. */
export function useWorld(run?: string | null): { world: World | null; failed: string | null } {
  const paseo = usePaseo(), [, redraw] = useState(0);
  let feed = feeds.get(paseo as object); if (!feed) feeds.set(paseo as object, feed = { world: null, failed: null, entries: new Map(), listeners: new Set(), runs: new Set() });
  const mine = feed;
  useEffect(() => {
    const run = () => redraw(n => n + 1); mine.listeners.add(run); if (!mine.stop) mine.stop = open(paseo, mine); else if (mine.world) run();
    return () => { mine.listeners.delete(run); if (!mine.listeners.size) { mine.stop?.(); mine.stop = undefined; mine.world = null; mine.entries.clear(); mine.runs.clear(); } };
  }, [paseo, mine]);
  const ready = !!feed.world;
  useEffect(() => { if (run && ready) void past(paseo, mine, run).catch(error => { mine.runs.delete(run); console.warn("보관된 대화", error); }); }, [paseo, mine, run, ready]);
  return { world: feed.world, failed: feed.failed };
}
