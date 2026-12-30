// 넘기기. 사용자가 인계 제안에 "넘기기"를 누르면(또는 대화에서 넘기라고 하면) 맡을 대화를 연다.
// 확인이 두 번(넘기기 1/2, 계획서 2/2)인 것은 이 파일에만 있다. 여는 것은 에이전트가 아니라 여기서 한다.
import { createHash } from "node:crypto"; import fs from "node:fs"; import path from "node:path";
import { defineAgentTool, type AgentToolContext } from "@getpaseo/plugin/server";
import { z } from "zod";
import { answerKey, answerSchema, channelOf, configFor, readDocs, type Doc, type Entry, type StoredDoc } from "../../shared/record";
import { heard, NOT_YES, refusal, wordsOf } from "../consent";
import { storedDocs } from "../document";
import { emptyWork } from "../progress";
import { change, readAgent, type Meta, type Paseo, type Snapshot } from "../store";
import { listAll, nameSpace } from "./agents";
import { secretaryFolder } from "./folder";

type Handoff = Extract<StoredDoc, { kind: "handoff" }>;
const answerOf = (meta: Meta | null | undefined, doc: { id: string }) => answerSchema.safeParse(meta?.[answerKey(doc.id)]).data;

/** 고쳐 내는 제안은 이 대화에서 낸 것이어야 하고, 폴더는 적힌 그대로 카드에 보이므로 이 PC에 실제로 있어야 한다. */
export function handoffProblem(docs: StoredDoc[], { run, where }: { run?: string; where?: string }, meta: Meta = {}) {
  const before = docs.filter(doc => doc.kind === "handoff" && doc.run === run) as Handoff[];
  if (run && !before.length) return `이 대화에서 낸 제안의 번호가 아닙니다: ${run}. 새 제안이면 run을 비웁니다`;
  if (before.some(doc => doc.opened || answerOf(meta, doc)?.choice === "yes")) return "이미 넘긴 업무입니다. 새 제안이면 run을 비웁니다";
  if (where && (!isFolder(where))) return `이 PC에 없는 폴더입니다: ${where}. 전체 경로를 적거나 비웁니다`;
  return null;
}
/** 이 대화가 낸 제안들이 지금 어떤지. 카드에서 누른 답은 대화에 글로 남지 않아 비서가 모른다. 그래서 도구의 답에 붙인다. */
export function proposalsText(docs: StoredDoc[], meta: Meta = {}): string {
  const last = new Map(docs.filter(doc => doc.kind === "handoff").map(doc => [doc.run, doc as Handoff])), stateOf = (doc: Handoff) => doc.opened ? "넘김" : ({ yes: "넘기는 중", no: "그만둠" } as Record<string, string>)[answerOf(meta, doc)?.choice ?? ""] ?? "답을 기다림";
  return `지금 이 대화의 제안: ${[...last.values()].map(doc => `${doc.input.title}(${doc.id}) ${stateOf(doc)}`).join(", ")}`;
}
export const isFolder = (where: string) => path.isAbsolute(where) && !/^[\\/]{2}/.test(where) && fs.statSync(where, { throwIfNoEntry: false })?.isDirectory() === true;

const list = (title: string, items: readonly string[]) => `## ${title}\n${items.length ? items.map(item => `- ${item}`).join("\n") : "없음"}`;
/** 맡을 대화가 받는 첫 글 */
export const briefOf = ({ input }: Handoff) => [`인계 문서입니다. 비서가 사용자와 이야기해 정리했고, 사용자가 이 대화에 맡겼습니다. 허락받은 것은 맡기는 것까지입니다. 계획은 이 대화에서 따로 승인받습니다.`, `# ${input.title}`, `## 목표\n${input.goal}`, list("결과물", input.output), list("건드리지 않을 것", input.keep), list("알아낸 것", input.found), ...(input.where ? [`## 일할 폴더\n${input.where}`] : [])].join("\n\n");

/** 넘기기를 눌렀는데 아직 열지 않은 제안 */
export function toOpen(agent: { metadata?: Record<string, any> | null; archivedAt?: string | null }): Handoff[] {
  const meta = agent.metadata ?? {}; if (meta["ez.role"] !== "secretary") return [];
  return storedDocs(meta["ez.docs"]).filter((doc): doc is Handoff => doc.kind === "handoff" && !doc.opened && answerOf(meta, doc)?.choice === "yes");
}

