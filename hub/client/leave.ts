// 허브에서 워크스페이스로 나갔다가 돌아온다. 나간 워크스페이스를 보는 동안만이다. 다른 워크스페이스에서 뒤로를 누르면 풀린다.
import type { PluginClientContext } from "@getpaseo/plugin/client";
import { backAgain, waitBack } from "./kit/back";
import { beneath, reopen, unwind, type At } from "./place";

let off = () => {};
/** 뒤로 가기로 돌아온 허브인가. 앱이 허브를 그 워크스페이스 위에 얹으므로, 여기서 다시 뒤로 가면 방금 나온 워크스페이스가 또 나온다. */
let returned = false;

type Client = Pick<PluginClientContext, "workspaceLayout" | "composers" | "openScreen">;
/** at은 돌아올 허브의 자리다. 고른 것은 오른쪽 칸에 열리고, 그 칸을 닫으면(×나 뒤로 가기) 허브로 돌아온다. wide는 칸이 대화 옆에 서는 화면이다. 거기서는 칸에 연 탭을 닫아도 돌아오고, 다른 곳으로 가면 푼다. */
export function leaveTo(client: Client, workspaceId: string | null | undefined, at?: At, wide = false) {
  stay(); if (!workspaceId) return;
  const layout = client.workspaceLayout(workspaceId), under = beneath();
  // 눈앞의 대화가 그 워크스페이스의 탭인지 본다. 대화가 아닌 탭이나 설정 화면이면 비어 있어 알 수 없고, 그때는 앱에 맡긴다.
  const here = () => { const front = client.composers({ focused: true })[0]; if (!front) return false;
    const { tabs, explorer } = layout.get();
    if (!tabs.some(tab => tab.panelId === "paseo/agent" && client.composers({ agentId: String(tab.params.agentId) })[0] === front)) return "left";
    return !at || wide || !explorer.visible; };
  const back = () => { stay(); if (at && layout.get().explorer.visible) layout.explorer.hide(); if (!wide && unwind(client.openScreen, at, under)) return; returned = true; reopen(client.openScreen, at, wide); };
  const key = waitBack(workspaceId, here, back), closed = at ? whenSideCloses(layout, wide, () => { if (here() === true) back(); }) : () => {};
  // 넓은 화면에서는 다른 워크스페이스로 간 것을 스스로 알아챈다. 한 번 도착한 뒤부터 본다.
  let arrived = false; const watch = wide && at ? setInterval(() => { const now = here(); if (now === true) arrived = true; else if (arrived) stay(); }, 700) : undefined;
  off = () => { key(); closed(); clearInterval(watch); };
}

/** 칸이 열렸다가 닫히거나, 넓은 화면에서 칸에 연 탭이 닫히면 부른다. 칸에서 파일을 고르면 닫히면서 그 파일이 앞에 오므로, 자리가 잡힌 뒤에 부른다. */
function whenSideCloses(layout: ReturnType<Client["workspaceLayout"]>, wide: boolean, act: () => void) {
  let seen = false, opened: string | null = null, timer: ReturnType<typeof setTimeout> | undefined;
  const release = layout.subscribe(() => {
    clearTimeout(timer);
    const { explorer, panes, tabs } = layout.get(), active = tabs.find(tab => tab.id === panes.find(pane => pane.kind === "explorer")?.activeTabId);
    if (wide && opened && !tabs.some(tab => tab.id === opened)) { timer = setTimeout(act, 200); return; }
    if (explorer.visible) { seen = true; if (active && active.panelId !== "ez-tabs/tiles") opened = active.id; }
    else if (seen) timer = setTimeout(act, 200);
  });
  return () => { clearTimeout(timer); release(); };
}

/** 걸어 둔 것을 푼다. 허브가 뜨거나 플러그인이 꺼질 때. */
export const stay = () => { off(); off = () => {}; };
export const forget = () => { returned = false; };
/** 허브 첫 화면에서의 뒤로. 돌아온 허브면 밑에 깔린 워크스페이스를 건너뛴다. */
export function passOver(): false { if (returned) { returned = false; backAgain(); } return false; }
