import { randomUUID } from "node:crypto";
import { defineAgentTool, type PluginServerContext } from "@getpaseo/plugin/server";
import { z } from "zod";
import {
  answerChannel, applyLines, channelCard, channelHistory, channelOf, CHANNEL_CARD_KEY, CHANNEL_CARD_KIND, CHIEF_CHANNEL, listChannels, proposalChange,
  watchChannels, writeChannels, type ChannelCard, type ChannelChange,
} from "../../shared/record";
import { makeChannelText } from "../../shared/roles.gen";
import { currentWord, refusal } from "../consent";
import { seatOf } from "../roles";
import { change, type Paseo, type Snapshot } from "../store";
import { channelSessions } from "./channel-reopen";
import { channelAt, channelContent, readChannelHistory, readChannels, saveChannels } from "./channel-store";

const storedCard = channelCard.extend({
  sourceAt: z.number(), shown: z.number().nullable(), state: z.enum(["pending", "saved", "canceled"]),
});
type StoredCard = z.output<typeof storedCard>;
const readCard = (raw: unknown) => storedCard.safeParse(raw).data;
const errorText = (error: unknown) => error instanceof Error ? error.message : String(error);
const no = (error: unknown) => ({ isError: true, text: errorText(error) });
const invalidWords = "이 답변에 직접 하신 글을 통째로 옮겨 주세요.";

/** 보인 제안에 대한 짧고 분명한 말씀만 저장에 쓴다. */
export function channelYes(said: string, op: "create" | "edit") {
  if (refusal(said)) return false;
  const words = said.trim().replace(/[.!。]+$/, "").trim().replace(/\s+/g, " ");
  const prefix = /^(?:(?:네|응)[, ]+)?(?:(?:이대로|그대로|추천대로|이 채널을?|이 지침을?|그 지침을?|지침을?) )?/;
  const order = words.replace(prefix, "");
  return /^(?:저장(?:해(?: ?줘| ?주세요)?|하세요|하자)|save(?: it)?)$/i.test(order) ||
    (op === "create"
      ? /^(?:만들(?:어(?: ?줘| ?주세요)?|자|어라)|등록(?:해(?: ?줘| ?주세요)?|하세요)|create(?: it)?)$/i.test(order)
      : /^(?:넣(?:어(?: ?줘| ?주세요)?|으세요)|적용(?:해(?: ?줘| ?주세요)?|하세요)|apply(?: it)?)$/i.test(order));
}

function secretaryChannel(agent: Snapshot) {
  if (agent.archivedAt || seatOf(agent.labels ?? {}, agent.metadata ?? {})?.role !== "secretary") {
    throw new Error("비서 대화의 채널 제안만 처리할 수 있습니다.");
  }
  return channelOf(agent.metadata);
}

function draftChange(view: ReturnType<typeof readChannels>, proposal: ChannelCard["change"], own: string, base?: number): Extract<ChannelChange, { op: "create" | "edit" }> {
  if (proposal.op === "create") return proposal;
  if (own !== CHIEF_CHANNEL && proposal.id !== own) throw new Error("다른 채널의 지침은 총괄비서에서 제안합니다.");
  const row = channelAt(view, proposal.id);
  if (!row) throw new Error("그 번호의 채널이 없습니다.");
  if (row.revision !== base) throw new Error("채널의 판이 바뀌었습니다. 다시 읽고 저장해 주세요.");
  return { op: "edit", id: row.id, guide: applyLines(row.guide, proposal.lines) };
}

