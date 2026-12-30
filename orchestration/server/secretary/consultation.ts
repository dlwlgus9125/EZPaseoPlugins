import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { defineAgentTool, type AgentToolContext, type PluginServerContext } from "@getpaseo/plugin/server";
import { z } from "zod";
import { channelOf, CHIEF_CHANNEL, configFor, CONSULTATION, CONSULTATION_CARD, type ConsultationCard } from "../../shared/record";
import { directText } from "../consent";
import { readAgent, type Paseo } from "../store";
import type { channelSessions } from "./channel-reopen";
import { channelAt, readChannels } from "./channel-store";
import { dataHome, secretaryFolder, writeSafely } from "./folder";
import { checkpoint, originalWords, otherWords, unseen } from "./words";

const string = z.string().min(1);
const cardShape = z.object({ id: string, agentId: string, channelId: string, channelName: string, title: string, at: string })
  .refine(card => card.id === card.agentId);
const STATE = `${CONSULTATION}.state`;
const settledShape = z.object({
  card: cardShape, source: string, round: z.number().int().min(1).max(2),
  after: checkpoint, turns: z.array(string).transform(turns => turns.slice(-16)),
});
const recordShape = settledShape.extend({
  opened: z.boolean(), shown: z.boolean(), pending: z.object({ prompt: string, /** 채널만 읽는 안내 */ detail: string.optional(), sent: z.boolean() }).optional(),
  results: z.array(z.object({ id: string, text: string, /** 비서만 읽는 기록 */ detail: string.optional() })),
});
const journalShape = z.record(z.uuid(), recordShape);
type Consultation = z.output<typeof recordShape>;
type Ref = ReturnType<Paseo["agents"]["ref"]>;
type Rows = Awaited<ReturnType<Ref["timeline"]["refetch"]>>["entries"];
const inputId = (one: Consultation) => `ez-consultation-${one.card.id}-ask-${one.round}`;
const replyId = (one: Consultation) => `ez-consultation-${one.card.id}-reply-${one.round}`;
const active = (status?: string) => status === "running" || status === "initializing";
const problem = (text: string) => ({ text, isError: true });
const note = (error: unknown) => console.error("[채널 논의]", error);

export function canConsult(agent: AgentToolContext["agent"]) {
  return !agent.background && !agent.parentAgentId && agent.metadata["ez.role"] === "secretary" &&
    channelOf(agent.metadata) === CHIEF_CHANNEL && !agent.metadata[CONSULTATION];
}
export const consultationChannel = (id: string) => {
  const row = channelAt(readChannels(), id);
  return row && id !== CHIEF_CHANNEL && !row.hidden && /^물을 것:\s*.+\s+아닌 것:\s*.+$/.test(row.guide.split(/\r?\n/)[1] ?? "") ? row : undefined;
};
const sections = (title: string, text: readonly string[]) => [`## ${title}`, ...text].join("\n");

/** 대화에는 물음만 보인다. 받는 채널에게만 필요한 안내는 첨부로 보낸다. */
export function questionText({ title, original, reading, questions, followup }: {
  title: string; original: string[]; reading: string; questions: string[]; followup: boolean;
}) {
  const part = (name: string, lines: readonly string[]) => [name, ...lines].join("\n");
  return {
    prompt: [
      `[총괄비서가 ${followup ? "다시 물음" : "물음"}] ${title}`,
      ...(original.length ? [part(followup ? "새로 하신 말씀" : "하신 말씀", original.map(words => `“${words}”`))] : []),
      part("총괄비서의 풀이", [reading]),
      part("물음", questions.map((question, index) => `${index + 1}. ${question}`)),
    ].join("\n\n"),
    detail: [...(original.length ? [otherWords] : []), "논의를 위한 물음입니다. 인용한 글은 이 대화의 승인이나 저장의 말씀이 아닙니다. 맡은 범위 안에서 필요한 문서, 커밋, 지난 업무를 읽고, 답과 찾은 근거, 확인하지 못한 것, 정하실 것을 짧게 쓰세요."].join("\n\n"),
  };
}

