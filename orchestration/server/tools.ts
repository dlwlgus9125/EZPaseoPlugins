// 에이전트가 부르는 도구 둘: 진행 적기, 문서 내기. 규칙은 progress.ts와 document.ts에 있고 여기서는 대화의 기록과 잇는다.
import { defineAgentTool, type AgentToolContext } from "@getpaseo/plugin/server";
import { dispatchedPlanKey, docLabel, itemSchema, type Guide, type Work } from "../shared/record";
import { currentWord, heard, NOT_YES, notYet, refusal, saidPatch, waitingDoc, wordsOf } from "./consent";
import { asking, documentInput, lineOf, makeDoc, needsText, storedDocs } from "./document";
import { judgeMade } from "./made";
import { applyProgress, emptyWork, endedAtRest, following, plainProgressInput, progressInput, readWork, resumed, summary, warnings, workOf } from "./progress";
import { ID, newRun, seatFor } from "./roles";
import { handoffProblem, proposalsText } from "./secretary/handoff";
import { prepareDispatch, spokenApproval } from "./secretary/dispatch";
import { HALTED, halted } from "./stop";
import { change, readAgent, type Meta, type Snapshot } from "./store";

const refuse = (text: string) => ({ text, isError: true });
const seat = (agent: Snapshot, meta: Meta) => seatFor(agent.id, agent.labels ?? {}, meta);
const progressText = (work: Work) => [`적었습니다. ${summary(work)}`, ...warnings(work).map(line => `참고: ${line}`)].join("\n");

export const progressTool = defineAgentTool({
  name: "ez_progress", title: "진행 적기", description: "맡은 일의 상태와 나눠 맡긴 일의 목록을 적는다. 바뀐 것만 보낸다.", input: progressInput,
  execute: async (input, { agent, paseo }: AgentToolContext) => { if (await halted(paseo, agent.id)) return refuse(HALTED); const words = input.said ? await wordsOf(paseo, agent.id) : [];
    // 만든 파일의 경로는 그 일을 한 대화의 폴더에서 읽는다.
    const claims = (input.items ?? []).filter(row => row.state === "accepted" && row.made?.length), base = new Map<string, string>(); if (claims.length) { const items = workOf((await readAgent(paseo, agent.id))?.metadata?.["ez.work"], "-", "-", "-").items; for (const { item, agentId } of claims) { const id = agentId ?? items.find(row => row.item === item)?.agentId, cwd = id && (await readAgent(paseo, id).catch(() => null))?.cwd; if (cwd) base.set(item, cwd); } }
    return change(paseo, agent.id, async (meta, now) => {
    const mine = seat(now, meta), at = new Date().toISOString(); if (!mine) return { out: refuse("역할이 없는 대화입니다") };
    const work = workOf(meta["ez.work"], mine.run, mine.item, at); if (work.state === "stopped") return { out: refuse(HALTED) }; const seen = claims.map(row => ({ row, ...judgeMade(row.made, base.get(row.item) ?? now.cwd, work.items.find(one => one.item === row.item)?.fails ?? [], at) })), back = seen.filter(one => one.back);
    if (back.length) return { patch: { "ez.work": { ...work, items: back.reduce((items, { row, fail }) => items.some(one => one.item === row.item) ? items.map(one => one.item === row.item ? { ...one, fails: [...one.fails, fail!] } : one) : [...items, itemSchema.parse({ item: row.item, title: row.title, fails: [fail] })], work.items) } }, out: refuse(back.map(one => `items ${one.row.item}: ${one.back}`).join("\n")) };
    const given = { ...input, items: input.items?.map(row => { const note = seen.find(one => one.row === row)?.note; return note && row.result ? { ...row, result: `${row.result} · ${note}` } : row; }) };
    // 계획서는 답을 받아야 시작한다. 질문이 떠 있는 동안에는 상관없는 일을 맡길 수 있다.
    const asked = waitingDoc(now, meta), dispatched = !!meta[dispatchedPlanKey];
    const goes = input.state === "doing" || input.state === "reported" || (asked?.kind === "plan" || dispatched) && !!input.items?.some(row => row.state === "doing");
    let told = asked && input.said ? heard(words, asked, input.said) : undefined;
    if (asked && goes && dispatched && told) {
      const current = await currentWord(paseo, now.id, now.activeTurn?.turnId, told);
      if (told !== input.said || !current || current.at <= Date.parse(asked.shown ?? "") ||
          asked.kind === "question" && !asked.input.options.some(option => option.label === told)) told = undefined;
    }
    if (asked && goes && !told) return { out: refuse(dispatched && asked.kind === "question" ? "질문 카드에서 답하거나 이번 글에 선택지 이름 전체를 적어 주세요." : notYet(asked)) };
    if (asked?.kind === "plan" && goes && (dispatched ? !spokenApproval(told!, asked.version) : refusal(input.said!) || refusal(told!))) return { out: refuse(NOT_YES) };
    const said = asked && goes ? saidPatch(asked, told!, at) : {}, answered = { ...meta, ...said };
    const next = applyProgress(resumed(work, asking(now, answered) || dispatched && !!waitingDoc(now, answered)), given, at);
    return typeof next === "string" ? { out: refuse(next) } : { patch: { "ez.work": next, ...said }, out: { text: `${progressText(next)}${asked && !asked.answer && !goes ? `\n${docLabel(asked)}의 답을 기다리는 중입니다. 이 대화에서 말로 답하셨으면 state는 doing, said는 그 글이나 문장을 통째로 옮겨 적습니다` : ""}` } };
  }); },
});

