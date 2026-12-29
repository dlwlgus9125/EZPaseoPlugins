// 복사본. 원본은 plugins/kit/side-browser.ts. 고칠 때는 원본을 고치고 node plugins/sync.mjs
// 앱은 브라우저를 오른쪽 칸에 넣지 못하게 한다. 대화 옆에 세운다.
import type { PluginClientContext, PluginScreenProps } from "@getpaseo/plugin/client";

type Layout = ReturnType<PluginClientContext["workspaceLayout"]>;
type Navigation = PluginScreenProps["navigation"];
const pending = new WeakSet<Layout>();

export function openBrowserBeside(layout: Layout, workspaceId: string, navigation: Navigation, options: {
  agentId?: string; fail(error: unknown): void;
}) {
  const { agentId, fail } = options, open = navigation?.openBrowser;
  const initial = layout.get(), existing = initial.tabs.find(tab => tab.panelId === "paseo/browser");
  const chatPane = initial.tabs.find(tab => tab.panelId === "paseo/agent" && tab.params.agentId === agentId)?.paneId ?? initial.focusedPaneId;
  function reveal(browser: NonNullable<typeof existing>) {
    if (chatPane && browser.paneId === chatPane) {
      const other = layout.get().panes.find(pane => pane.kind === "main" && pane.id !== chatPane);
      layout.move(browser.id, other ? { type: "pane", paneId: other.id } : { type: "split", paneId: chatPane, side: "right" });
    }
    layout.focus(browser.id);
  }
  if (existing) { reveal(existing); return; }
  if (!open || pending.has(layout)) return;
  pending.add(layout);
  let done = false, release = () => {};
  const timeout = setTimeout(() => {
    finish();
    fail(new Error("브라우저 탭을 찾지 못했습니다."));
  }, 5000);
  function finish() {
    if (done) return;
    done = true;
    pending.delete(layout);
    clearTimeout(timeout);
    release();
  }
  function place() {
    if (done) return;
    const state = layout.get(), browser = state.tabs.find(tab => tab.panelId === "paseo/browser");
    if (!browser) return;
    // 탭을 옮길 때도 구독이 울린다.
    release();
    try { reveal(browser); }
    catch (error) { fail(error); }
    finally { finish(); }
  }
  release = layout.subscribe(place);
  try {
    open({ url: "https://www.google.com", workspaceId });
    place();
  } catch (error) { finish(); fail(error); }
}
