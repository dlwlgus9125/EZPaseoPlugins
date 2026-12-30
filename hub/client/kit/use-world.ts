// 복사본. 원본은 plugins/kit/use-world.ts. 고칠 때는 원본을 고치고 node plugins/sync.mjs
// 대화 목록을 받아 World로. 플러그인 하나에 구독은 하나만 열고 여러 화면이 나눠 쓴다.
import { useCallback, useEffect, useState } from "react";
import { usePaseo, type PluginClientContext } from "@getpaseo/plugin/client";
import { worldOf, type Entry, type World } from "../../shared/record";

type Paseo = Pick<PluginClientContext["paseo"], "agents">;
// @getpaseo/client에서 바로 가져오면 플러그인만 받은 쪽에서 찾지 못해 설치가 안 된다.
type PaseoAgentListResult = Awaited<ReturnType<Paseo["agents"]["list"]>>;
type PaseoAgentUpdate = Parameters<Parameters<Paseo["agents"]["subscribe"]>[0]>[0];
interface Feed {
  world: World | null; failed: string | null;
  entries: Map<string, Entry>; archived: Map<string, Entry>;
  listeners: Set<() => void>; runs: Set<string>; stop?(): void;
}
const feeds = new WeakMap<object, Feed>();
const PAGE = 100;
const filter = { includeBackground: true };

function publish(feed: Feed, notify = true) {
  const entries = [...feed.entries.values(), ...[...feed.archived.entries()].flatMap(([id, entry]) => feed.entries.has(id) ? [] : [entry])];
  feed.world = worldOf(entries);
  if (notify) feed.listeners.forEach(run => run());
}

function apply(entries: Map<string, Entry>, update: PaseoAgentUpdate, previous?: Entry) {
  if (update.kind === "remove") entries.delete(update.agentId);
  else if (update.agent) {
    const before = entries.get(update.agent.id);
    if (!before || Date.parse(before.agent.updatedAt) <= Date.parse(update.agent.updatedAt)) {
      entries.set(update.agent.id, { agent: update.agent, project: update.project ?? before?.project ?? previous?.project });
    }
  }
}

// 목록을 다 읽기 전까지는 앞 목록을 보이고 갱신은 새 목록에 합친다.
function open(paseo: Paseo, feed: Feed) {
  let alive = true, timer: ReturnType<typeof setTimeout> | undefined, held: PaseoAgentListResult["subscription"];
  let unwatch: (() => void) | undefined, pending: Map<string, PaseoAgentUpdate> | null = new Map();
  const release = (subscription: typeof held) => void subscription?.release().catch(error => console.warn("대화 목록 구독 해제", error));
  const off = paseo.agents.subscribe(update => {
    if (pending) {
      pending.set(update.kind === "remove" ? update.agentId : update.agent.id, update);
      return;
    }
    apply(feed.entries, update);
    if (!timer) timer = setTimeout(() => { timer = undefined; publish(feed); }, 30);
  });
  function close() {
    alive = false; clearTimeout(timer); off(); unwatch?.(); release(held);
  }
  function fail(error: unknown, stopped = false) {
    if (!alive) return;
    feed.failed = error instanceof Error ? error.message : String(error);
    if (stopped || !feed.world) { close(); feed.stop = undefined; }
    feed.listeners.forEach(run => run());
  }
  async function read(first: PaseoAgentListResult, changes: Map<string, PaseoAgentUpdate>) {
    try {
      const seen = new Map<string, Entry>();
      let page = first;
      for (;;) {
        for (const entry of page.entries) seen.set(entry.agent.id, entry);
        const cursor = page.pageInfo?.hasMore ? page.pageInfo.nextCursor : undefined;
        if (!cursor) break;
        page = await paseo.agents.list({ filter, page: { limit: PAGE, cursor } });
        if (!alive || pending !== changes) return;
      }
      for (const [id, update] of changes) apply(seen, update, feed.entries.get(id));
      pending = null;
      feed.entries = seen; feed.failed = null; publish(feed);
    } catch (error) {
      if (!alive || pending !== changes) return;
      pending = null;
      if (feed.world) { for (const update of changes.values()) apply(feed.entries, update); publish(feed, false); }
      fail(error);
    }
  }
  void (async () => {
    const first = await paseo.agents.list({ filter, page: { limit: PAGE }, subscribe: {} });
    if (!alive) { release(first.subscription); return; }
    held = first.subscription;
    const initial = pending!;
    // SDK는 구독에 붙는 즉시 처음 쪽을 다시 알린다. 다음 스냅숏부터 다시 읽는다.
    let firstNotice = true;
    unwatch = held?.subscribe({
      snapshot(page) {
        const repeated = firstNotice && page.subscriptionId === first.subscriptionId && page.entries === first.entries;
        firstNotice = false;
        if (repeated) return;
        clearTimeout(timer); timer = undefined;
        void read(page, pending = new Map());
      },
      update() {}, // SDK가 agents.subscribe에도 전달한다.
      error: error => fail(error, true),
    });
    if (pending === initial) await read(first, initial);
  })().catch(error => fail(error, true));
  return close;
}