/** 열 대화의 번호를 미리 정한다. UUID 꼴이어야 받아 준다. 같은 답이면 언제 다시 해도 같은 대화이고, 열지 못해 다시 누르면 새 번호다. */
export const childId = (secretary: string, run: string, answered: string) => createHash("sha256").update([secretary, run, answered].join(" ")).digest("hex").replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*/, "$1-$2-8$3-8$4-$5");
const opening = new Map<string, Promise<string | null>>();
/** 맡을 대화를 열고 그 번호를 준다. 열지 못하면 답을 지워 제안을 돌려놓고 null. 같은 업무는 동시에 불러도, 두 화면에서 누른 때가 달라도 한 번만 연다. 대화가 생긴 뒤에 적지 못했으면 답을 지우지 않는다. 다음에 볼 때 그 대화를 찾아 다시 적는다. */
function openFor(paseo: Paseo, agent: Snapshot, doc: Handoff, answered: string): Promise<string | null> {
  const key = `${agent.id} ${doc.run}`; let going = opening.get(key);
  if (!going) opening.set(key, going = open(paseo, agent, doc, answered).finally(() => opening.delete(key)));
  return going;
}
async function open(paseo: Paseo, agent: Snapshot, doc: Handoff, at: string): Promise<string | null> {
  let id: string;
  try { id = await start(paseo, agent, doc, at); }
  catch (error) {
    console.error("[넘기기]", error);
    await change(paseo, agent.id, () => ({ patch: { [answerKey(doc.id)]: null }, out: null })).catch(() => {});
    return null;
  }
  await change(paseo, agent.id, meta => ({ patch: { "ez.docs": storedDocs(meta["ez.docs"]).map(one => one.id === doc.id ? { ...one, opened: id } : one) }, out: null })).catch(error => console.error("[넘긴 대화 적기]", error));
  void nameSpace(paseo, id, doc.input.title).catch(error => console.error("[이름 맞추기]", error));
  return id;
}
async function start(paseo: Paseo, agent: Snapshot, doc: Handoff, at: string): Promise<string> {
  const { input, run } = doc, role = input.size, cwd = input.where ?? path.join(secretaryFolder(), run), prompt = briefOf(doc);
  // 카드에서 본 폴더가 그사이 없어졌으면 다른 곳에서 열지 않고 제안을 돌려놓는다.
  if (input.where ? !isFolder(cwd) : !/^r-[0-9a-z-]+$/.test(run)) throw new Error(`열 수 없는 자리: ${cwd}`);
  if (!input.where) fs.mkdirSync(cwd, { recursive: true });
  const { config } = await paseo.config.get() as any, made = configFor(role, config?.agentProfiles ?? [], agent)!;
  const selected = agent.metadata?.[`ez.handoff.traits.${doc.id}`];
  const metadata = { ...(Array.isArray(selected) && selected.every((id: unknown) => typeof id === "string") ? { "ez.traits": selected } : {}), "ez.role": role, "ez.run": run, "ez.channel": channelOf(agent.metadata), "ez.from": { agentId: agent.id, doc: doc.id }, "ez.work": { ...emptyWork(run, "0", at), title: input.title, line: "인계 문서를 읽는 중" } } as any;
  // 이 업무로 이미 연 대화가 있으면 그것이다. 열어 놓고 적지 못한 경우다.
  const already = (await listAll(paseo)).find(({ agent: one }) => one.metadata?.["ez.run"] === run && (one.metadata["ez.from"] as { agentId?: string } | undefined)?.agentId === agent.id); if (already) return already.agent.id;
  // 만드는 도중에 Paseo가 꺼졌다 켜지면 그 번호의 만들기는 늘 실패로 돌아온다. 대화가 이미 생겼으면 그것을 쓰고, 없으면 둘째 번호로 한 번 더 만든다.
  for (const attempt of [at, `${at} 2`]) {
    const id = childId(agent.id, run, attempt);
    try { await paseo.agents.create({ agentId: id, idempotencyKey: `ez-${run}-${id}`, cwd, title: input.title, config: made, prompt, metadata }); return id; }
    catch (error) {
      if (!await readAgent(paseo, id)) { if (attempt === at && /outcome_unknown/.test(String(error))) continue; throw error; }
      const { entries } = await paseo.agents.ref(id).timeline.refetch({ direction: "tail", limit: 1 }) as any; if (!entries.length) await paseo.agents.ref(id).send(prompt); // 첫 글을 받지 못한 채 꺼졌던 것
      return id;
    }
  }
  throw new Error("맡을 대화를 만들지 못했습니다");
}

