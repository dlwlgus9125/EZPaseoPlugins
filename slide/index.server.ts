import path from "node:path";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { allow } from "./shared/record/allow";
import { assetRpc, deckSubscription, decksSubscription, dropNoteRpc, editRpc, fontRpc, noteRpc, sendRpc, undoRpc } from "./shared/rpc";
import { readAsset, message, workspace } from "./server/files";
import { fontBytes } from "./server/png";
import { openStore } from "./server/store";
import { directory, slideTools, type Paseo } from "./server/tools";

import { registerHost } from "./server/kit/host-server";

export default function contribute(server: PluginServerContext) {
  registerHost(server);
  const store = openStore(), tools = slideTools(store);
  const report = (error: unknown) => console.error("[슬라이드]", message(error));
  let ready: Promise<void> | undefined;
  const eventTurns = new Map<string, Promise<void>>();

  // 시작 시 이미 돌던 답변도 첫 저장 전에 확인한다.
  function seed(paseo: Paseo) {
    return ready ??= (async () => {
      const seen = new Set<Promise<void>>(), jobs: Promise<void>[] = [];
      let cursor: string | undefined;
      do {
        const page = await paseo.agents.list({ filter: { includeBackground: true }, page: { limit: 200, ...(cursor ? { cursor } : {}) } });
        for (const { agent } of page.entries) {
          const event = eventTurns.get(agent.id);
          if (event) { seen.add(event); continue; }
          if (agent.archivedAt || agent.status !== "running") continue;
          jobs.push(directory(paseo, agent).then(dir => {
            if (!eventTurns.has(agent.id)) store.begin(dir, agent.id);
          }, report));
        }
        cursor = page.pageInfo.hasMore ? page.pageInfo.nextCursor ?? undefined : undefined;
      } while (cursor);
      await Promise.all([...jobs, ...seen]);
    })().catch(error => { ready = undefined; report(error); });
  }

  server.addHook("agent.open.before", async ({ request }) => {
    try {
      if (request.purpose === "history" || request.background || !request.capabilities.tools) return;
      return { ...request, tools: [...request.tools, ...tools] };
    } catch (error) { report(error); }
  });
  server.addHook("agent.create.before", async ({ request }) => {
    try { return { ...request, config: allow(request.config, tools.map(one => one.name)) }; }
    catch (error) { report(error); }
  });

  // 훅은 결과를 기다리지 않는다. 같은 대화의 시작과 끝은 순서대로 처리한다.
  function onTurn(id: string, work: () => void | Promise<void>) {
    const pending = (eventTurns.get(id) ?? Promise.resolve()).then(work).catch(report);
    eventTurns.set(id, pending);
    void pending.then(() => {
      if (ready) void ready.then(() => { if (eventTurns.get(id) === pending) eventTurns.delete(id); });
    });
  }
  server.addHook("agent.turn.before", async ({ agent }, { paseo }) => {
    onTurn(agent.id, async () => store.begin(await directory(paseo, agent), agent.id));
    void seed(paseo);
  });
  server.addHook("agent.turn.after", async ({ agent }, { paseo }) => {
    onTurn(agent.id, () => store.end(agent.id));
    void seed(paseo);
  });

  server.handle(decksSubscription, ({ dir, agentId }, { push }) => store.watchList(dir, agentId, list => { void push(list).catch(report); }));
  server.handle(deckSubscription, ({ dir, name, agentId }, { push, paseo }) => {
    if (!store.owns(dir, agentId, name)) { void push({ view: null }).catch(report); return; }
    void seed(paseo);
    return store.watch(dir, name, view => {
      void push({ view: store.owns(dir, agentId, name) ? view : null }).catch(report);
    });
  });
  server.handle(assetRpc, ({ dir, name, agentId, path: asset }) =>
    store.owns(dir, agentId, name) ? readAsset(workspace(dir), name, asset) : new Uint8Array());
  server.handle(fontRpc, () => fontBytes());
  server.handle(editRpc, async ({ dir, name, agentId, slide, edits, nudgeId }, { paseo }) => {
    await Promise.race([seed(paseo), new Promise(done => setTimeout(done, 3000))]);
    // 다른 대화의 조회가 늦어도 저장을 붙잡지 않는다.
    await Promise.race([Promise.all(eventTurns.values()), new Promise(done => setTimeout(done, 1500))]);
    if (!store.owns(dir, agentId, name)) return { error: "이 대화에서 다루는 슬라이드가 아닙니다.", rev: 0 };
    return store.edit(dir, name, slide, edits, nudgeId);
  });
  server.handle(undoRpc, ({ dir, name, baseRev }) => store.undo(dir, name, baseRev));
  server.handle(noteRpc, ({ dir, name, ...input }) => store.note(dir, name, input));
  server.handle(dropNoteRpc, ({ dir, name, id }) => store.drop(dir, name, id));
  server.handle(sendRpc, ({ dir, name, ids, agentId }, { paseo }) => store.send(dir, name, ids, async (text, messageId) => {
    const ref = paseo.agents.ref(agentId), entry = await ref.refresh();
    if (!entry) throw new Error("대화를 찾을 수 없습니다.");
    if (entry.agent.archivedAt) throw new Error("보관된 대화라 보내지 않았습니다. 다른 대화에서 이 슬라이드를 이어서 해 달라고 말해 주세요.");
    const target = workspace(await directory(paseo, entry.agent));
    if (path.relative(workspace(dir), target)) throw new Error("같은 워크스페이스의 대화에서 보내 주세요.");
    try { await ref.send(text, { messageId, activeTurnBehavior: "queue" }); }
    catch (error) {
      if (/archived/i.test(message(error))) throw new Error("보관된 대화라 보내지 않았습니다. 다른 대화에서 이 슬라이드를 이어서 해 달라고 말해 주세요.");
      throw error;
    }
  }));
  return () => store.close();
}
