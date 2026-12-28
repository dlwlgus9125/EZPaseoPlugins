// 일반 대화의 오른쪽 위 단추가 여는 칸을 탭으로 쓴다. 고른 것도 그 칸에 열린다. 브라우저만 앱이 막아 대화 옆에 선다. 허브에 품은 대화도 같은 칸에 연다.
import { useEffect, useLayoutEffect, useRef } from "react";
import { useAgent, usePaseo, useWorkspaceLayout, type PluginClientContext, type PluginComposerPillItemProps, type PluginScreenProps, type PluginWorkspacePanelProps } from "@getpaseo/plugin/client";
import { ScrollView, useToast } from "@getpaseo/plugin/client/ui";
import { z } from "zod";
import type { Agent } from "../shared/record";
import { openBrowserBeside } from "./browser";
import { hasDelegatedWork, openGraphEarly } from "./early";
import { useEntryHandled } from "./kit/entry";
import { leaveTo } from "./leave";
import { TileGrid } from "./panel";
import { hubGone } from "./place";

const items = [
  ["graph", "그래프", "Workflow"], ["slides", "슬라이드", "Presentation"],
  ["terminal", "터미널", "Terminal"], ["files", "파일", "Folder"], ["browser", "브라우저", "Globe"],
] as const;
type Choice = typeof items[number][0];
type Client = Pick<PluginClientContext, "workspaceLayout" | "composers" | "openScreen">;
type Navigation = PluginScreenProps["navigation"];
const plugins = { graph: "ez-graph", slides: "ez-slide" };
const panels = { graph: `${plugins.graph}/graph`, slides: `${plugins.slides}/slides`, terminal: "paseo/terminal", files: "paseo/files", tabs: "ez-hub/tabs" };
const side = { type: "explorer" } as const;
type Layout = ReturnType<Client["workspaceLayout"]>;
type Tab = ReturnType<Layout["get"]>["tabs"][number];

/** 본문에 있던 탭을 오른쪽 칸으로 옮긴다. 그 탭만 있던 자리에는 앱이 빈 "새 탭"을 채운다. 그것을 닫으면 자리도 없어진다. */
function toSide(layout: Layout, tab: Tab) {
  const pane = () => layout.get().panes.find(pane => pane.kind === "main" && pane.id === tab.paneId), alone = pane()?.tabIds.length === 1;
  layout.move(tab.id, side);
  const filler = alone && layout.get().panes.filter(pane => pane.kind === "main").length > 1 && pane()?.activeTabId;
  if (filler) layout.close(filler);
}
function focusTab(layout: Layout, tab: Tab) { toSide(layout, tab); layout.focus(tab.id); }

/** 휴대폰의 오른쪽 칸은 앱에 하나뿐인 덮개라 자리를 옮기면 닫힌다. 허브가 걷히고 그 대화가 앞에 온 뒤에 연다. */
function showSideThere(client: Client, workspaceId: string, agentId: string) {
  const end = Date.now() + 15000;
  const timer = setInterval(() => {
    const front = client.composers({ focused: true })[0];
    const there = hubGone() && !!front && client.composers({ agentId }).includes(front);
    if (!there && Date.now() < end) return;
    clearInterval(timer);
    if (there) client.workspaceLayout(workspaceId).explorer.show();
  }, 100);
}

/** 앱은 아직 모르는 터미널의 탭을 치웠다가, 터미널 목록을 받은 뒤 뒤쪽에 다시 넣는다. 다시 들어오면 앞으로 가져온다. 그사이 다른 탭을 골랐으면 그대로 둔다. */
function openTerminal(layout: Layout, terminalId: string) {
  layout.open({ panelId: panels.terminal, params: { terminalId } }, { placement: side });
  let gone = false;
  const stop = () => { off(); clearTimeout(timer); };
  const off = layout.subscribe(() => {
    const tab = layout.get().tabs.find(tab => tab.panelId === panels.terminal && tab.params.terminalId === terminalId);
    if (!tab) gone = true;
    else if (gone) { stop(); if (layout.get().explorer.visible) focusTab(layout, tab); else toSide(layout, tab); }
  });
  const timer = setTimeout(stop, 5000);
}

/** 프로젝트의 그래프는 지금 보던 워크스페이스 탭 배치로 연다. */
export function openGraph(client: Client, navigation: Navigation, agent: Agent, compact: boolean) {
  if (!agent.workspaceId) return;
  const layout = client.workspaceLayout(agent.workspaceId);
  layout.open({ panelId: "paseo/agent", params: { agentId: agent.id } });
  showGraph(layout, agent.id);
  navigation?.openWorkspace({ workspaceId: agent.workspaceId });
  leaveTo(client, agent.workspaceId, compact ? { panel: "projects" } : undefined);
  if (compact) showSideThere(client, agent.workspaceId, agent.id);
}