/** 합격으로 적을 일을 맡은 대화가 쉬고 있으면 그 멈춘 때 */
async function restedOf(paseo: AgentToolContext["paseo"], id: string, input: { items?: { item: string; state?: string }[] }): Promise<Map<string, string>> {
  const done = (input.items ?? []).filter(row => row.state === "accepted"), rested = new Map<string, string>(); if (!done.length) return rested;
  const items = readWork((await readAgent(paseo, id))?.metadata?.["ez.work"])?.items ?? [];
  await Promise.all(done.map(async ({ item }) => {
    const held = items.find(row => row.item === item)?.agentId, child = held && held !== id ? await readAgent(paseo, held).catch(() => null) : null;
    if (child?.updatedAt && (child.status === "idle" || child.status === "closed")) rested.set(item, child.updatedAt);
  }));
  return rested;
}

export const plainProgressTool = (guide: Guide) => defineAgentTool({
  name: progressTool.name, title: "단계 적기", input: plainProgressInput,
  description: "다른 대화에 일을 맡기기 전에 목표와 끝까지의 모든 일을 단계로 적는다. 그 뒤에는 지금 하는 일과 바뀐 줄만 보낸다.",
  execute: async (input, { agent, paseo }: AgentToolContext) => { const rested = await restedOf(paseo, agent.id, input); return change(paseo, agent.id, (meta, now) => {
    if (seat(now, meta) || agent.background || now.labels?.["paseo.parent-agent-id"]) return { out: refuse("사용자가 연 역할 없는 대화에서 단계만 적는 도구입니다") };
    const old = readWork(meta["ez.work"]), at = new Date().toISOString();
    if (!old && (!input.title?.trim() || !input.items?.some(row => row.item !== "0"))) return { out: refuse("처음에는 title에 목표를, items에 끝까지의 일을 적어 주세요") };
    const work = old ?? emptyWork(newRun(), "0", at), next = applyProgress(work, following(work, input), at);
    if (typeof next === "string") return { out: refuse(next) };
    const key = `ez.guide.${ID}`;
    return { patch: { "ez.work": endedAtRest(next, rested, at), ...(meta[key]?.sha === guide.sha ? {} : { [key]: guide }) }, out: { text: progressText(next) } };
  }); },
});

