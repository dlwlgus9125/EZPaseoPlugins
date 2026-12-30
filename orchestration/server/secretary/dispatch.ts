import { createHash } from "node:crypto";
import fs from "node:fs";
import { z } from "zod";
import { defineAgentTool, type PluginServerContext } from "@getpaseo/plugin/server";
import {
  CONSULTATION, answerKey, channelOf, configFor, dispatchAnswerKey, dispatchAnswerSchema, dispatchedPlanKey,
  dispatchReadyKey, dispatchSchema, itemSchema, planAnswerRpc, planPickSchema, type Answer, type StoredDoc,
} from "../../shared/record";
import { currentWord, directText, refusal, type Said } from "../consent";
import { storedDocs } from "../document";
import { emptyWork } from "../progress";
import { change, readAgent, type Meta, type Paseo, type Snapshot } from "../store";
import { nameSpace } from "./agents";
import { childId, isFolder } from "./handoff";
import { backRows, originalWords, otherWords, unseen } from "./words";

type Plan = Extract<StoredDoc, { kind: "plan" }>;
type Proposal = Plan & { dispatch: NonNullable<Plan["dispatch"]> };
type Pick = z.output<typeof planPickSchema>;
const receipt = (meta: Meta, id: string) => dispatchAnswerSchema.safeParse(meta[dispatchAnswerKey(id)]).data;
const ready = z.object({ at: z.number(), prior: z.array(z.string()) });
const plans = (docs: StoredDoc[]): Proposal[] => docs.filter((doc): doc is Proposal => doc.kind === "plan" && !!doc.dispatch);
const latest = (docs: StoredDoc[]) => [...new Map(plans(docs).map(doc => [doc.run, doc])).values()];
const keyOf = (doc: Proposal) => createHash("sha256").update(JSON.stringify(doc)).digest("hex");
const occupied = "이미 답했거나 계획서의 판이 바뀌었습니다.";
const notReady = "지금 답을 받을 수 있는 계획서가 아닙니다.";
const badWords = "이 대화에 직접 하신 글 전체를 확인하지 못했습니다.";
class BeforePlanShown extends Error {
  readonly reply: string;
  constructor(version: number) {
    super(`이 말씀은 계획서 ${version}판이 보이기 전에 들어왔습니다. 이 판은 승인을 기다립니다.`);
    this.reply = `${version > 1 ? "고친 계획서" : "계획서"}가 나왔습니다. 보시고 승인해 주세요.`;
  }
}
class CardApprovalRequired extends Error {}
const no = (text: string) => ({ isError: true, text });
const errorText = (error: unknown) => error instanceof Error ? error.message : String(error);
const spokenResult = (error: unknown) => error instanceof CardApprovalRequired
  ? {
      text: `지금 사용자께 답할 한 줄: ${error.message}\n이 한 줄만 적고 턴을 마칩니다. 계획서 도구를 다시 부르지 않습니다.`,
      structuredContent: { status: "card-approval-required", reply: error.message },
    }
  : error instanceof BeforePlanShown
  ? {
      text: `지금 사용자께 답할 한 줄: ${error.reply}\n이 한 줄만 적고 턴을 마칩니다. 계획서 도구를 다시 부르지 않습니다. 내부 판정: ${error.message}`,
      structuredContent: { status: "before-plan-shown", reason: error.message, reply: error.reply },
    }
  : no(errorText(error));