export function channelTools(server: PluginServerContext, sessions = channelSessions()) {
  const watchers = new Set<(view: ReturnType<typeof readChannels>) => void>();
  const turns = new Map<string, string | null>();
  const note = (error: unknown) => console.error("[채널]", error);
  async function published(paseo: Paseo, saved: ReturnType<typeof saveChannels>) {
    for (const push of watchers) push(saved.view);
    if (saved.changed) await sessions.saved(paseo, saved.changed);
    return saved.result;
  }
  async function answer(paseo: Paseo, id: string, cardId: string, choice: "save" | "cancel", said?: string) {
    const word = said === undefined ? undefined : await currentWord(paseo, id, turns.get(id), said);
    if (said !== undefined && !word) throw new Error(invalidWords);
    let publishedSave: ReturnType<typeof published> | undefined;
    try {
      await change(paseo, id, (meta, agent) => {
        const own = secretaryChannel(agent), card = readCard(meta[CHANNEL_CARD_KEY]);
        if (!card || card.id !== cardId || card.state !== "pending" || card.shown === null) throw new Error("답을 기다리는 채널 제안이 아닙니다.");
        if (word && (word.at <= card.shown || !channelYes(word.text, card.change.op))) {
          throw new Error("제안을 보신 뒤에 이대로 저장하라는 말씀이 필요합니다.");
        }
        if (choice === "save") {
          const request = draftChange(readChannels(), card.change, own, card.base);
          publishedSave = published(paseo, saveChannels(card.base, request, card.id));
        }
        return { patch: { [CHANNEL_CARD_KEY]: { ...card, state: choice === "save" ? "saved" : "canceled" } }, out: null };
      });
    } catch (error) {
      if (!publishedSave) throw error;
      // 카드를 닫지 못해도 실제 저장을 알린다. 생성은 카드 번호, 고침은 기준 판으로 중복을 막는다.
      note(error);
    }
    return publishedSave ?? { canceled: true as const };
  }

  server.handle(listChannels, () => readChannels());
  server.handle(channelHistory, ({ channelId }) => readChannelHistory(channelId));
  server.handle(watchChannels, (_input, { push }) => {
    const send = async (view: ReturnType<typeof readChannels>) => {
      try { await push(view); } catch (error) { note(error); }
    };
    watchers.add(send);
    void send(readChannels());
    return () => { watchers.delete(send); };
  });
  server.handle(writeChannels, async ({ base, change }, { paseo }) => {
    try { return await published(paseo, saveChannels(base, change)); }
    catch (error) { return { problem: errorText(error) }; }
  });
  server.handle(answerChannel, async ({ agentId, cardId, choice }, { paseo }) => {
    try { return await answer(paseo, agentId, cardId, choice); }
    catch (error) { return { problem: errorText(error) }; }
  });
  server.addHook("agent.turn.before", async ({ agent, turnId }) => {
    if (agent.metadata["ez.role"] === "secretary") turns.set(agent.id, turnId);
    sessions.before(agent.id, turnId);
  });
  server.addHook("agent.turn.after", async ({ agent, turnId, outcome }, { paseo }) => {
    if (turns.get(agent.id) === turnId) turns.delete(agent.id);
    sessions.after(agent.id, turnId, outcome.kind === "canceled");
    if (outcome.kind === "completed" && agent.metadata[CHANNEL_CARD_KEY]) {
      try {
        const waiting = readCard(agent.metadata[CHANNEL_CARD_KEY]);
        if (waiting?.state === "pending" && waiting.shown === null) {
          const card = channelCard.parse(waiting);
          await paseo.agents.ref(agent.id).timeline.append({ type: "plugin", kind: CHANNEL_CARD_KIND, id: card.id, version: 1, data: card });
          await change(paseo, agent.id, meta => {
            const current = readCard(meta[CHANNEL_CARD_KEY]);
            return { ...(current?.id === card.id ? { patch: { [CHANNEL_CARD_KEY]: { ...current, shown: Date.now() } } } : {}), out: null };
          });
        }
      } catch (error) { note(error); }
    }
    void sessions.reopen(paseo, agent.id);
  });
  server.addHook("agent.close.after", async ({ agent }) => { turns.delete(agent.id); sessions.closed(agent.id); });
  server.addHook("agent.archive.after", async ({ agent }) => { turns.delete(agent.id); sessions.closed(agent.id); });

  const guide = defineAgentTool({
    name: "ez_channel_guide", title: "채널 만들고 고치는 법",
    description: "채널을 만들거나 고치거나, 이 채널의 일하는 법을 앞으로 바꾸라고 하시면 먼저 부른다. 지침과 현재 채널을 읽는다.",
    input: z.object({}),
    execute: (_input, { agent }) => {
      const view = readChannels();
      if ("problem" in view) return no(view.problem);
      const own = channelOf(agent.metadata);
      const rows = view.channels.filter(row => !row.hidden).map(row =>
        ({ id: row.id, name: row.name, revision: row.revision, guide: own === CHIEF_CHANNEL || row.id === own ? row.guide : row.guide.split("\n").slice(0, 2).join("\n") }));
      return {
        text: `${makeChannelText}\n\n공통 지침의 승인·업무 배치·챙기기·기억 규칙과 부딪히는 줄은 제안하지 않는다. 직접 하신 말씀으로만 ez_channel_propose를 부른다. said는 방금 하신 글 전체다. 새 채널은 base를 비운다. 고침의 base는 아래에서 고칠 채널의 revision이고, lines에는 1부터 세는 줄, 그 줄의 before 배열과 after 배열을 적는다. 저장은 버튼 또는 제안이 보인 뒤 하신 저장 말씀으로 ez_channel_save를 부른다.\n${JSON.stringify({ own, channels: rows, card: readCard(agent.metadata[CHANNEL_CARD_KEY]) })}`,
      };
    },
  });
  const propose = defineAgentTool({
    name: "ez_channel_propose", title: "채널 제안",
    description: "직접 하신 말씀을 받아 새 채널 또는 지침의 줄 단위 고침을 제안한다. 카드는 답이 끝난 뒤 보인다.",
    input: z.object({ base: z.number().int().nonnegative().optional(), said: z.string().min(1), change: proposalChange }),
    execute: async (input, { agent, paseo }) => {
      try {
        const word = await currentWord(paseo, agent.id, turns.get(agent.id), input.said);
        if (!word) return no(invalidWords);
        const card = await change(paseo, agent.id, (meta, now) => {
          const prev = readCard(meta[CHANNEL_CARD_KEY]);
          if (prev && word.at <= prev.sourceAt) throw new Error("이 말씀으로 이미 제안했습니다.");
          const view = readChannels(), base = input.change.op === "edit" ? input.base : undefined;
          const request = draftChange(view, input.change, secretaryChannel(now), base);
          const row = channelContent(view, base, request);
          const card: StoredCard = { id: randomUUID(), ...(base === undefined ? {} : { base }), name: row.name, said: word.text, chars: row.guide.length,
            change: input.change, sourceAt: word.at, shown: null, state: "pending" };
          return { patch: { [CHANNEL_CARD_KEY]: card }, out: channelCard.parse(card) };
        });
        return { text: `채널 제안을 냈습니다. 답이 끝나면 보입니다. 제안 번호 ${card.id}.`, structuredContent: card };
      } catch (error) { return no(error); }
    },
  });
  const save = defineAgentTool({
    name: "ez_channel_save", title: "채널 제안 저장",
    description: "이 대화에서 카드를 보신 뒤 실제로 만들거나 넣으라고 말씀하셨을 때만 저장한다.",
    input: z.object({ cardId: z.string().min(1), said: z.string().min(1) }),
    execute: async ({ cardId, said }, { agent, paseo }) => {
      try {
        const result = await answer(paseo, agent.id, cardId, "save", said);
        if (!("revision" in result)) return no("채널을 저장하지 못했습니다.");
        return { text: `채널을 저장했습니다. ${result.revision}판.`, structuredContent: result };
      } catch (error) { return no(error); }
    },
  });
  return { quiet: [guide, propose], save };
}
