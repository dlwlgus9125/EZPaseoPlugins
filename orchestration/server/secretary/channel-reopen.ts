import { setTimeout as sleep } from "node:timers/promises";
import type { Channel } from "../../shared/record";
import { directText } from "../consent";
import type { Paseo, Snapshot } from "../store";
import { continueTurn } from "../turns";
import { channelAt, readChannels } from "./channel-store";
import { backRows, unseen } from "./words";

const stamp = (row?: Channel) => row?.guide ? JSON.stringify([row.name, row.guide]) : "";
const busy = (agent: Pick<Snapshot, "status" | "activeTurn"> | null | undefined) =>
  !!agent && (!!agent.activeTurn || agent.status === "running" || agent.status === "initializing");
const resume = "채널 지침 적용 중 답변이 끊겼습니다.";
const settleInput = 750;
type Events = Map<string, { start?: number; cancel?: number }>;
type Window = { idle: number; open?: number; end?: number; hooks: Events };
function mark(events: Events, turn: string, edge: "start" | "cancel", at: number) {
  const one = events.get(turn) ?? {};
  one[edge] ??= at;
  events.set(turn, one);
}

export function channelSessions(consulting: (id: string) => boolean = () => false) {
  const opened = new Map<string, { channel: string; stamp: string; discussion: boolean }>();
  const queue = new Map<string, Promise<void>>();
  const windows = new Map<string, Window>();
  const deferred = new Map<string, ReturnType<typeof setTimeout>>();
  let closed = false;

  function defer(paseo: Paseo, id: string) {
    if (closed || !opened.has(id) || deferred.has(id)) return;
    // 턴 종료 훅이 쉬는 상태의 기록보다 먼저 오는 경우에도 저장한 지침을 붙인다.
    const timer = setTimeout(() => {
      deferred.delete(id);
      void reopen(paseo, id);
    }, 400);
    deferred.set(id, timer);
    timer.unref();
  }

  function clearDeferred(id: string) {
    clearTimeout(deferred.get(id));
    deferred.delete(id);
  }

  async function apply(paseo: Paseo, id: string) {
    const pending = () => {
      const seen = opened.get(id), view = readChannels();
      return !!seen && "channels" in view && stamp(channelAt(view, seen.channel)) !== seen.stamp;
    };
    const waitingForReply = () => !!opened.get(id)?.discussion && consulting(id);
    if (closed || !pending() || waitingForReply()) return;
    const ref = paseo.agents.ref(id);
    if (busy((await ref.refresh())?.agent)) return defer(paseo, id);
    const stream: Events = new Map();
    // 타임라인의 실시간 종료 신호에도 호스트 시각이 있다. 늦게 온 훅의 도착 시각으로 턴을 고르지 않는다.
    const unsub = ref.timeline.subscribe(packet => {
      const { event } = packet;
      if (!("timestamp" in packet) || (event.type !== "turn_started" && event.type !== "turn_canceled") || !event.turnId) return;
      mark(stream, event.turnId, event.type === "turn_started" ? "start" : "cancel", Date.parse(packet.timestamp));
    });
    try {
      await unsub.ready;
      // 다른 기기에서 보내는 중인 글이 서버 대기열이나 턴에 나타날 때까지 기다린다.
      await sleep(settleInput);
      if (closed || !pending() || waitingForReply()) return;
      const waiting = await ref.queue.list();
      const agent = (await ref.refresh())?.agent;
      if (busy(agent) || !waiting.held && waiting.items.length || stream.size) return defer(paseo, id);
      if (closed || agent?.status !== "idle" || agent.archivedAt || agent.background || !pending() || waitingForReply()) return;
      const window: Window = { idle: Date.now(), hooks: new Map() };
      windows.set(id, window);
      await ref.reload();
      window.end = Date.now();

      // 다시 연 뒤 보낸 턴은 reload 응답이 아직 돌아오지 않았어도 이 범위 밖이다.
      const candidates = new Set<string>();
      for (const turn of new Set([...stream.keys(), ...window.hooks.keys()])) {
        const start = stream.get(turn)?.start ?? window.hooks.get(turn)?.start;
        const cancel = stream.get(turn)?.cancel ?? window.hooks.get(turn)?.cancel;
        if (start !== undefined && start >= window.idle && (window.open === undefined || start < window.open) &&
            cancel !== undefined && cancel >= start && cancel <= window.end) candidates.add(turn);
      }
      if (!candidates.size || !opened.has(id)) return;
      const cut = new Map<string, string[]>();
      for await (const { item, turnId, timestamp } of backRows(ref)) {
        if (Date.parse(timestamp) < window.idle) break;
        const text = directText(item);
        if (turnId && candidates.has(turnId) && text !== undefined) {
          const words = cut.get(turnId) ?? [];
          words.unshift(text);
          cut.set(turnId, words);
        }
      }
      for (const [turn, words] of [...cut].reverse()) await continueTurn(ref, turn, resume, unseen([
        "아래 원문에 해당하는 답변을 끝까지 이어 주세요. 그 앞 질문으로 돌아가지 마세요.",
        "파일을 고치거나 밖으로 나가는 일은 이미 됐는지 먼저 확인하고, 되지 않은 것부터 이어 주세요.",
        "## 끊긴 요청의 원문",
        ...words,
      ].join("\n\n")));
    } finally {
      windows.delete(id);
      unsub();
    }
  }

  function reopen(paseo: Paseo, id: string): Promise<void> {
    if (closed || !opened.has(id)) return Promise.resolve();
    clearDeferred(id);
    const work = (queue.get(id) ?? Promise.resolve()).then(() => apply(paseo, id))
      .catch(error => console.error("[채널 지침을 붙이려고 다시 열기]", error)).finally(() => {
        if (queue.get(id) === work) queue.delete(id);
      });
    queue.set(id, work);
    return work;
  }

  return {
    opening(id: string) {
      const one = windows.get(id);
      if (one) one.open ??= Date.now();
    },
    opened(id: string, channel: string, row: Channel | undefined, discussion: boolean) {
      opened.set(id, { channel, stamp: stamp(row), discussion });
    },
    closed(id: string) { opened.delete(id); clearDeferred(id); },
    close() {
      closed = true;
      for (const id of deferred.keys()) clearDeferred(id);
      opened.clear();
    },
    refreshing(id: string) { return windows.has(id); },
    before(id: string, turn: string | null) {
      const one = windows.get(id);
      if (one && one.end === undefined && turn) mark(one.hooks, turn, "start", Date.now());
    },
    after(id: string, turn: string | null, canceled: boolean) {
      const one = windows.get(id);
      if (one && one.end === undefined && turn && canceled) mark(one.hooks, turn, "cancel", Date.now());
    },
    reopen,
    async saved(paseo: Paseo, channel: string) {
      await Promise.all([...opened].filter(([, seen]) => seen.channel === channel).map(([id]) => reopen(paseo, id)));
    },
  };
}
