import { createHash } from "node:crypto";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { briefDue, briefing, type Paseo } from "./server/brief";
import { noticeBody, takeDue } from "./server/remind";
import { readSchedules } from "./server/schedules";
import { offsetNow, openStore } from "./server/store";
import { dayTools, GUIDE } from "./server/tools";
import { settingSchema, tidy } from "./shared/ledger";
import { allow, markedRole, type Guide } from "./shared/record";
import { changeRpc, daySubscription, readRpc, settingRpc, wakeRpc } from "./shared/rpc";

import { registerHost } from "./server/kit/host-server";

export default function contribute(server: PluginServerContext) {
  registerHost(server);
  const note = (what: string) => (error: unknown) => console.error(`[${what}]`, error);
  const store = openStore(), brief = briefing(store), tools = dayTools(store, paseo => brief.start(paseo, false));

  // 대화를 여는 길(paseo)은 훅이나 RPC가 불릴 때 처음 받는다. 앱이 켜지거나 아무 대화가 돌면 온다.
  let paseo: Paseo | null = null;
  const wake = async (given: Paseo) => { if (paseo) return; paseo = given; await brief.expire(given, true); tick(); };

  // 비서에게 붙인 글의 전문을 그 대화에 남긴다. 훅에서 기다리면 대화가 열리지 않고, 새 대화는 등록되기 전이라 "not found"가 날 수 있어 등록될 때까지 다시 해 본다.
  const guide = { from: "ez-day", id: "day", name: "내 하루", rev: 1, chars: GUIDE.length, sha: createHash("sha256").update(GUIDE).digest("hex").slice(0, 16), text: GUIDE };
  async function leave(given: Paseo, id: string) {
    for (let left = 100; ; left--) try { await given.agents.ref(id).setMetadata({ "ez.guide.ez-day": { ...guide, at: new Date().toISOString() } }); return; } catch (error) { if (!left || !/not found/i.test(String(error))) throw error; await new Promise(done => setTimeout(done, 100)); }
  }

  // 화면과 주고받는 것
  server.handle(wakeRpc, async (_input, context) => { void wake(context.paseo).catch(note("깨우기")); return {}; });
  server.handle(daySubscription, (_input, { push, signal }) => { signal.addEventListener("abort", store.watch(day => void push(day).catch(() => {}))); refreshSchedules(true); });
  server.handle(changeRpc, input => { const out = store.change(input); return { day: store.day(), ...out }; });
  server.handle(settingRpc, input => { store.put({ ...store.get(), setting: settingSchema.parse({ ...store.get().setting, ...input }) }); tick(); return { day: store.day() }; });
  server.handle(readRpc, async (_input, context) => { await wake(context.paseo); await brief.start(context.paseo, false); return { day: store.day() }; });

  // 비서 역할의 대화에는 읽고 적는 도구를, 우리가 연 브리핑 대화에는 결과를 내는 도구를 붙인다. 던지면 대화가 열리지 않으므로 실패하면 받은 그대로 둔다.
  server.addHook("agent.open.before", async ({ request }, context) => {
    try {
      if (request.purpose === "history" || !request.capabilities.tools) return;
      if (brief.owns(request.agentId)) return { ...request, tools: [...request.tools, brief.tool] };
      if ((request.metadata["ez.role"] ?? request.labels["ez.role"]) !== "secretary" || request.background) return;
      if (request.capabilities.appendSystemPrompt && (request.metadata["ez.guide.ez-day"] as Guide | undefined)?.sha !== guide.sha) void leave(context.paseo, request.agentId).catch(note("받은 지침 적기"));
      return { ...request, appendSystemPrompt: [...(request.appendSystemPrompt ?? []), GUIDE], tools: [...request.tools, ...tools] };
    } catch (error) { note("도구 붙이기")(error); }
  });
  // 비서로 만드는 대화에서는 우리 도구를 부를 때마다 묻지 않게 한다.
  server.addHook("agent.create.before", async ({ request }) => (request.metadata?.["ez.role"] ?? markedRole(request.config.systemPrompt)) === "secretary" ? { ...request, config: allow(request.config, tools.map(tool => tool.name)) } : undefined);
  server.addHook("agent.turn.before", async (_input, context) => wake(context.paseo).catch(note("깨우기")));
  server.addHook("agent.turn.after", async ({ agent }, context) => brief.turnEnded(context.paseo, agent.id).catch(note("브리핑 끝내기")));

  // 예약 작업은 화면을 보고 있을 때만 읽는다. 5분마다, 그리고 차례가 지난 것이 있으면 다시.
  let readAt = 0, reading = false;
  function refreshSchedules(now = false) {
    const stale = Date.now() - readAt > (store.day().schedules.some(one => Date.parse(one.at) < Date.now()) ? 30_000 : 300_000);
    if (reading || !store.watchers() || !now && !stale) return;
    reading = true; readAt = Date.now(); void readSchedules().then(store.putSchedules, note("예약 작업")).finally(() => { reading = false; });
  }

  function tick() {
    try {
      const now = new Date().toISOString(), offset = offsetNow(), { ledger, due } = takeDue(store.get(), now, offset);
      const kept = store.put(tidy(ledger, now)); // 먼저 적고 보낸다. 그 사이 꺼져도 두 번 울리지 않는다.
      if (kept) for (const one of due) void server.notifications.send({ title: `알림: ${one.text}`, body: noticeBody(one, offset), key: `${one.id}:${one.nextDueAt}`.slice(-128), open: { type: "screen", screenId: "main", params: { list: "sched" } } }).then(({ status }) => { if (status === "rate_limited") throw new Error(status); }).catch(error => { note("알림")(error); unsent(one.id); });
      if (paseo) { void brief.expire(paseo).catch(note("브리핑")); if (briefDue(store.get(), now, offset)) void brief.start(paseo, true); }
      refreshSchedules();
    } catch (error) { note("때 보기")(error); }
  }
  /** 보내지 못한 한 번짜리 알림은 목록에 그렇게 남긴다. */
  const unsent = (id: string) => store.put({ ...store.get(), reminders: store.get().reminders.map(one => one.id === id && one.state === "sent" ? { ...one, state: "missed" as const } : one) });
  const timer = setInterval(tick, 5000); tick();
  return () => clearInterval(timer);
}
