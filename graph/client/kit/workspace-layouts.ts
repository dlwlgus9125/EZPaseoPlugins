// 복사본. 원본은 plugins/kit/workspace-layouts.ts. 고칠 때는 원본을 고치고 node plugins/sync.mjs
import type { PluginClientContext, PluginWorkspaceLayout as Layout } from "@getpaseo/plugin/client";
import { useLayoutEffect } from "react";
import { Platform } from "react-native";

function ready(layout: Layout) {
  const { panes, tabs } = layout.get();
  return panes.length > 0 || tabs.length > 0;
}

type LayoutWatch = (pending: (id: string) => boolean, install: (layout: Layout) => void) => () => void;

export function watchLayouts(client: PluginClientContext, attach: (layout: Layout) => () => void,
  { onChat = false, watchNew }: { onChat?: boolean; watchNew?: LayoutWatch } = {}) {
  const attached = new Map<string, () => void>();
  let alive = true;

  const pending = (id: string) => alive && !attached.has(id);
  const install = (layout: Layout) => {
    const { workspaceId } = layout;
    if (!pending(workspaceId)) return;
    attached.set(workspaceId, () => {});
    try { attached.set(workspaceId, attach(layout)); }
    catch (error) { attached.delete(workspaceId); throw error; }
  };
  const android = Platform.OS === "android";
  const offKnown = android ? undefined : watchKnownLayouts(client, id => attached.has(id), install, !watchNew);
  const offChats = android || onChat ? watchOpenChats(client, pending, install) : undefined;
  const offNew = watchNew?.(pending, install);

  return () => {
    alive = false;
    offKnown?.();
    offChats?.();
    offNew?.();
    attached.forEach((stop, id) => {
      try { stop(); }
      catch (error) { console.warn("작업 공간의 탭", id, error); }
    });
  };
}

/** 안드로이드에서 보지 않은 배치까지 바꾸면 앱의 조작이 밀린다. 대화가 열리고 배치를 받았을 때 맡는다. */
function watchOpenChats(client: PluginClientContext, pending: (id: string) => boolean, install: (layout: Layout) => void) {
  return client.addComposerPillItem({ id: "workspace-layout", title: "탭", Component: ({ workspaceId }) => {
    useLayoutEffect(() => {
      if (!pending(workspaceId)) return;
      const layout = client.workspaceLayout(workspaceId);
      const start = () => {
        if (pending(workspaceId) && !ready(layout)) return;
        off();
        if (pending(workspaceId)) install(layout);
      };
      const off = layout.subscribe(start);
      start();
      return off;
    }, [workspaceId]);
    return null;
  } });
}

function watchKnownLayouts(client: PluginClientContext, installed: (id: string) => boolean, install: (layout: Layout) => void,
  watchUpdates: boolean) {
  const { workspaces } = client.paseo, waiting = new Map<string, number>();
  let timer: ReturnType<typeof setTimeout> | undefined, alive = true;

  function run() {
    clearTimeout(timer);
    waiting.forEach((tries, id) => {
      try {
        const layout = client.workspaceLayout(id);
        if (!ready(layout)) throw new Error("Workspace layout is not ready");
        install(layout);
        waiting.delete(id);
      } catch {
        if (tries >= 20) waiting.delete(id);
        else waiting.set(id, tries + 1);
      }
    });
    if (waiting.size) timer = setTimeout(run, 1000);
  }

  function add(ids: string[]) {
    if (!alive) return;
    ids.forEach(id => { if (!installed(id) && !waiting.has(id)) waiting.set(id, 0); });
    run();
  }
  const off = watchUpdates ? workspaces.subscribe(update => { if (update.kind === "upsert") add([update.workspace.id]); }) : undefined;
  void (async () => {
    let cursor: string | undefined;
    do {
      const page = await workspaces.list({ page: { limit: 200, ...(cursor ? { cursor } : {}) } });
      add(page.entries.map(workspace => workspace.id));
      cursor = page.pageInfo.hasMore ? page.pageInfo.nextCursor ?? undefined : undefined;
    } while (cursor && alive);
  })().catch(error => console.warn("작업 공간의 탭", error));

  return () => {
    alive = false;
    clearTimeout(timer);
    off?.();
  };
}