/** 그래프 탭은 워크스페이스에 하나다. 있으면 그 탭에서 대화만 바꾼다. */
function showGraph(layout: Layout, agentId: string | undefined) {
  const open = layout.get().tabs.find(tab => tab.panelId === panels.graph);
  if (open) toSide(layout, open);
  layout.open({ panelId: panels.graph, params: agentId ? { agentId } : {} }, { placement: side });
}

type ListProps = {
  client: Client; workspaceId: string; /** 오른쪽 칸의 타일은 그 워크스페이스에서 보던 대화를 고른다 */ agentId: string | undefined;
  navigation?: Navigation; embedded?: boolean; compact: boolean;
};

function useChoices({ client, workspaceId, agentId, navigation, embedded, compact }: ListProps) {
  const paseo = usePaseo(), toast = useToast(), busy = useRef(false), mounted = useRef(true);
  useLayoutEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const graph = useEntryHandled("graph-panel"), slides = useEntryHandled("slides-panel");
  const shown = { graph, slides, terminal: true, files: true, browser: !!navigation?.openBrowser };
  async function select(choice: Choice) {
    if (busy.current) return;
    busy.current = true;
    try {
      const layout = client.workspaceLayout(workspaceId);
      const terminal = choice === "terminal" ? layout.get().tabs.find(tab => tab.panelId === panels.terminal) : undefined;
      const made = choice === "terminal" && !terminal ? await paseo.workspaces.ref(workspaceId).terminals.create() : undefined;
      if (!mounted.current && made) {
        layout.open({ panelId: panels.terminal, params: { terminalId: made.id } }, { intent: "background" });
        return;
      }
      if (embedded && agentId) layout.open({ panelId: "paseo/agent", params: { agentId } });
      if (choice === "browser") {
        const browser = layout.get().tabs.find(tab => tab.panelId === "paseo/browser");
        layout.explorer.hide(); // 브라우저는 대화 옆에 서므로 칸까지 두면 셋으로 갈린다.
        if (browser) layout.focus(browser.id);
        else openBrowserBeside(layout, workspaceId, navigation, { agentId, fail: error => toast.error(String(error)) });
        if (embedded && browser) navigation?.openWorkspace({ workspaceId });
      } else if (choice === "terminal") {
        if (terminal) focusTab(layout, terminal);
        else if (made) openTerminal(layout, made.id);
      } else if (choice === "files") {
        layout.open({ panelId: panels.files }, { placement: side });
      } else if (choice === "graph") showGraph(layout, agentId);
      else {
        const tab = layout.get().tabs.find(tab => tab.panelId === panels[choice] && tab.params.agentId === agentId);
        if (tab) focusTab(layout, tab);
        else layout.open({ panelId: panels[choice], params: agentId ? { agentId } : {} }, { placement: side });
      }
      if (embedded && agentId) {
        leaveTo(client, workspaceId, compact ? { talk: agentId } : undefined);
        if (choice !== "browser") navigation?.openWorkspace({ workspaceId });
        if (compact && choice !== "browser") showSideThere(client, workspaceId, agentId);
      }
    } catch (error) { if (mounted.current) toast.error(String(error)); }
    finally { busy.current = false; }
  }
  return { choices: items.filter(([id]) => shown[id]), select };
}

/** "+ 새 탭" 목록에는 나오지 않게, 여는 쪽만 아는 값을 받는다. */
export const sideParams = z.object({ at: z.literal("side") });
const sideTab = { panelId: "tabs", params: { at: "side" } } as const;

/** 지금 보고 있는 대화. 그래프와 슬라이드는 그 대화의 것을 연다. */
function chatInFront({ tabs, panes, focusedTabId }: ReturnType<Layout["get"]>) {
  const chats = tabs.filter(tab => tab.panelId === "paseo/agent"), front = new Set(panes.map(pane => pane.activeTabId));
  const chat = chats.find(tab => tab.id === focusedTabId) ?? chats.find(tab => front.has(tab.id)) ?? chats[0];
  return chat && String(chat.params.agentId);
}

/** 일반 대화의 오른쪽 칸에 서는 타일. */
export function TabTiles({ client, theme, layout: { compact }, navigation, workspaceId }: PluginWorkspacePanelProps<z.output<typeof sideParams>> & { client: Client }) {
  const agentId = useWorkspaceLayout(workspaceId, chatInFront);
  const { choices, select } = useChoices({ client, workspaceId, agentId, navigation, compact });
  return <ScrollView style={{ flex: 1, backgroundColor: theme.colors.surface0 }}>
    <TileGrid theme={theme} testID="side-tiles" tiles={choices.map(([id, name, icon]) => ({ name, icon, testID: `side-tile-${id}`, open: () => void select(id) }))} />
  </ScrollView>;
}