/** 업무 하나의 보관된 대화까지 불러온다. 맡긴 대화를 보관해도 그 업무의 기록은 남아야 한다. */
async function past(paseo: Paseo, feed: Feed, run: string) {
  const runs = feed.runs;
  if (runs.has(run)) return; runs.add(run);
  try {
    const page = await paseo.agents.list({ filter: { includeArchived: true, labels: { "ez.run": run } }, page: { limit: 200 } });
    if (feed.runs !== runs) return;
    for (const entry of page.entries) {
      if (entry.agent.archivedAt) feed.archived.set(entry.agent.id, entry);
      else if (!feed.entries.has(entry.agent.id)) feed.entries.set(entry.agent.id, entry);
    }
    if (feed.world) publish(feed);
  } catch (error) { runs.delete(run); throw error; }
}

const newFeed = (): Feed => ({ world: null, failed: null, entries: new Map(), archived: new Map(), listeners: new Set(), runs: new Set() });

function feedFor(paseo: Paseo) {
  let feed = feeds.get(paseo as object); if (!feed) feeds.set(paseo as object, feed = newFeed());
  return feed;
}

function observe(paseo: Paseo, feed: Feed, changed: () => void) {
  feed.listeners.add(changed);
  if (!feed.stop) feed.stop = open(paseo, feed); else changed();
  return () => {
    feed.listeners.delete(changed);
    if (feed.listeners.size) return;
    feed.stop?.(); feed.stop = undefined; feed.world = null; feed.failed = null;
    feed.entries.clear(); feed.archived.clear(); feed.runs = new Set();
  };
}

/** A screen can observe a borrowed host API for as long as it displays that host's count. */
export function watchWorld(paseo: Paseo, update: (world: World) => void) {
  const feed = newFeed();
  let timer: ReturnType<typeof setTimeout> | undefined, delay = 500;
  function start() {
    feed.stop?.();
    feed.stop = open(paseo, feed);
  }
  feed.listeners.add(() => {
    if (feed.failed) {
      if (!timer) {
        timer = setTimeout(() => { timer = undefined; start(); }, delay);
        delay = Math.min(delay * 2, 4000);
      }
      return;
    }
    clearTimeout(timer); timer = undefined; delay = 500;
    if (feed.world) update(feed.world);
  });
  start();
  return () => { clearTimeout(timer); feed.stop?.(); };
}

function useFeed<T>(select: (feed: Feed) => T) {
  const paseo = usePaseo();
  const mine = feedFor(paseo), [, update] = useState(() => select(mine));
  useEffect(() => observe(paseo, mine, () => update(() => select(mine))), [paseo, mine, select]);
  return { paseo, feed: mine };
}

/** 여러 화면이 같은 구독을 쓰고, 고른 값이 같으면 다시 그리지 않는다. */
export function useWorldValue<T>(select: (world: World | null) => T): T {
  const fromFeed = useCallback((feed: Feed) => select(feed.world), [select]);
  return select(useFeed(fromFeed).feed.world);
}

const observeWorld = (feed: Feed) => [feed.world, feed.failed] as const;
/** 아직 읽는 중이면 world가 null이다. run을 주면 그 업무의 보관된 대화도 함께 온다. */
export function useWorld(run?: string | null): { world: World | null; failed: string | null } {
  const { paseo, feed: mine } = useFeed(observeWorld);
  const ready = !!mine.world;
  useEffect(() => { if (run && ready) void past(paseo, mine, run).catch(error => console.warn("보관된 대화", error)); }, [paseo, mine, run, ready]);
  return { world: mine.world, failed: mine.failed };
}
