// 고른 대화에 특성의 글을 붙인다. 무엇을 붙이는지는 server/open.ts, 도중에 바꾼 것은 server/reopen.ts.
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { attach } from "./server/open";
import { reopen, reopenPicked } from "./server/reopen";
import { applyRpc } from "./shared/rpc";
import { pending } from "./shared/state";

export default function contribute(server: PluginServerContext) {
  // 여기서 던지면 대화가 열리지 않으므로 실패하면 받은 그대로 둔다.
  server.addHook("agent.open.before", async ({ request }, { paseo }) => {
    try { const text = attach(request, paseo); if (text) return { ...request, appendSystemPrompt: [...(request.appendSystemPrompt ?? []), text] }; }
    catch (error) { console.error("[특성 붙이기]", error); }
  });
  // 답하는 중에 바꾼 것은 그 답변이 끝난 뒤에 붙인다.
  server.addHook("agent.turn.after", async ({ agent }, { paseo }) => { if (pending(agent.metadata)) void reopen(paseo, agent.id); });
  server.handle(applyRpc, async ({ pick }, { paseo }) => { await reopenPicked(paseo, pick); return {}; });
  return () => {};
}
