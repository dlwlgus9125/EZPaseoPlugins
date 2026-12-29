// 복사본. 원본은 plugins/kit/side-terminal.ts. 고칠 때는 원본을 고치고 node plugins/sync.mjs
import type { PluginWorkspaceLayout as Layout } from "@getpaseo/plugin/client";
import { focusTab, side, toSide } from "./side-tools";

/** 앱은 아직 모르는 터미널의 탭을 치웠다가, 터미널 목록을 받은 뒤 뒤쪽에 다시 넣는다. 다시 들어오면 앞으로 가져온다. 그사이 다른 탭을 골랐으면 그대로 둔다. */
export function openTerminal(layout: Layout, terminalId: string) {
  const find = () => layout.get().tabs.find(tab => tab.panelId === "paseo/terminal" && tab.params.terminalId === terminalId);
  const existing = find();
  // 터미널 목록이 먼저 도착하면 Paseo가 이미 본문에 넣었다. 다시 열어도 자리는 바뀌지 않는다.
  if (existing) { focusTab(layout, existing); return; }
  layout.open({ panelId: "paseo/terminal", params: { terminalId } }, { placement: side });
  let gone = false;
  const stop = () => { off(); clearTimeout(timer); };
  const off = layout.subscribe(() => {
    const tab = find();
    if (!tab) gone = true;
    else if (gone) { stop(); if (layout.get().explorer.visible) focusTab(layout, tab); else toSide(layout, tab); }
  });
  const timer = setTimeout(stop, 5000);
}
