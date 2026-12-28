// 허브 안의 자리. 휴대폰에서는 연 것(타일, 결재함, 다른 대화)을 앱의 이동 기록에 한 겹씩 쌓아, 화면의 ←와 뒤로 가기가 하나씩 돌아온다.
import type { PluginClientContext } from "@getpaseo/plugin/client";
import { Platform } from "react-native";
import type { Panel } from "./panel";
import { backAgain } from "./kit/back";
import { historyBack } from "./web";

type Open = Pick<PluginClientContext, "openScreen">["openScreen"];
export type At = { talk?: string; panel?: Panel; /** 타일을 연 대화. 그 대화의 탭이 함께 나온다 */ of?: string };

/** 넓은 화면은 겹을 쌓지 않는다. 다른 화면에 다녀오면 Paseo가 허브를 새로 만들므로 보던 것을 화면 밖에 적어 둔다. */
export const place: { talk: string | null; panel: Panel | null } = { talk: null, panel: null };

/** 한 겹 더 연다. depth는 비서 대화까지 몇 겹인가다. */
export const push = (open: Open, at: At, depth: number) => open({ screenId: "main", params: { ...at, depth: String(depth) } });

/** 쌓은 겹을 걷는다. 아이폰은 앱이 걷는 법을 주지 않아 비서 대화를 새로 연다. */
export function pop(open: Open, count: number) {
  if (Platform.OS === "android") Array.from({ length: count }, (_, index) => setTimeout(backAgain, index * 60));
  else if (!historyBack(count)) open({ screenId: "main" });
}

/** 워크스페이스로 나갔던 허브를 다시 연다. at이 있으면 그 밑에 비서 대화를 깔아, 뒤로 가면 비서 대화다. */
export function reopen(open: Open, at?: At) { open({ screenId: "main" }); if (at) push(open, at, 1); }

let front: (() => void) | null = null;
/** 허브가 눈앞에 있는 동안, 비서 대화로 돌아가는 함수를 맡긴다. */
export function hubInFront(toSecretary: () => void) { front = toSecretary; return () => { if (front === toSecretary) front = null; }; }
export const hubGone = () => !front;

/** 메뉴의 "허브"는 보던 대화나 칸이 아니라 비서 대화로 간다. */
export function goSecretary(open: Open) { Object.assign(place, { talk: null, panel: null }); if (front) front(); else open({ screenId: "main" }); }