const answered = (agent: { metadata?: Record<string, any> | null }, doc: Handoff): string => answerOf(agent.metadata, doc)!.at;
let watched: Paseo | null = null;
/** 답은 화면이 기록으로만 남기므로 대화 목록을 지켜본다. 켜질 때 이미 눌러 둔 것도 연다. paseo는 앱이 붙거나 대화가 돌 때 처음 받는다. */
export function watchHandoffs(paseo: Paseo) {
  if (watched) return; watched = paseo;
  const look = (agent: any) => { for (const doc of toOpen(agent)) void openFor(paseo, agent, doc, answered(agent, doc)); };
  const stop = paseo.agents.subscribe((update: any) => { if (update.agent) look(update.agent); });
  void listAll(paseo, { subscribe: {} }).then(entries => entries.forEach(entry => look(entry.agent)), error => { stop(); watched = null; console.error("[넘기기 지켜보기]", error); });
}

/** 비서 대화에서 말로 받은 답. 모델이 잘못 알아들을 수 있어 이 도구만은 미리 허락하지 않는다. 물을지는 그 대화의 권한 설정을 따른다. */
export const handoffTool = defineAgentTool({
  name: "ez_handoff", title: "넘기기", description: "사용자가 이 대화에서 인계 제안에 답했을 때만 부른다. yes 넘기기, no 그만두기.",
  input: z.object({ choice: z.enum(["yes", "no"]), said: z.string().min(1).describe("넘기거나 그만두라고 하신 글이나 문장을 통째로"), doc: z.string().optional().describe("제안 번호(handoff-2 꼴). 기다리는 제안이 하나면 생략") }),
  execute: async (input, { agent, paseo }: AgentToolContext) => {
    const at = new Date().toISOString(), words = await wordsOf(paseo, agent.id);
    const { doc, now, wrong } = await change<{ doc?: Doc; now?: Snapshot; wrong?: string }>(paseo, agent.id, (meta, now) => {
      const open = readDocs({ agent: { ...now, metadata: meta } } as Entry).filter((doc: Doc) => doc.kind === "handoff" && !doc.answer), doc = input.doc ? open.find(one => one.id === input.doc) : open.length === 1 ? open[0] : undefined;
      if (!doc) return { out: { wrong: open.length ? `어느 제안인지 doc에 적어 주세요: ${open.map(one => `${one.id} ${one.input.title}`).join(", ")}` : "답을 기다리는 인계 제안이 없습니다" } };
      const told = heard(words, doc, input.said); if (!told) return { out: { wrong: "제안을 보신 뒤에 온 글에서 그 말을 찾지 못했습니다. said에는 하신 글이나 문장을 통째로 옮깁니다. 답하지 않으셨으면 기다립니다" } }; if (input.choice === "yes" && (refusal(input.said) || refusal(told))) return { out: { wrong: NOT_YES } };
      return { patch: { [answerKey(doc.id)]: { choice: input.choice, text: told, at, said: true } }, out: { doc, now } };
    });
    if (!doc) return { isError: true, text: wrong! };
    if (input.choice === "no") return { text: "그만두었습니다." };
    const opened = await openFor(paseo, now!, doc as Doc & Handoff, at), { metadata } = await readAgent(paseo, agent.id) ?? {};
    return opened ? { text: `넘겼습니다. 맡을 대화가 열렸습니다: ${doc.input.title}\n${proposalsText(storedDocs(metadata?.["ez.docs"]), metadata ?? {})}` } : { isError: true, text: `맡을 대화를 열지 못했습니다: ${doc.input.title}. 제안은 그대로 남아 있습니다.` };
  },
});
