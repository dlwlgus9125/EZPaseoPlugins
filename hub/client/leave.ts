// 허브에서 워크스페이스로 나갔다가 뒤로 가기로 돌아온다. 나간 워크스페이스를 보는 동안만이다. 다른 워크스페이스에서 뒤로를 누르면 풀린다.
import type { PluginClientContext } from "@getpaseo/plugin/client";
import { backAgain, waitBack } from "./kit/back";

let off = () => {};
/** 뒤로 가기로 돌아온 허브인가. 앱이 허브를 그 워크스페이스 위에 얹으므로, 여기서 다시 뒤로 가면 방금 나온 워크스페이스가 또 나온다. */
let returned = false;

export function leaveTo(client: Pick<PluginClientContext, "workspaceLayout" | "composers" | "openScreen">, workspaceId: string | null | undefined) {
  off(); if (!workspaceId) return;
  // 눈앞의 대화가 그 워크스페이스의 탭인지 본다. 대화가 아닌 탭이나 설정 화면이면 비어 있어 알 수 없고, 그때는 앱에 맡긴다.
  off = waitBack(workspaceId, () => { const front = client.composers({ focused: true })[0]; if (!front) return false;
    return client.workspaceLayout(workspaceId).get().tabs.some(tab => tab.panelId === "paseo/agent" && client.composers({ agentId: String(tab.params.agentId) })[0] === front) || "left"; },
  () => { returned = true; client.openScreen({ screenId: "main" }); });
}
/** 걸어 둔 것을 푼다. 허브가 뜨거나 플러그인이 꺼질 때. */
export const stay = () => { off(); off = () => {}; };
export const forget = () => { returned = false; };
/** 허브 첫 화면에서의 뒤로. 돌아온 허브면 밑에 깔린 워크스페이스를 건너뛴다. */
export function passOver(): false { if (returned) { returned = false; backAgain(); } return false; }