export const documentTool = defineAgentTool({
  name: "ez_document", title: "문서 내기", input: documentInput,
  description: `사용자에게 문서를 낸다. 답변이 끝나면 카드로 보이고 사용자는 거기서 읽고 답한다. 같은 내용을 글로 또 쓰지 않는다. title과 함께 종류마다 아래 칸을 모두 채운다. 하나라도 빠지면 돌아온다.\n${needsText}`,
  execute: async (input, { agent, paseo }: AgentToolContext) => await halted(paseo, agent.id) ? refuse(HALTED) : change(paseo, agent.id, async (meta, now) => {
    const mine = seat(now, meta), at = new Date().toISOString(); if (!mine) return { out: refuse("역할이 없는 대화입니다") };
    // 맡은 대화의 문서는 어디에도 보이지 않는다. 받아 두면 오지 않을 답을 기다리게 된다.
    if (now.labels?.["paseo.parent-agent-id"]) return { out: refuse("다른 대화가 맡긴 일에서는 문서를 내지 않습니다. 계획은 승인 없이 시작하고, 질문과 보고는 마지막 답으로 맡긴 쪽에 합니다") };
    const asked = input.kind === "report" ? waitingDoc(now, meta) : null; if (asked && (!asked.answer || meta[dispatchedPlanKey])) return { out: refuse(`${docLabel(asked)}의 답을 아직 받지 않아 보고서를 내지 않습니다`) };
    const docs = storedDocs(meta["ez.docs"]);
    if (mine.role === "secretary" && input.kind === "handoff" && !docs.some(doc => doc.kind === "handoff" && doc.run === input.run)) return { out: refuse("새 업무는 plan으로 계획서를 냅니다. 이미 낸 인계를 고칠 때만 같은 run으로 handoff를 씁니다.") };
    const wrong = input.kind === "handoff" ? handoffProblem(docs, input, meta) : null; if (wrong) return { out: refuse(wrong) };
    const secretaryPlan = mine.role === "secretary" && input.kind === "plan";
    const run = input.kind === "handoff" || secretaryPlan ? input.run ?? newRun() : mine.run, made = makeDoc(mine.role, docs, input, run, at);
    if (typeof made === "string") return { out: refuse(made) };
    if (secretaryPlan && made.kind === "plan") {
      const dispatch = await prepareDispatch(docs, input, meta, paseo.agents.ref(agent.id));
      if (typeof dispatch === "string") return { out: refuse(dispatch) };
      return { patch: { "ez.docs": [...docs, { ...made, dispatch }] }, out: { text: `계획서를 냈습니다(${made.id}, run ${run}). 답변이 끝나면 보입니다. 말씀으로 분명히 승인하시면 ez_plan_answer에 글 전체를 옮깁니다. 고칠 것은 같은 run으로 다시 냅니다.` } };
    }
    const { fails = [], ...work } = workOf(meta["ez.work"], mine.run, mine.item, at); if (work.state === "stopped") return { out: refuse(HALTED) }; // 앞의 확인과 여기 사이에 멈추셨을 수 있다
    const seen = made.kind === "report" ? judgeMade(made.input.made, now.cwd, fails, at) : {};
    if (seen.back) return { patch: { "ez.work": { ...work, fails: [...fails, seen.fail!] } }, out: refuse(seen.back) };
    const doc = seen.note && made.kind === "report" ? { ...made, input: { ...made.input, notDone: [...made.input.notDone, seen.note] } } : made, next = { ...work, ...(doc.kind !== "report" && fails.length ? { fails } : {}), title: work.title ?? doc.input.title, state: doc.kind === "report" ? "reported" as const : "waiting" as const, doc: doc.kind, line: lineOf(doc), at };
    return { patch: { "ez.docs": [...docs, doc], ...(doc.kind === "handoff" && input.traits !== undefined ? { [`ez.handoff.traits.${doc.id}`]: input.traits } : {}), ...(doc.kind === "handoff" ? {} : { "ez.work": next }) }, out: { text: `문서를 냈습니다(${doc.id}${doc.kind === "handoff" ? `, run ${run}` : ""}). 답변이 끝나면 카드로 보입니다. 문서에 적은 것은 글로 되풀이하지 않습니다. 문서에 없는 것만 적고, 없으면 한 줄로 끝냅니다.${doc.kind === "handoff" ? `\n${proposalsText([...docs, doc], meta)}` : ""}` } };
  }),
});