// 닫으신 타일은 앱을 다시 켤 때까지 다시 넣지 않는다.
const session = globalThis as typeof globalThis & { __ezHubSides?: Set<string> };
const placed = session.__ezHubSides ??= new Set<string>();
/** 오른쪽 칸에 타일을 넣고 먼저 보일 탭으로 고른다. 닫힌 칸은 닫힌 채 둔다. 한 번 넣은 뒤에는 보시던 탭을 건드리지 않는다. 앱이 그 작업 공간을 아직 모르면 false. */
function placeTiles(client: Client, workspaceId: string) {
  if (placed.has(workspaceId)) return true;
  try {
    const layout = client.workspaceLayout(workspaceId);
    // 칸에 바로 열면 닫힌 칸이 펴진다. 뒤에 열어 옮기면 닫힌 채 골라진다.
    if (!layout.get().tabs.some(tab => tab.panelId === panels.tabs)) layout.move(layout.open(sideTab, { intent: "background" }).tabId, side);
    placed.add(workspaceId);
    return true;
  } catch { return false; }
}

/** 대화가 아니라 그래프 같은 탭이 앞에 있는 작업 공간에도 있게, 작업 공간마다 넣는다. 앱이 목록을 받기 전이면 잠시 뒤 다시 한다. */
export function keepTiles(client: PluginClientContext) {
  const { workspaces } = client.paseo, waiting = new Map<string, number>();
  let timer: ReturnType<typeof setTimeout> | undefined, alive = true;
  function run() {
    clearTimeout(timer);
    waiting.forEach((tries, id) => { if (placeTiles(client, id) || tries >= 20) waiting.delete(id); else waiting.set(id, tries + 1); });
    if (waiting.size) timer = setTimeout(run, 1000);
  }
  const add = (ids: string[]) => { if (!alive) return; ids.forEach(id => waiting.set(id, 0)); run(); };
  const off = workspaces.subscribe(update => { if (update.kind === "upsert" && !placed.has(update.workspace.id)) add([update.workspace.id]); });
  void (async () => {
    let cursor: string | undefined;
    do {
      const page = await workspaces.list({ page: { limit: 200, ...(cursor ? { cursor } : {}) } });
      add(page.entries.map(workspace => workspace.id));
      cursor = page.pageInfo.hasMore ? page.pageInfo.nextCursor ?? undefined : undefined;
    } while (cursor && alive);
  })().catch(error => console.warn("오른쪽 칸의 탭", error));
  return () => { alive = false; clearTimeout(timer); off(); };
}

function useEarlyGraph(client: Client, workspaceId: string, agentId: string) {
  const graph = useEntryHandled("graph-panel"), ready = useAgent(agentId, agent => hasDelegatedWork(agent.metadata["ez.work"]));
  useEffect(() => {
    if (!ready) return;
    try {
      openGraphEarly(`${workspaceId}/${agentId}`, ready, graph, () => {
        const layout = client.workspaceLayout(workspaceId);
        if (!layout.get().tabs.some(tab => tab.panelId === panels.graph)) {
          layout.open({ panelId: panels.graph, params: { agentId } }, { intent: "background", placement: side });
        }
      });
    } catch (error) { console.warn("그래프 미리 열기", error); }
  }, [graph, ready, client, workspaceId, agentId]);
}

/** 보고 있는 대화마다 돌지만 입력창 위에는 아무것도 그리지 않는다. */
export function SideKeeper({ client, workspaceId, agentId }: PluginComposerPillItemProps & { client: Client }) {
  useEarlyGraph(client, workspaceId, agentId);
  return null;
}

type Embedded = Omit<ListProps, "embedded" | "agentId"> & { agentId: string; theme: PluginScreenProps["theme"]; onWorkspace?(): void };
/** 허브에 품은 대화의 탭. 일반 대화의 오른쪽 칸과 같은 타일이고, 작업 공간으로 나가는 것이 하나 더 있다. */
export function EmbeddedTiles({ theme, onWorkspace, ...props }: Embedded) {
  const { choices, select } = useChoices({ ...props, embedded: true });
  return <TileGrid theme={theme} testID="talk-tiles" tiles={[...choices.map(([id, name, icon]) => ({ name, icon, testID: `side-tile-${id}`, open: () => void select(id) })), ...(onWorkspace ? [{ name: "작업 공간에서 열기", icon: "SquareArrowOutUpRight", open: onWorkspace }] : [])]} />;
}

export function EarlyGraph({ client, workspaceId, agentId }: { client: Client; workspaceId: string; agentId: string }) { useEarlyGraph(client, workspaceId, agentId); return null; }