// 뜻은 그 판과 원문을 읽은 모델이 판단한다. 서버는 시작으로 읽기 위험한 신호를 막는다.
const question = /[?？]|(?:^|\s)(?:언제|왜|어떻게|얼마나|몇\s*시|무슨|뭐가)\s|(?:할까요|될까요|되나요|겠어요|인가요|됩니까|되나|될까|할까|있나요|주실래요|줄래요)(?=[\s.!。]|$)/u;
const negative = /(?:하지|해선|해서는|맡기지|넘기지|부탁드리지)\s*(?:마|말|않|못|안)|(?:^|\s)(?:안|못)\s*(?:승인|진행|시작|착수|해|맡기|맡겨|넘기|넘겨|부탁)|(?:^|\s)(?:안\s*됩|아닙니다|취소|보류|거절|거부|반대|중단|멈춰|그만)|(?:불가|불허)(?=[\s.!。]|$)|\b(?:not|never|don['’]?t|stop|cancel|reject)\b/iu;
const condition = /(?:만약|조건|전제|한해서|[가-힣]+(?:하면|되면|라면|으면|려면|된다면)|(?:^|[\s.!。])단\s*[,，:]|(?:맡기|넘기|부탁드리)면|(?:진행하|시작하|승인하|맡기|넘기|부탁하|부탁드리)기\s*전에)|\b(?:if|unless|provided|before|after|when)\b/iu;
const delay = /(?:나중에|내일|모레|다음\s*(?:주|달|번|에)|(?:오전|오후)\s*\d+\s*시에|저녁에|\d+\s*(?:분|시간)\s*(?:뒤|후)|기다려|미뤄|승인\s*받|(?:확인|검토)(?:하고\s*(?:나서\s*)?|\s*(?:후|뒤)에?\s*)(?:진행|시작|승인))|\b(?:later|tomorrow|wait|hold)\b/iu;
const scopeChange = /(?:[\p{L}\d]+\s*만\s*(?:먼저|승인|진행|시작|착수|처리|해|맡기|맡겨|넘기|넘겨|부탁)|(?:\d+\s*(?:번|단계)|앞부분|뒷부분|이\s*부분|절반)\s*(?:까지만|만)|일부만|말고|빼(?:고|면|\s*줘|\s*주세요)|제외|바꿔|바꾸|수정하고|수정해서)|\b(?:only|except|excluding|instead)\b/iu;
const quotedOrReported = /["'“‘「『]\s*(?:승인|진행|시작|착수|proceed|start)[^"'”’」』]*["'”’」』]|(?:한대|하래|했다(?:고|는데)|한다(?:고|는데)|하자고)(?=[\s.!。]|$)|\b(?:said|says)\b/iu;
const delegationOrder = /(?<![가-힣])(?:맡겨|넘겨)(?=[\s.!。,，]|$|주|줘|라|요)|(?<![가-힣])(?:맡기|넘기)(?:세요|십시오|자|겠습니다)|(?<![가-힣])(?:맡깁|넘깁)시다|(?<![가-힣])(?:맡길|넘길)[게께]요?(?=[.!。,，]|\s*$)/u;
const requestOrder = /(?<![가-힣])부탁\s*(?:해|드려|드리|드립니다|드릴|할게|합니다|하세요)/u;
const requestTarget = /팀장\s*(?:에게|한테|께)|업무\s*지휘\s*(?:에게|한테|께)|(?:이|그|이번|해당)\s*(?:일|업무|계획서?)|(?:계획서?|안|판)\s*대로|이대로|그대로/u;
const anotherRequest = /다른\s*(?:채널|비서)(?:에|에게|에서|한테)|물어(?:봐|보)|(?:계획서|계획)(?:를|을)?\s*(?:다시\s*)?(?:보여|설명해|작성|써|내\s*주)|(?:의견|조언|회신)(?:을|를)?\s*부탁/u;
const reportedDelegation = /["'“‘「『][^"'”’」』]*(?:맡겨|넘겨|부탁(?:해|드려|합니다))[^"'”’」』]*["'”’」』]|(?:맡기|넘기|부탁하|부탁드리)(?:래|라고\s*(?:했|하더|하네|하던)|라던데|랍니다)|(?:맡겨|넘겨|부탁해|부탁드려)\s*(?:주래|달래|달랍니다|달라고\s*(?:했|하더|하네|하던))/u;
const postponedDelegation = /(?:확인|검토|결정)(?:한\s*뒤|하고\s*나서|\s*(?:후|뒤)(?:에)?)/u;
const startOrder = /(?<![가-힣])(?:승인|진행|시작|착수|실행)(?:\s*(?:을|를))?\s*(?:하|해|합니다|합시다|시키|시켜|부탁|할[게께]|한다(?![가-힣]))|(?:이대로|그대로|그렇게|계획대로|바로)\s*(?:해(?!서)|하자|가자|갑시다|가\s*주세요)|\b(?:approve|proceed|go ahead|begin|start)\b/iu;
// “승인”, “네 바로 진행”처럼 서술어 없이 끝낸 말. 문장 전체가 이 낱말들일 때만 받는다. 자모(ㄱㄱ, ㅇㅋ)는 NFKC로 바뀐 글자로 적는다.
// “추천대로”만으로는 여쭘의 답인지 승인인지 알 수 없어 받지 않는다.
const agreed = String.raw`(?:네|넵|예|응|어|그래|그럼|좋아요?|좋네요?|좋습니다|오케이|오키|ok|ᄋᄏ|ᄋᄋ|이제|바로|모두|계획서?|\d+\s*판|이대로|그대로|계획대로|추천안?대로)`;
const shortOrder = new RegExp(String.raw`(?:^|[.!。\n])\s*(?:(?:${agreed}[\s,，]+)*(?:승인|진행|시작|착수|ᄀᄀ+|고고|go)(?:이?요)?|(?:${agreed}[\s,，]+)*(?:이대로|그대로|계획대로)(?:요)?)\s*(?=[.!。\n]|$)`, "iu");

export function spokenApproval(text: string, version?: number): boolean {
  const wording = text.normalize("NFKC");
  if (refusal(wording) || [question, negative, condition, delay, scopeChange, quotedOrReported].some(signal => signal.test(wording))) return false;
  const versions = wording.matchAll(/(?<![\d.])(\d+)\s*(?:판|버전)|\b(?:v(?:ersion)?\.?|revision)\s*(\d+)\b/giu);
  for (const named of versions) if (Number(named[1] ?? named[2]) !== version) return false;
  if (reportedDelegation.test(wording)) return false;
  if (startOrder.test(wording) || shortOrder.test(wording)) return true;
  if (anotherRequest.test(wording) || postponedDelegation.test(wording)) return false;
  return delegationOrder.test(wording) || (requestOrder.test(wording) && requestTarget.test(wording));
}

function requireSpokenApproval(word: Said, doc: Proposal) {
  if (!spokenApproval(word.text, doc.version)) throw new CardApprovalRequired("아직 시작하지 않았습니다. 시작하실 때 계획서에서 승인을 눌러 주세요.");
}

export async function prepareDispatch(docs: StoredDoc[], input: {
  run?: string; said?: string; size?: string; where?: string; output?: string[]; keep?: string[]; found?: string[]; traits?: string[];
}, meta: Meta, ref: ReturnType<Paseo["agents"]["ref"]>) {
  const before = input.run && latest(docs).find(doc => doc.run === input.run);
  if (input.run && !before) return occupied;
  if (before && (before.opened || ["yes", "no"].includes(receipt(meta, before.id)?.answer.choice ?? ""))) return occupied;
  const where = input.where ?? (before ? before.dispatch.where : undefined);
  if (!where || !isFolder(where)) return "일할 폴더에 이 PC에 있는 전체 경로를 적어 주세요.";
  const source = before ? before.dispatch : undefined;
  const original = await originalWords(ref, source?.words[0] ?? input.said, source?.start, true);
  if (!original) return "업무를 시작한 말씀의 앞부분이나 한 문장을 said에 그대로 적어 주세요. 글자·숫자 열 자 이상, 그보다 짧은 글은 전체를 적습니다.";
  const corrections = plans(docs).filter(doc => doc.run === input.run).flatMap(doc => {
    const answer = receipt(meta, doc.id)?.answer;
    return answer?.choice === "fix" && !answer.said && answer.text ? [{ text: answer.text, at: Date.parse(answer.at) }] : [];
  });
  const words = [...original.words, ...corrections].sort((a, b) => a.at - b.at).map(word => word.text);
  const checked = dispatchSchema.safeParse({ ...input, where, words, start: original.start });
  return checked.data ?? "비서의 계획서에 size, output, keep, found를 채워 주세요. 지킬 것과 알아낸 것이 없으면 빈 목록을 적습니다.";
}

function pendingPlan(meta: Meta, agent: Snapshot, docId?: string, spoken = false) {
  if (agent.archivedAt || meta["ez.role"] !== "secretary" || meta[CONSULTATION] || meta["ez.work"]?.state === "stopped") throw new Error(notReady);
  const waiting = latest(storedDocs(meta["ez.docs"])).filter(doc => !doc.opened && !receipt(meta, doc.id));
  const ambiguous = "답할 계획서를 하나로 정할 수 없습니다. 카드에서 답해 주세요.";
  const doc = docId ? waiting.find(one => one.id === docId) : waiting.length === 1 ? waiting[0] : undefined;
  if (!doc) throw new Error(docId ? occupied : ambiguous);
  if (!doc.shown) throw new Error(notReady);
  if (spoken && waiting.length !== 1) throw new Error(ambiguous);
  return doc;
}

async function hasUnansweredDirect(paseo: Paseo, id: string, doc: Proposal, agent: Snapshot) {
  const ref = paseo.agents.ref(id), shown = Date.parse(doc.shown!);
  // 대기열에서 빠지기 전에 타임라인에 기록된다. 이 순서로 두 곳을 읽는다.
  const { items } = await ref.queue.list();
  if (items.some(item => item.sender.kind === "user" && Date.parse(item.enqueuedAt) > shown &&
    directText({ type: "user_message", clientMessageId: item.id, text: item.text }) !== undefined)) return true;
  const page = await ref.timeline.refetch({ direction: "tail", limit: 1, wholeTurns: true });
  const now = page.agent ?? agent;
  const active = now.activeTurn?.turnId;
  if (!active && now.status !== "initializing" && now.status !== "running") return false;
  return page.entries.some(({ item, turnId, timestamp }) => (active ? turnId === active : true) &&
    Date.parse(timestamp) > shown && directText(item) !== undefined);
}

async function reviewOf(paseo: Paseo, id: string, doc: Proposal, word: Said) {
  const ref = paseo.agents.ref(id);
  // 전달된 입력은 타임라인에 적힌 뒤 대기열에서 빠진다.
  const { items } = await ref.queue.list();
  const waiting = items.filter(one => one.sender.kind === "user" && one.id !== word.id && Date.parse(one.enqueuedAt) <= word.at)
    .map(one => ({ id: one.id, text: one.text }));
  const later: { id?: string; text: string }[] = [];
  let sawWord = false;
  for await (const { item } of backRows(ref)) {
    if (item.type === "plugin" && item.kind === "ez-document" && item.id === doc.id) {
      if (!sawWord) break;
      const delivered = new Set(later.map(one => one.id));
      const words = [...later.reverse(), ...waiting.filter(one => !delivered.has(one.id))];
      const review = createHash("sha256").update(JSON.stringify([id, keyOf(doc), word, words])).digest("hex");
      return { review, words };
    }
    const text = directText(item);
    if (text === undefined || item.type !== "user_message") continue;
    const messageId = item.clientMessageId ?? item.messageId;
    if (messageId === word.id && text === word.text) sawWord = true;
    else later.push({ id: messageId, text });
  }
  throw new Error("계획서 뒤의 말씀을 확인할 수 없습니다. 카드에서 답해 주세요.");
}

/** 카드가 실제로 붙은 뒤, 그 이전에 줄을 섰거나 이미 전달된 말씀을 답에서 뺀다.
 * 한 말씀은 기록된 뒤에 대기열을 떠난다. 대기열을 먼저 읽어 두 곳 사이에 빠지지 않게 한다. */
export async function readyDispatch(paseo: Paseo, id: string, ids: string[]) {
  if (!ids.length) return;
  const ref = paseo.agents.ref(id), at = Date.now();
  const { items } = await ref.queue.list();
  const page = await ref.timeline.refetch({ direction: "tail", limit: 1, wholeTurns: true });
  const prior = [...new Set([...items.map(item => item.id), ...page.entries.flatMap(({ item }) =>
    item.type === "user_message" && item.clientMessageId ? [item.clientMessageId] : [])])];
  await change(paseo, id, () => ({ patch: Object.fromEntries(ids.map(doc => [dispatchReadyKey(doc), { at, prior }])), out: null }));
}

function firstMessage(doc: Proposal) {
  const { input, dispatch } = doc;
  const list = (title: string, lines: readonly string[]) => `## ${title}\n${lines.length ? lines.map(line => "- " + line).join("\n") : "없음"}`;
  return [
    "승인받은 계획서입니다. 이 계획대로 바로 시작합니다. 같은 계획을 다시 승인받지 않습니다. 계획을 바꾸거나 승인에 없던 삭제, 배포, 외부 전송, 추가 비용이 필요해지면 먼저 질문이나 새 계획서를 내고 답을 기다립니다.",
    `# ${input.title}\n계획서 ${doc.version}판 · ${dispatch.size === "lead" ? "팀장" : "업무 지휘"}`,
    list("정한 것", [...input.summary, ...(input.changed ? [input.changed] : [])]),
    list("나눠 맡길 일", input.steps.map(step => [`${step.item}. ${step.title} (${step.owner})`, ...(step.stage ? [`단계: ${step.stage}`] : []), ...(step.after?.length ? [`앞일: ${step.after.join(", ")}`] : []), ...(step.back ? [`돌아갈 일: ${step.back}`] : []), ...step.acceptance.map(line => `완료 기준: ${line}`)].join("\n  "))),
    list("결과물", dispatch.output), list("지킬 것", dispatch.keep), list("지금까지 알아낸 것", dispatch.found),
    list("승인하면 함께 허락되는 것", input.grants), list("되묻는 경우", input.askIf),
    `## 일할 폴더\n${dispatch.where}`, `## 하신 말씀\n${dispatch.words.join("\n\n")}`,
  ].join("\n\n");
}

async function openPlan(paseo: Paseo, agent: Snapshot, doc: Proposal, answer: Answer) {
  const id = childId(agent.id, doc.run, doc.id), digest = keyOf(doc);
  const source = { agentId: agent.id, doc: doc.id, digest };
  const ref = paseo.agents.ref(id);
  let child = await readAgent(paseo, id);
  if (!child) {
    if (!isFolder(doc.dispatch.where)) throw new Error("계획서의 일할 폴더를 열 수 없습니다.");
    const { config } = await paseo.config.get() as any;
    const role = doc.dispatch.size, made = configFor(role, config?.agentProfiles ?? [], agent)!;
    const plan = { id: doc.id, version: doc.version, run: doc.run, kind: "plan", at: doc.at, shown: doc.shown!, input: doc.input };
    const items = doc.input.steps.map(step => itemSchema.parse({ ...step, who: step.owner }));
    const metadata = {
      "ez.role": role, "ez.run": doc.run, "ez.channel": channelOf(agent.metadata), "ez.from": { agentId: agent.id, doc: doc.id },
      [dispatchedPlanKey]: source, "ez.docs": [plan], [answerKey(plan.id)]: answer,
      "ez.work": { ...emptyWork(doc.run, "0", answer.at), items, title: doc.input.title, line: "승인받은 계획서" },
      ...(doc.dispatch.traits ? { "ez.traits": doc.dispatch.traits } : {}),
    };
    try {
      // 첫 글은 고정 번호로 따로 보낸다. 만들기 도중 실패해도 다른 번호의 대화를 만들지 않는다.
      await paseo.agents.create({ agentId: id, cwd: doc.dispatch.where, title: doc.input.title, config: made, metadata });
    } catch (error) {
      child = await readAgent(paseo, id);
      if (!child) throw error;
    }
  }
  if (child && (child.metadata?.[dispatchedPlanKey]?.digest !== digest || child.metadata?.[dispatchedPlanKey]?.doc !== doc.id)) {
    throw new Error("승인하신 판과 맡을 대화가 일치하지 않습니다.");
  }
  const messageId = `ez-dispatch-start-${id}`;
  const page = await ref.timeline.refetch({ direction: "tail", limit: 200 });
  if (!page.entries.some(({ item }) => item.type === "user_message" && item.clientMessageId === messageId)) {
    if (!isFolder(doc.dispatch.where)) throw new Error("계획서의 일할 폴더를 열 수 없습니다.");
    await ref.send(firstMessage(doc), { activeTurnBehavior: "queue", messageId, ...unseen(otherWords) });
  }
  void nameSpace(paseo, id, doc.input.title).catch(() => {});
  return id;
}

export function dispatchPlans(server: PluginServerContext) {
  const turns = new Map<string, string | null>();
  const working = new Map<string, Promise<{ opened?: string; problem?: string }>>();
  const workKey = (id: string, doc: string) => `${id}/${doc}`;

  function finish(paseo: Paseo, id: string, docId: string) {
    const key = workKey(id, docId);
    const pending = working.get(key);
    if (pending) return pending;
    const job = change(paseo, id, (meta, agent) => {
      const doc = latest(storedDocs(meta["ez.docs"])).find(one => one.id === docId), result = receipt(meta, docId);
      return doc && result && result.digest === keyOf(doc) && !doc.opened && !result.notified ? { out: { doc, result, agent } } : { out: null };
    }).then(async live => {
      if (!live) return {};
      const { doc, result, agent } = live;
      try {
        if (result.answer.choice === "yes") {
          const opened = await openPlan(paseo, agent, doc, result.answer);
          await change(paseo, id, meta => ({
            patch: { "ez.docs": storedDocs(meta["ez.docs"]).map(one => one.id === doc.id ? { ...one, opened } : one) }, out: null,
          }));
          return { opened };
        }
        if (result.answer.choice === "fix" && !result.answer.said) {
          await paseo.agents.ref(id).send(`[계획서에 보내신 고칠 것] ${doc.id} · run ${doc.run}\n${result.answer.text}`, {
            activeTurnBehavior: "queue", messageId: `ez-dispatch-fix-${doc.id}`,
          });
          await change(paseo, id, () => ({ patch: { [dispatchAnswerKey(doc.id)]: { ...result, notified: true } }, out: null }));
        }
        return {};
      } catch (error) {
        console.error("[계획서 답 처리]", error);
        if (result.answer.choice === "yes") {
          // 이미 연 대화나 결과를 확인할 수 없는 만들기는 같은 번호로만 복구한다.
          const child = await readAgent(paseo, childId(id, doc.run, doc.id));
          if (!child && !/outcome_unknown|timeout|closed|disconnect/i.test(String(error))) {
            await change(paseo, id, meta => ({
              ...(receipt(meta, doc.id)?.digest === result.digest ? { patch: { [dispatchAnswerKey(doc.id)]: null } } : {}), out: null,
            }));
          }
        }
        return { problem: errorText(error) };
      }
    }).finally(() => working.delete(key));
    working.set(key, job);
    return job;
  }

  async function spokenWord(paseo: Paseo, id: string, meta: Meta, doc: Proposal, said?: string) {
    const boundary = ready.safeParse(meta[dispatchReadyKey(doc.id)]).data;
    if (!boundary) throw new Error(notReady);
    const word = await currentWord(paseo, id, turns.get(id), said);
    if (!word?.id) throw new Error(badWords);
    if (word.at <= boundary.at || boundary.prior.includes(word.id)) throw new BeforePlanShown(doc.version);
    return word;
  }

  async function answer(paseo: Paseo, id: string, docId: string | undefined, pick: Pick, said?: string, review?: string) {
    const accepted = await change(paseo, id, async (meta, agent) => {
      const doc = pendingPlan(meta, agent, docId, said !== undefined);
      if (said === undefined && pick.choice === "yes" && await hasUnansweredDirect(paseo, id, doc, agent)) {
        throw new Error("비서의 답이 끝난 뒤 다시 승인해 주세요.");
      }
      if (said !== undefined) {
        const word = await spokenWord(paseo, id, meta, doc, said);
        if (pick.choice === "yes") {
          requireSpokenApproval(word, doc);
          if (!review || review !== (await reviewOf(paseo, id, doc, word)).review) {
            throw new Error("ez_plan_context에서 이번 말씀과 계획서 뒤의 말씀을 다시 읽고 판단해 주세요.");
          }
        }
      }
      const text = said === undefined ? ("text" in pick ? pick.text : undefined) : said;
      const result = { digest: keyOf(doc), answer: { choice: pick.choice, ...(text === undefined ? {} : { text }), at: new Date().toISOString(), ...(said === undefined ? {} : { said: true }) } };
      return { patch: { [dispatchAnswerKey(doc.id)]: result }, out: doc.id };
    });
    return finish(paseo, id, accepted);
  }

  server.handle(planAnswerRpc, async ({ agentId, docId, pick }, { paseo }) => {
    try { return await answer(paseo, agentId, docId, pick); }
    catch (error) { return { problem: errorText(error) }; }
  });
  server.addHook("agent.turn.before", async ({ agent, turnId }) => {
    if (agent.metadata["ez.role"] === "secretary") turns.set(agent.id, turnId);
  });
  server.addHook("agent.turn.after", async ({ agent, turnId }) => {
    if (turns.get(agent.id) === turnId) turns.delete(agent.id);
  });
  server.addHook("agent.close.after", async ({ agent }) => { turns.delete(agent.id); });

  const context = defineAgentTool({
    name: "ez_plan_context", title: "계획서 뒤의 말씀 읽기",
    description: "답을 기다리는 계획서에 대한 말 승인, 반응, 미루기나 조건의 안내를 확인합니다. 승인이라면 답할 판, 방금 직접 하신 말씀, 그 계획서 뒤의 직접 말씀을 읽습니다. card-approval-required면 reply만 그대로 답합니다. 지금 판 전체를 조건 없이 바로 시작하라는 승인인지 말씀 원문과 계획을 읽고 판단하세요. 앞선 물음과 다른 이야기는 계획을 바꾸지 않습니다. 고칠 것이 있었으면 그대로 시작하지 않고 반영한 새 판을 냅니다. 그대로 시작해도 될 때만 review를 ez_plan_answer의 yes에 옮깁니다.",
    input: z.object({}),
    execute: async (_input, { paseo, agent }) => {
      try {
        const now = await readAgent(paseo, agent.id);
        if (!now) throw new Error(notReady);
        const meta = now.metadata ?? {}, doc = pendingPlan(meta, now, undefined, true);
        const word = await spokenWord(paseo, agent.id, meta, doc);
        requireSpokenApproval(word, doc);
        const { review, words } = await reviewOf(paseo, agent.id, doc, word);
        const data = { doc: doc.id, version: doc.version, plan: doc.input, dispatch: doc.dispatch, said: word.text, earlier: words.map(one => one.text), review };
        return { text: JSON.stringify(data), structuredContent: data };
      } catch (error) { return spokenResult(error); }
    },
  });
  const tool = defineAgentTool({
    name: "ez_plan_answer", title: "계획서 답",
    description: "이 대화에 직접 하신 말씀으로 비서가 낸 계획서에 답합니다. 분명한 승인만 yes, 고칠 글은 fix. 시작을 금하거나 이 일을 하지 않겠다는 뜻이면 그 턴에서 no로 기록합니다. 미루기나 반응은 no로 기록하지 않습니다. said에는 방금 하신 글 전체를 한 글자도 바꾸지 않고 적습니다. yes 전에 ez_plan_context를 읽고 그 판에 아직 반영하지 않은 수정이나 취소가 없을 때만 review를 넣습니다. 물음, 반응, 조건, 미루기, 추천대로는 승인이 아닙니다. card-approval-required면 reply 한 줄만 사용자께 답합니다.",
    input: z.object({ doc: z.string().optional(), said: z.string().min(1), choice: z.enum(["yes", "no", "fix"]), review: z.string().optional() }),
    execute: async ({ doc, said, choice, review }, { paseo, agent }) => {
      try {
        const result = await answer(paseo, agent.id, doc, choice === "fix" ? { choice, text: said } : { choice }, said, review);
        if (result.problem) return no(result.problem);
        return { text: result.opened ? "승인하신 계획대로 맡을 대화를 열었습니다." : choice === "no" ? "그만두었습니다." : "고칠 것을 받았습니다. 같은 run에 고친 계획서를 내세요." };
      } catch (error) { return spokenResult(error); }
    },
  });
  return {
    context, tool,
    restore(paseo: Paseo, agent: Snapshot) {
      const meta = agent.metadata ?? {};
      if (meta["ez.role"] !== "secretary" || agent.archivedAt || meta[CONSULTATION]) return;
      const current = latest(storedDocs(meta["ez.docs"]));
      void readyDispatch(paseo, agent.id, current.filter(doc => doc.shown && !doc.opened && !meta[dispatchReadyKey(doc.id)]).map(doc => doc.id)).catch(error => console.error("[계획서 게시 복구]", error));
      for (const doc of current) {
        const result = receipt(meta, doc.id);
        if (!doc.opened && result && (result.answer.choice === "yes" || result.answer.choice === "fix" && !result.answer.said && !result.notified)) {
          void finish(paseo, agent.id, doc.id).catch(error => console.error("[계획서 복구]", error));
        }
      }
    },
  };
}
