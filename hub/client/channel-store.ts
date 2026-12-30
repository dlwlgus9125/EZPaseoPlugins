// 고른 PC의 채널 목록과 지금 보는 채널. 휴대폰에서 쌓은 겹이 함께 읽으므로 화면 밖에 두고, PC마다 나눈다. 고른 채널은 뒤로 가기에 쌓이지 않는다.
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { channelHistory, CHIEF_CHANNEL, GUIDE_MAX, listSeats, openSeat, watchChannels, writeChannels, type Channel, type ChannelChange } from "../shared/record";
import { secretaryServer, subscribeSecretaryServers } from "./kit/entry";

export const noServer = "이 PC에서는 총괄비서와만 대화할 수 있고, 채널은 만들거나 고칠 수 없습니다.";
/** 앱이 플러그인을 다 켜기 전에는 까닭을 말하지 않는다. */
const SETTLE = 5000, RETRY = 1600;
/** 목록을 받기 전에도 총괄비서는 있다. */
const chief: Channel = { id: CHIEF_CHANNEL, name: "총괄비서", guide: "", hidden: false, revision: 0, at: null };
export interface Desk { channels: readonly Channel[]; problem: string | null; /** 서버의 목록을 한 번은 받았다 */ ready: boolean; chosen: string }
interface Feed { desk: Desk; ears: Set<() => void>; restart?(): void; stop?(): void }
const feeds = new Map<string, Feed>();
const feedOf = (hostId: string) => { let feed = feeds.get(hostId); if (!feed) feeds.set(hostId, feed = { desk: { channels: [chief], problem: null, ready: false, chosen: CHIEF_CHANNEL }, ears: new Set() }); return feed; };
const put = (feed: Feed, next: Partial<Desk>) => { feed.desk = { ...feed.desk, ...next }; feed.ears.forEach(ear => ear()); };

/** 서버가 켜지거나 바뀌면 새로 걸고, 끊기면 다시 건다. */
function open(hostId: string, feed: Feed) {
  let server: ReturnType<typeof secretaryServer>, handle: ReturnType<NonNullable<typeof server>["subscribe"]> | undefined, timer: ReturnType<typeof setTimeout> | undefined, turn = 0;
  const close = () => { turn++; clearTimeout(timer); handle?.(); handle = undefined; };
  function start() {
    close(); const mine = turn; server = secretaryServer(hostId);
    if (!server) { timer = setTimeout(() => put(feed, { problem: noServer }), SETTLE); return; }
    if (feed.desk.problem === noServer) put(feed, { problem: null });
    const again = () => { if (mine !== turn) return; clearTimeout(timer); timer = setTimeout(start, RETRY); };
    handle = server.subscribe(watchChannels, {}, view => { if (mine === turn) put(feed, "problem" in view ? { problem: view.problem, ready: true } : { channels: view.channels, problem: null, ready: true }); }, { onClosed: again });
    handle.ready.catch(again);
  }
  const release = subscribeSecretaryServers(() => { if (secretaryServer(hostId) !== server) start(); });
  feed.restart = start; start();
  return () => { release(); close(); };
}

export function watchDesk(hostId: string, ear: () => void) {
  const feed = feedOf(hostId); feed.ears.add(ear); feed.stop ??= open(hostId, feed);
  return () => { feed.ears.delete(ear); if (!feed.ears.size) { feed.stop?.(); feed.stop = undefined; feed.restart = undefined; } };
}
export const readDesk = (hostId: string) => feedOf(hostId).desk;
export const choose = (hostId: string, chosen: string) => put(feedOf(hostId), { chosen });
export const reread = (hostId: string) => feedOf(hostId).restart?.();

/** 고른 채널이 숨겨졌거나 없으면 총괄비서다. */
export const chosenOf = ({ channels, chosen }: Desk) => channels.some(one => one.id === chosen && !one.hidden) ? chosen : CHIEF_CHANNEL;
export function useDesk(hostId: string) {
  const desk = useSyncExternalStore(useCallback(ear => watchDesk(hostId, ear), [hostId]), () => readDesk(hostId));
  return useMemo(() => ({ all: desk.channels, channels: desk.channels.filter(one => !one.hidden), problem: desk.problem, /** 총괄비서의 대화를 열 수 있다. 오케스트레이션이 없으면 허브가 스스로 연다 */ ready: desk.ready || desk.problem === noServer, chosen: chosenOf(desk) }), [desk]);
}

const serverOf = (hostId: string) => { const server = secretaryServer(hostId); if (!server) throw new Error(noServer); return server; };
/** 저장한다. 받아들여지지 않으면 서버가 말한 까닭으로 멈춘다. 너무 긴 지침은 서버에 닿기 전에 막혀 까닭이 오지 않으므로 여기서 말한다. */
export async function saveChannel(hostId: string, change: ChannelChange, base?: number) {
  if ("guide" in change && (change.guide?.length ?? 0) > GUIDE_MAX) throw new Error(`지침은 ${GUIDE_MAX.toLocaleString("ko-KR")}자까지 넣을 수 있습니다.`);
  const out = await serverOf(hostId).rpc(writeChannels, { change, ...(base === undefined ? {} : { base }) });
  if ("problem" in out) throw new Error(out.problem);
}
export async function pastVersions(hostId: string, channelId: string) {
  const out = await serverOf(hostId).rpc(channelHistory, { channelId });
  if ("problem" in out) throw new Error(out.problem);
  return [...out.history, out.current];
}
export const seatsOf = async (hostId: string, channelId: string) => (await serverOf(hostId).rpc(listSeats, { channelId })).rows;
/** 오케스트레이션이 없거나 채널을 모르는 판이면 총괄비서의 대화는 허브가 스스로 연다(alone). */
export async function openIn(hostId: string, channelId: string, fresh: boolean, alone: () => Promise<string>) {
  if (channelId === CHIEF_CHANNEL && !secretaryServer(hostId)) return alone();
  const { id, problem } = await serverOf(hostId).rpc(openSeat, { fresh, channelId });
  if (!id) throw new Error(problem ?? "비서 대화를 열지 못했습니다.");
  return id;
}
