// 비서: 접수, 넘기기, 넘긴 업무 읽기, 기억. 업무 쪽(index.server.ts, server/*.ts)과는 여기 내보낸 것으로만 만난다.
import { defineAgentTool, type AgentToolDefinition, type PluginServerContext } from "@getpaseo/plugin/server";
import { z } from "zod";
import { intakeText } from "../../shared/roles.gen";
import { watchHandoff, watchMemory, writeMemory } from "../../shared/rpc";
import { dropCare, watchCares } from "../../shared/rpc";
import { listAll, seat, seats } from "./agents";
import { careTool } from "./care-tool";
import { dropCareItem, watchCareRows } from "./care-view";
import { CHIEF_CHANNEL, listSeats, openSeat, rootOf } from "../../shared/record";
import { dispatchPlans } from "./dispatch";
import { handoffTool, watchHandoffs } from "./handoff";
import { editMemory, memoryTool, onMemory, readMemory, removeMemory, restoreMemory } from "./memory";
import { joinRecall, recalling, withRecall } from "./recall";
import { tellTool } from "./tell";
import { caring } from "./wake";
import { worksTool } from "./works";
import { consultations } from "./consultation";
import { channelTools } from "./channel-tools";
import { channelSessions } from "./channel-reopen";
import { channelAt, readChannels } from "./channel-store";
import { awake } from "../awake";
import { began, ended, resumeCut } from "../turns";
import type { Paseo } from "../store";

/** 접수 절차는 평소 글에 넣지 않고, 업무가 들어왔을 때 도구의 답으로만 준다. */
const intakeTool = defineAgentTool({ name: "ez_intake", title: "업무 접수", description: "직접 끝내기에 큰 일이 들어오면 시작하기 전에 부른다. 묻는 법과 넘기는 법을 돌려준다.", input: z.object({}), execute: () => ({ text: intakeText }) });

/** 비서의 자리를 차린다. quiet는 부를 때마다 묻지 않아도 되는 도구이고(넘기기는 여기에 넣지 않는다), tools는 비서 대화에만 붙는 도구다. furnish는 새 비서 대화의 설정에 압축 뒤 다시 읽을 글을 단다. */
export function secretary(server: PluginServerContext) {
  const sessions: ReturnType<typeof channelSessions> = channelSessions(id => consult.pending(id));
  const consult = consultations(server, sessions), channels = channelTools(server, sessions), dispatch = dispatchPlans(server);
  const note = (what: string) => (error: unknown) => console.error(`[${what}]`, error), care = caring(server), quiet: AgentToolDefinition[] = [intakeTool, worksTool, memoryTool, careTool(care), consult.tool, dispatch.context, ...channels.quiet], forget = recalling(); let joining: ReturnType<typeof setInterval> | undefined;
  // 앱도 대화도 없이 켜져도 스스로 붙어, 꺼진 동안의 일을 맞춰 본다.
  const self = awake(paseo => { const join = () => listAll(paseo).then(entries => joinRecall(paseo, entries)).catch(note("다시 읽을 글 붙이기")); joining = setInterval(join, 600_000); watchHandoffs(paseo); void listAll(paseo).then(entries => entries.forEach(({ agent }) => dispatch.restore(paseo, agent))).catch(note("계획서 복구")); consult.start(paseo); void join().then(() => care.start(paseo)).then(() => resumeCut(paseo)).catch(note("켜질 때")); /* 깨우는 글이 대화를 열기 전에 붙인다 */ }), meet = (paseo: Paseo) => { self.offer(paseo); };
  server.handle(watchHandoff, (_input, { paseo }) => meet(paseo));
  // 넘긴 업무의 대화와 그 아래만. 막 연 대화는 아직 장부에 없으므로 기록(ez.from)과 부모를 거슬러 본다.
  const mine = (agent: { background: boolean; parentAgentId: string | null; metadata: Record<string, any> }) => { if (agent.background) return false; if (agent.metadata["ez.from"]) return true; const seen = care.world(); return !!seen && !!agent.parentAgentId && !!seen.by[rootOf(seen, agent.parentAgentId)]?.from; };
  server.addHook("agent.turn.before", async ({ agent, turnId }, { paseo }) => { meet(paseo); care.began(agent.id, turnId); if (mine(agent)) began(agent.id, turnId, new Date().toISOString()); });
  server.addHook("agent.turn.after", async ({ agent, turnId, outcome }, { paseo }) => { ended(agent.id, turnId); await care.ended(paseo, agent.id, turnId, outcome.kind); });
  server.handle(openSeat, async ({ fresh, channelId = CHIEF_CHANNEL }, { paseo }) => {
    try {
      if (channelId !== CHIEF_CHANNEL) {
        const view = readChannels(), row = channelAt(view, channelId);
        if ("problem" in view) return { id: await seat(paseo, fresh, channelId, view.problem) };
        if (!row || row.hidden) return { problem: "열 수 있는 채널이 아닙니다." };
      }
      return { id: await seat(paseo, fresh, channelId) };
    } catch (error) { return { problem: error instanceof Error ? error.message : String(error) }; }
  });
  server.handle(listSeats, async ({ channelId }, { paseo }) => ({ rows: await seats(paseo, channelId) }));
  server.handle(watchMemory, (_input, { push }) => { void push({ items: readMemory() }); return onMemory(items => void push({ items })); });
  server.handle(watchCares, (_input, { push }) => watchCareRows(items => void push({ items })));
  server.handle(dropCare, ({ id }) => dropCareItem(id));
  server.handle(writeMemory, async ({ op, id, text, row, index }) => ({
    done: op === "restore" ? !!row && restoreMemory(row, index ?? 0) : !!id && (op === "remove" ? removeMemory(id) : !!text?.trim() && editMemory(id, { text: text.trim(), at: new Date().toISOString(), how: "edited" })),
  }));
  return { quiet, tools: [...quiet, handoffTool, dispatch.tool, tellTool, channels.save], channelSessions: sessions, furnish<C extends { provider: string; providerOptions?: any }>(config: C): C { const patch = withRecall(config.provider, config.providerOptions); return patch ? { ...config, providerOptions: { ...config.providerOptions, ...patch } } : config; }, close() { sessions.close(); consult.close(); self.close(); clearInterval(joining); care.close(); forget(); } };
}