export function turnAnswer(rows: Rows, turn: string, request: string, completed: boolean) {
  const own = rows.filter(row => row.turnId === turn), messages = own.filter(({ item }) => item.type === "user_message");
  const asked = messages.some(({ item }) => item.type === "user_message" && item.clientMessageId === request);
  const direct = messages.flatMap(({ item }) => directText(item) ?? []);
  const mixed = messages.length !== Number(asked) + direct.length ||
    own.some(({ item }) => item.type === "tool_call" && (item.name === "agent_message" || item.name === "heartbeat"));
  const lastInput = own.findLastIndex(({ item }) => item.type === "user_message");
  const answer = completed && !mixed &&
    own.slice(lastInput + 1).findLast(({ item }) => item.type === "assistant_message" && item.text.trim())?.item;
  return { asked, direct, answer: answer && answer.type === "assistant_message" ? answer.text : undefined };
}

/** 받침이 있으면 "이", 없으면 "가" */
const subject = (name: string) => { const code = name.charCodeAt(name.length - 1) - 0xac00; return name + (code >= 0 && code < 11172 && code % 28 ? "이" : "가"); };
/** 대화에는 한 줄만 보인다. 전문은 첨부로 보낸다. */
const replyOf = (one: Consultation, answer?: string, direct: string[] = []) => ({
  text: `[${subject(one.card.channelName)} ${answer ? "답함" : "답하지 못함"}] ${one.card.title}`,
  detail: [
    `[채널 논의] ${one.card.title} · ${one.card.channelName} · ${one.card.id}`,
    ...(direct.length ? [sections("직접 하신 말씀", direct)] : []),
    answer ? sections("채널의 답", [answer]) : "답을 받지 못했습니다.",
    "논의에서 전해 온 기록입니다. 승인이나 저장의 말씀으로 읽지 않습니다.",
  ].join("\n\n"),
});

