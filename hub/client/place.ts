// 허브 안의 자리. 휴대폰에서는 연 것(타일, 결재함, 다른 대화)을 앱의 이동 기록에 한 겹씩 쌓아, 화면의 ←와 뒤로 가기가 하나씩 돌아온다.
import type { PluginClientContext, PluginScreenParams } from "@getpaseo/plugin/client";
import { Platform } from "react-native";
import type { Panel } from "./panel";
import { backAgain } from "./kit/back";
import { historyBack } from "./web";
import { newHubStep } from "./host-history";
import { choose } from "./channel-store";
import { CHIEF_CHANNEL } from "../shared/record";

type Open = Pick<PluginClientContext, "openScreen">["openScreen"];
export type At = { hostId: string; talk?: string; panel?: Panel; /** 타일을 연 대화. 그 대화의 탭이 함께 나온다 */ of?: string; hubStep?: string; /** 나갈 때 보던 겹이 허브 위 몇째인가. 없거나 0이면 겹이 아니다 */ depth?: number };

/** 넓은 화면은 겹을 쌓지 않는다. 다른 화면에 다녀오면 Paseo가 허브를 새로 만들므로 보던 것을 화면 밖에 적어 둔다. */
const places = new Map<string, { talk: string | null; panel: Panel | null }>();
export function place(hostId: string) {
  let saved = places.get(hostId);
  if (!saved) { saved = { talk: null, panel: null }; places.set(hostId, saved); }
  return saved;
}

/** Paseo copies params during host switches. Older hubs ignore these names and open at home. */
export function hostPlace(hostId: string, params: PluginScreenParams): PluginScreenParams {
  if (params.hubHost !== hostId) return {};
  const { hubTalk, hubPanel, hubOf, hubDepth } = params;
  return { talk: hubTalk, panel: hubPanel, of: hubOf, depth: hubDepth };
}

/** 한 겹 더 연다. depth는 비서 대화까지 몇 겹인가다. */
export const push = (open: Open, at: At, depth: number) => open({ screenId: "main", params: {
  hubHost: at.hostId, hubDepth: String(depth), ...(at.talk ? { hubTalk: at.talk } : {}),
  ...(at.panel ? { hubPanel: at.panel } : {}), ...(at.of ? { hubOf: at.of } : {}),
  ...(at.hubStep ? { hubStep: at.hubStep } : {}),
} });

export type CompactPlace = { talk: string | null; panel: Panel | null; of?: string };
export const compactPlaces = new Map<string, CompactPlace>();

/** 쌓은 겹을 걷는다. 아이폰은 앱이 걷는 법을 주지 않아 비서 대화를 새로 연다. */
export function pop(open: Open, count: number) {
  if (Platform.OS === "android") Array.from({ length: count }, (_, index) => setTimeout(backAgain, index * 60));
  else if (!historyBack(count)) open({ screenId: "main" });
}

/** 워크스페이스로 나갔던 허브를 다시 연다. at이 있으면 그 밑에 채널을 깔아, 뒤로 가면 채널이다. 넓은 화면은 겹이 없으므로 자리만 적어 두고 연다. */
export function reopen(open: Open, at?: At, wide = false) {
  if (at && wide) Object.assign(place(at.hostId), { panel: at.panel ?? null, ...(at.talk ? { talk: at.talk } : {}) });
  open({ screenId: "main" }); if (at && !wide) push(open, at, 1);
}
/** 앱에 쌓여 있는 허브 화면들. 걷히면 빠진다. */
const layers: object[] = [];
export function layer() { const me = {}; layers.push(me); return () => { layers.splice(layers.indexOf(me), 1); }; }
/** 지금 보는 겹의 바로 밑 */
export const beneath = () => layers.at(-2);
/** 안드로이드는 나갈 때 맨 위의 겹만 워크스페이스로 바뀌고 밑의 겹은 그대로 있다. 그때는 새로 쌓지 않고 워크스페이스만 걷는다. 대화 위의 타일에서 나갔으면 그 대화가 바로 나오고, 칸에서 나갔으면 그 칸을 다시 올린다. 그 워크스페이스가 이미 허브 밑에 있었으면 앱이 거기까지 걷어 밑의 겹이 없으므로 새로 쌓는다. */
export function unwind(open: Open, at: At | undefined, under: object | undefined) {
  if (Platform.OS !== "android" || !at?.depth || !under || !layers.includes(under)) return false;
  setTimeout(backAgain, 60); if (at.panel) setTimeout(() => push(open, at, at.depth!), 180);
  return true;
}

let front: { hostId: string; open(): void } | null = null;
/** 허브가 눈앞에 있는 동안, 비서 대화로 돌아가는 함수를 맡긴다. */
export function hubInFront(hostId: string, open: () => void) { const here = { hostId, open }; front = here; return () => { if (front === here) front = null; }; }
export const hubGone = () => !front;

/** 메뉴의 "허브"는 보던 대화나 칸이 아니라 총괄비서로 간다. */
export function goSecretary(open: Open, hostId: string, entering = false) { choose(hostId, CHIEF_CHANNEL); Object.assign(place(hostId), { talk: null, panel: null }); if (front?.hostId === hostId) front.open(); else open({ screenId: "main", ...(entering ? { params: { hubEntry: "1", hubStep: newHubStep() } } : {}) }); }
