import { useLayoutEffect, useRef } from "react";
import { usePaseo, type PluginClientContext, type PluginScreenProps } from "@getpaseo/plugin/client";
import { useToast } from "@getpaseo/plugin/client/ui";
import type { Agent } from "../shared/record";
import { openBrowserBeside } from "./kit/side-browser";
import { useSideTile } from "./kit/entry";
import { leaveTo } from "./leave";
import { openStock } from "./kit/side-stock-tiles";
import { TileGrid } from "./kit/tile-grid";
import { hubGone } from "./place";
import { focusTab, side, toSide } from "./kit/side-tools";
import { openTerminal } from "./kit/side-terminal";

const items = [
  ["graph", "그래프", "Workflow"], ["slides", "슬라이드", "Presentation"],
  ["terminal", "터미널", "Terminal"], ["files", "파일", "Folder"], ["browser", "브라우저", "Globe"],
] as const;
type Choice = typeof items[number][0];
type Client = Pick<PluginClientContext, "workspaceLayout" | "composers" | "openScreen">;
type Navigation = PluginScreenProps["navigation"];
const plugins = { graph: "ez-graph", slides: "ez-slide" };
const panels = { graph: `${plugins.graph}/graph`, slides: `${plugins.slides}/slides`, terminal: "paseo/terminal" };
type Layout = ReturnType<Client["workspaceLayout"]>;

/** 대화가 올라올 때 기본 배치와 타일이 자리 잡는다. 그 뒤에 고른 탭을 연다. */
function openSideThere(client: Client, workspaceId: string, agentId: string, open: (layout: Layout) => void) {
  const end = Date.now() + 15000;
  const timer = setInterval(() => {
    const front = client.composers({ focused: true })[0];
    const there = hubGone() && !!front && client.composers({ agentId }).includes(front);
    if (!there && Date.now() < end) return;
    clearInterval(timer);
    if (!there) return;
    try {
      const layout = client.workspaceLayout(workspaceId);
      open(layout);
      layout.explorer.show();
    } catch (error) { console.warn("오른쪽 칸 열기", error); }
  }, 100);
}

/** 프로젝트의 그래프는 지금 보던 워크스페이스 탭 배치로 연다. */
export function openGraph(client: Client, navigation: Navigation, agent: Agent, compact: boolean, hostId: string, depth: number) {
  if (!agent.workspaceId) return;
  const layout = client.workspaceLayout(agent.workspaceId);
  layout.open({ panelId: "paseo/agent", params: { agentId: agent.id } });
  if (!navigation) { showGraph(layout, agent.id); return; }
  navigation?.openWorkspace({ workspaceId: agent.workspaceId });
  leaveTo(client, agent.workspaceId, { panel: "projects", hostId, depth }, !compact);
  openSideThere(client, agent.workspaceId, agent.id, target => showGraph(target, agent.id));
}

/** 그래프 탭은 워크스페이스에 하나다. 있으면 그 탭에서 대화만 바꾼다. */
function showGraph(layout: Layout, agentId: string | undefined) {
  const open = layout.get().tabs.find(tab => tab.panelId === panels.graph);
  if (open) toSide(layout, open);
  layout.open({ panelId: panels.graph, params: agentId ? { agentId } : {} }, { placement: side });
}

type ListProps = {
  client: Client; hostId: string; workspaceId: string; /** 오른쪽 칸의 타일은 그 워크스페이스에서 보던 대화를 고른다 */ agentId: string | undefined;
  navigation?: Navigation; compact: boolean; /** 이 타일이 놓인 겹 */ depth: number;
};

function useChoices({ client, hostId, workspaceId, agentId, navigation, compact, depth }: ListProps) {
  const paseo = usePaseo(), toast = useToast(), busy = useRef(false), mounted = useRef(true);
  useLayoutEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const graph = useSideTile("graph", hostId), slides = useSideTile("slides", hostId);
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
      if (agentId) layout.open({ panelId: "paseo/agent", params: { agentId } });
      if (choice === "browser") {
        const browser = layout.get().tabs.find(tab => tab.panelId === "paseo/browser");
        layout.explorer.hide(); // 브라우저는 대화 옆에 서므로 칸까지 두면 셋으로 갈린다.
        if (browser) layout.focus(browser.id);
        else openBrowserBeside(layout, workspaceId, navigation, { agentId, fail: error => toast.error(String(error)) });
        if (browser) navigation?.openWorkspace({ workspaceId });
        if (agentId) leaveTo(client, workspaceId, compact ? { talk: agentId, hostId, depth } : undefined);
        return;
      }
      const open = (target: Layout) => {
        if (choice === "terminal") {
          if (made) openTerminal(target, made.id);
          else {
            const tab = target.get().tabs.find(tab => tab.id === terminal?.id);
            if (tab) focusTab(target, tab);
          }
        } else if (choice === "files") openStock(target, "paseo/files");
        else if (choice === "graph") showGraph(target, agentId);
        else {
          const tab = target.get().tabs.find(tab => tab.panelId === panels.slides && tab.params.agentId === agentId);
          if (tab) focusTab(target, tab);
          else target.open({ panelId: panels.slides, params: agentId ? { agentId } : {} }, { placement: side });
        }
      };
      if (agentId && navigation) {
        leaveTo(client, workspaceId, { talk: agentId, hostId, depth }, !compact);
        navigation.openWorkspace({ workspaceId });
        openSideThere(client, workspaceId, agentId, open);
      } else open(layout);
    } catch (error) { if (mounted.current) toast.error(String(error)); }
    finally { busy.current = false; }
  }
  return { choices: items.filter(([id]) => shown[id]), select };
}

type Embedded = Omit<ListProps, "agentId"> & { agentId: string; theme: PluginScreenProps["theme"]; onWorkspace?(): void };
/** 허브에 품은 대화의 탭. 작업 공간으로 나가는 타일도 있다. */
export function EmbeddedTiles({ theme, onWorkspace, ...props }: Embedded) {
  const { choices, select } = useChoices(props);
  return <TileGrid theme={theme} testID="talk-tiles" tiles={[...choices.map(([id, name, icon]) => ({ name, icon, testID: `side-tile-${id}`, open: () => void select(id) })), ...(onWorkspace ? [{ name: "작업 공간에서 열기", icon: "SquareArrowOutUpRight", open: onWorkspace }] : [])]} />;
}

export function EarlyGraph(props: { hostId: string; workspaceId: string; agentId: string }) {
  const Early = useSideTile("graph", props.hostId)?.Early;
  return Early ? <Early {...props} /> : null;
}
