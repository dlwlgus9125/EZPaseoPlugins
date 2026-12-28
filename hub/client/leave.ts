// 허브에서 워크스페이스로 나갔다가 돌아온다. 나간 워크스페이스를 보는 동안만이다. 다른 워크스페이스에서 뒤로를 누르면 풀린다.
import type { PluginClientContext } from "@getpaseo/plugin/client";
import { backAgain, waitBack } from "./kit/back";
import { reopen, type At } from "./place";

let off = () => {};
/** 뒤로 가기로 돌아온 허브인가. 앱이 허브를 그 워크스페이스 위에 얹으므로, 여기서 다시 뒤로 가면 방금 나온 워크스페이스가 또 나온다. */
let returned = false;

type Client = Pick<PluginClientContext, "workspaceLayout" | "composers" | "openScreen">;
/** at은 휴대폰에서 돌아올 허브의 자리다. 휴대폰은 고른 것이 화면을 덮는 칸에 열려, 그 칸을 닫으면(×나 뒤로 가기) 허브로 돌아온다. */
export function leaveTo(client: Client, workspaceId: string | null | undefined, at?: At) {
  stay(); if (!workspaceId) return;
  const layout = client.workspaceLayout(workspaceId);
  // 눈앞의 대화가 그 워크스페이스의 탭인지 본다. 대화가 아닌 탭이나 설정 화면이면 비어 있어 알 수 없고, 그때는 앱에 맡긴다.
  const here = () => { const front = client.composers({ focused: true })[0]; if (!front) return false;
    const { tabs, explorer } = layout.get();
    if (!tabs.some(tab => tab.panelId === "paseo/agent" && client.composers({ agentId: String(tab.params.agentId) })[0] === front)) return "left";
    return !at || !explorer.visible; };
  const back = () => { stay(); returned = true; if (at && layout.get().explorer.visible) layout.explorer.hide(); reopen(client.openScreen, at); };
  const key = waitBack(workspaceId, here, back), closed = at ? whenSideCloses(layout, () => { if (here() === true) back(); }) : () => {};
  off = () => { key(); closed(); };
}

/** 칸이 열렸다가 닫히면 부른다. 칸에서 파일을 고르면 닫히면서 그 파일이 앞에 오므로, 자리가 잡힌 뒤에 부른다. */
function whenSideCloses(layout: ReturnType<Client["workspaceLayout"]>, act: () => void) {
  let seen = false, timer: ReturnType<typeof setTimeout> | undefined;
  const release = layout.subscribe(() => {
    clearTimeout(timer);
    if (layout.get().explorer.visible) seen = true;
    else if (seen) timer = setTimeout(act, 200);
  });
  return () => { clearTimeout(timer); release(); };
}

/** 걸어 둔 것을 푼다. 허브가 뜨거나 플러그인이 꺼질 때. */
export const stay = () => { off(); off = () => {}; };
export const forget = () => { returned = false; };
/** 허브 첫 화면에서의 뒤로. 돌아온 허브면 밑에 깔린 워크스페이스를 건너뛴다. */
export function passOver(): false { if (returned) { returned = false; backAgain(); } return false; }