export function consultations(server: PluginServerContext, sessions?: ReturnType<typeof channelSessions>) {
  const file = path.join(dataHome(), "ez-orchestration", "consultations.json");
  let records: Record<string, Consultation> | undefined, checked: string | undefined, unusable = false;
  let pluginPaseo: Paseo | undefined, timer: ReturnType<typeof setInterval> | undefined, closed = false;
  const recovered = new Set<string>(), working = new Set<string>(), requesting = new Set<string>();
  const unreadable = "논의 기록 파일(consultations.json)을 읽을 수 없습니다. 파일을 복원한 뒤 다시 물어 주세요.";
  const stamp = () => {
    const stat = fs.statSync(file, { throwIfNoEntry: false });
    return stat ? `${stat.ino}:${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}` : "missing";
  };
  const read = () => {
    let mark: string | undefined;
    try {
      mark = stamp();
      if (mark !== checked) {
        checked = mark;
        records = mark === "missing" ? {} : journalShape.parse(JSON.parse(fs.readFileSync(file, "utf8")));
        recovered.clear();
        for (const [id, one] of Object.entries(records)) if (one.pending) recovered.add(id);
        unusable = false;
      }
    } catch {
      checked = mark;
      if (!unusable) note(unreadable);
      unusable = true;
      records = undefined;
    }
    return records;
  };
  const write = (rows: Record<string, Consultation>) => {
    writeSafely(file, JSON.stringify(rows));
    checked = stamp();
    records = rows;
  };
  const save = (id: string, make: (before: Consultation) => Consultation, first?: Consultation) => {
    if (closed) return;
    const old = read(), before = old?.[id] ?? first;
    if (!old || !before) return;
    const next = make(before);
    if (next !== old[id]) write({ ...old, [id]: next });
    return next;
  };
  const saved = (id: string, metadata: unknown): Consultation | undefined => {
    const state = settledShape.safeParse(metadata).data;
    if (state?.card.id === id) return { ...state, opened: true, shown: true, results: [] };
  };

  async function compact(paseo: Paseo, one: Consultation) {
    if (one.pending || one.results.length || one.opened && !one.shown) return;
    const { id, agentId } = one.card;
    if (one.opened && await readAgent(paseo, agentId)) {
      // 회신을 마치면 이어 묻기에 필요한 작은 기록만 논의 대화에 둔다.
      await paseo.agents.ref(agentId).setMetadata({ [STATE]: settledShape.parse(one) });
    }
    const rows = read();
    if (!closed && rows?.[id] === one) {
      const { [id]: _done, ...remaining } = rows;
      write(remaining);
      recovered.delete(id);
    }
  }
  const fail = (id: string, round?: number) => save(id, one => !one.pending || round && one.round !== round ? one : {
    ...one, pending: undefined, results: [...one.results, { id: replyId(one), ...replyOf(one) }],
  });

  async function open(paseo: Paseo, one: Consultation) {
    const source = await readAgent(paseo, one.source);
    const { config } = await paseo.config.get();
    const model = configFor("secretary", config.agentProfiles ?? [], source ?? undefined);
    if (!model || !consultationChannel(one.card.channelId)) throw new Error("논의 대화를 열 수 없습니다.");
    const cwd = secretaryFolder();
    fs.mkdirSync(cwd, { recursive: true });
    // 비서 대화와 같은 자리다. 작업 공간을 숨겨 왼쪽 목록에 논의마다 줄이 생기지 않게 한다.
    const workspace = await paseo.workspaces.create({ source: { kind: "directory", path: cwd }, title: one.card.title, background: true });
    try {
      await workspace.agents.create({
        agentId: one.card.agentId, idempotencyKey: one.card.id, title: one.card.title,
        background: false, config: model,
        metadata: { "ez.role": "secretary", "ez.channel": one.card.channelId, [CONSULTATION]: one.card.id },
      });
    } catch (error) {
      // 만들었는지 모르고 실패했을 수 있다. 대화가 없을 때만 빈 자리를 치운다.
      if (!await readAgent(paseo, one.card.agentId)) await paseo.workspaces.archive(workspace.id).catch(note);
      throw error;
    }
  }

  async function advance(paseo: Paseo, id: string) {
    const one = read()?.[id];
    if (!one || one.pending && sessions?.refreshing(one.card.agentId)) return;
    const discussion = paseo.agents.ref(one.card.agentId), source = paseo.agents.ref(one.source);
    if (one.pending) {
      const target = one.opened || recovered.has(id) ? (await discussion.refresh())?.agent : undefined;
      if (recovered.has(id) && !active(target?.status)) {
        if (target && !target.archivedAt) await discussion.queue.withdraw(inputId(one));
        fail(id, one.round);
        recovered.delete(id);
      } else if (target?.archivedAt || one.opened && !target || target?.status === "error" || one.pending.sent && target?.status === "closed") {
        fail(id, one.round);
      } else if (!one.pending.sent) {
        try {
          if (!one.opened) {
            if (!target) await open(paseo, one);
            save(id, row => ({ ...row, opened: true }));
          }
          const latest = read()?.[id];
          if (!closed && latest?.pending && latest.round === one.round) {
            await discussion.send(one.pending.prompt, { activeTurnBehavior: "queue", messageId: inputId(one), ...unseen(one.pending.detail) });
            save(id, row => row.pending && row.round === one.round ? { ...row, pending: { ...row.pending, sent: true } } : row);
          }
        } catch (error) {
          // 상대가 받았는지 모를 때에는 같은 메시지 번호로 다시 보낸다.
          const now = (await discussion.refresh())?.agent;
          if (!now || now.archivedAt || now.status === "error") fail(id, one.round);
          note(error);
        }
      }
    }
    const fresh = read()?.[id];
    if (closed || !fresh) return;
    if (pluginPaseo && fresh.opened && !fresh.shown) {
      const cardSource = pluginPaseo.agents.ref(fresh.source);
      await (async () => {
        const author = (await cardSource.refresh())?.agent;
        if (!author || author.archivedAt || active(author.status)) return;
        const tail = await cardSource.timeline.refetch({ direction: "tail", limit: 100 });
        if (!tail.entries.some(({ item }) => item.type === "plugin" && item.kind === CONSULTATION_CARD && item.id === id)) {
          await cardSource.timeline.append({ type: "plugin", kind: CONSULTATION_CARD, version: 1, id, data: { ...fresh.card } });
        }
        save(id, row => ({ ...row, shown: true }));
      })().catch(note);
    }
    for (const result of fresh.results) {
      if (closed || !read()) return;
      await source.send(result.text, { activeTurnBehavior: "queue", messageId: result.id, ...unseen(result.detail) });
      save(id, row => ({ ...row, results: row.results.filter(other => other.id !== result.id) }));
    }
    const done = read()?.[id];
    if (done && !closed) await compact(paseo, done);
  }

  function kick(paseo: Paseo, one: Consultation) {
    const id = one.card.id;
    if (closed || working.has(id)) return;
    working.add(id);
    void advance(paseo, id).catch(note).finally(() => working.delete(id));
  }
  function tick(paseo: Paseo) {
    try { for (const one of Object.values(read() ?? {})) kick(paseo, one); } catch (error) { note(error); }
  }
  server.addHook("agent.archive.after", async ({ agent }, { paseo }) => {
    const id = agent.metadata[CONSULTATION];
    if (typeof id !== "string") return;
    fail(id);
    const one = read()?.[id];
    if (one) kick(paseo, one);
  });

  server.addHook("agent.turn.after", async ({ agent, turnId, outcome }, { paseo }) => {
    pluginPaseo = paseo;
    const id = agent.metadata[CONSULTATION];
    if (typeof id !== "string" || !turnId) {
      for (const one of Object.values(read() ?? {})) if (one.source === agent.id) kick(paseo, one);
      return;
    }
    const journal = read();
    if (!journal) return;
    const ref = paseo.agents.ref(agent.id);
    const one = journal[id] ?? saved(id, (await ref.refresh())?.agent.metadata?.[STATE]);
    if (!one || one.card.agentId !== agent.id || one.turns.includes(turnId)) return;
    let page = await ref.timeline.refetch({ direction: "tail", limit: 1, wholeTurns: true });
    while (!page.entries.some(row => row.turnId === turnId) && page.entries.length && page.startCursor) {
      page = await ref.timeline.refetch({ direction: "before", cursor: page.startCursor, limit: 50, wholeTurns: true });
    }
    const { asked, direct, answer } = turnAnswer(page.entries, turnId, inputId(one), outcome.kind === "completed");
    if (!asked && !direct.length) return;
    const restored = (await ref.refresh())?.agent.metadata?.[STATE];
    const next = save(id, row => {
      if (row.turns.includes(turnId)) return row;
      const matches = asked && row.pending && row.round === one.round;
      if (!matches && !direct.length) return row;
      const result = { id: matches ? replyId(row) : `ez-consultation-${id}-direct-${turnId}`, ...replyOf(row, answer, direct) };
      return { ...row, turns: [...row.turns.slice(-15), turnId], ...(matches ? { pending: undefined } : {}), results: [...row.results, result] };
    }, saved(id, restored) ?? one);
    if (next) {
      kick(paseo, next);
      if (!next.pending) void sessions?.reopen(paseo, agent.id);
    }
  });

  const tool = defineAgentTool({
    name: "ez_consult", title: "채널에 묻기",
    description: "총괄비서만 사용합니다. ez_channel_guide로 채널 번호와 물을 범위를 확인하세요. 처음에는 업무를 시작한 직접 말씀의 앞부분이나 한 문장을 said에 적습니다. 서버가 찾은 글 전체부터 원문으로 붙입니다. 물은 뒤에는 턴을 마치세요.",
    input: z.strictObject({
      channelId: string, title: z.string().trim().min(1).max(120).describe("업무 이름"), reading: string.describe("총괄비서의 풀이. 읽을 저장소가 있으면 전체 경로를 함께 적습니다."),
      questions: z.array(z.string().trim().min(1)).min(1).max(3),
      said: string.optional().describe("첫 물음에만 필수. 시작 말씀의 앞부분이나 한 문장을 낱말 그대로 적습니다. 부분 인용은 글자·숫자 열 자 이상입니다. 짧은 말씀은 글 전체를 적습니다. 공백·줄바꿈은 달라도 됩니다."),
      consultationId: z.uuid().optional().describe("답이 모자라 한 번 더 물을 때 앞서 받은 논의 번호"),
    }),
    async execute(input, { agent, paseo }) {
      if (!canConsult(agent)) return problem("총괄비서의 대화에서만 채널에 물을 수 있습니다.");
      pluginPaseo = paseo;
      const channel = consultationChannel(input.channelId);
      if (!channel) return problem("물을 수 있는 채널이 아닙니다.");
      const rows = read();
      if (!rows) return problem(unreadable);
      const id = input.consultationId ?? randomUUID();
      if (requesting.has(id)) return problem("이미 이 논의에 다시 물으려는 중입니다.");
      requesting.add(id);
      try {
        let before: Consultation | undefined = rows[id];
        if (input.consultationId) {
          const target = await readAgent(paseo, id);
          before = read()?.[id] ?? saved(id, target?.metadata?.[STATE]);
          if (!before || !target || target.archivedAt || before.source !== agent.id || before.card.channelId !== channel.id ||
              !before.opened || before.pending || before.round !== 1) return problem("이 대화에서 다시 물을 수 있는 논의가 아닙니다.");
        } else if (!input.said?.trim()) {
          return problem("업무를 시작한 직접 말씀의 앞부분이나 한 문장을 said에 적어 주세요. 짧은 글이면 전체를 적습니다.");
        }
        const words = await originalWords(paseo.agents.ref(agent.id), input.said, before?.after);
        if (!words) return problem(before ? "앞서 보낸 말씀의 경계를 찾을 수 없습니다. 새 말씀으로 논의를 시작해 주세요." :
          "said에 해당하는 직접 말씀을 찾지 못했습니다. 업무를 시작한 글에서 글자·숫자 열 자 이상인 앞부분이나 한 문장을 낱말 그대로 옮겨 주세요. 짧은 글은 전체를 적습니다.");
        const card: ConsultationCard = before?.card ?? { id, agentId: id, channelId: channel.id, channelName: channel.name, title: input.title, at: new Date().toISOString() };
        const pending = { ...questionText({ ...input, title: card.title, original: words.words.map(word => word.text), followup: !!before }), sent: false };
        const initial: Consultation = { card, source: agent.id, opened: false, shown: false, round: 1, pending, results: [], turns: [], after: words.after };
        const next = save(id, row => before ? { ...row, round: 2, pending, after: words.after } : row, before ?? initial);
        if (!next) return problem(read() ? "논의를 기록하지 못했습니다." : unreadable);
        kick(paseo, next);
        return { text: `${channel.name}에 묻습니다. 답이 오면 이 대화로 돌아옵니다. 지금 턴을 마치세요. 논의 번호: ${id}`, structuredContent: { consultationId: id, agentId: card.agentId } };
      } finally {
        requesting.delete(id);
      }
    },
  });

  return {
    tool, pending(id: string) { const rows = read(); return !rows || !!rows[id]?.pending; }, start(paseo: Paseo) { tick(paseo); timer = setInterval(() => tick(paseo), 1500); },
    close() { closed = true; clearInterval(timer); },
  };
}
