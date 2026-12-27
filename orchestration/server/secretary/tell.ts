// 넘긴 업무에 하신 말씀을 전한다. 고칠 말, 멈춤, 다시 하기. 하신 말씀은 그대로 옮긴 것만 받고, 어느 업무인지 갈리면 보내지 않는다.
import { createHash } from "node:crypto";
import { defineAgentTool, type AgentToolContext } from "@getpaseo/plugin/server";
import { z } from "zod";
import { runTitle, tops, worldOf, type Agent, type World } from "../../shared/record";
import { wordsOf, type Said } from "../consent";
import { halt, release } from "../stop";
import type { Paseo } from "../store";
import { listAll } from "./agents";
import { edit, LIMITS, updateCare } from "./care";
import { stateOf } from "./works";

const refuse = (text: string) => ({ text, isError: true }), plain = (text: string) => text.replace(/\s+/g, "").replace(/[.!?~…]+$/, "");
/** 최근 세 번의 말씀 가운데 옮긴 것과 같은 것을, 쓰신 그대로 준다. 글 전체나 잇따른 문장들이 통째로 같아야 한다. 띄어쓰기는 보지 않는다. "B로 해줘는 아니야"에서 "B로 해줘"만 떼어 올 수 없다. */
export function quoted(words: readonly Said[], said: string): Said | undefined {
  const want = plain(said); if (!want) return undefined;
  for (const { at, text } of words.slice(-3).reverse()) {
    if (plain(text) === want) return { at, text: text.trim() }; const parts = text.split(/\n|(?<=[.!?~…])\s/).map(one => one.trim()).filter(Boolean);
    for (let from = 0; from < parts.length; from++) for (let to = from + 1; to <= parts.length; to++) { const one = parts.slice(from, to).join(" "); if (plain(one) === want) return { at, text: one }; }
  }
  return undefined;
}
const open = (world: World) => tops(world).filter(agent => agent.from && agent.run && !agent.archived), same = (a: Agent, b: Agent) => plain(runTitle(a)) === plain(runTitle(b));
export const candidates = (world: World, list: readonly Agent[]) => list.map(agent => `- ${runTitle(agent)} (run ${agent.run}) · ${stateOf(world, agent)} · 폴더 ${agent.cwd}`).join("\n");
/** 어느 업무인지. 하나로 정해지지 않으면 후보를 준다. sure는 후보를 보인 뒤에 사용자가 다시 말씀하셨는지 */
export function pick(world: World, run: string | undefined, sure: boolean): { top?: Agent; list?: Agent[]; wrong?: string } {
  const list = open(world); if (!list.length) return { wrong: "넘긴 업무가 없습니다. 보관한 업무는 고칠 수 없어 새로 넘깁니다" };
  if (!run) return list.length === 1 ? { top: list[0]! } : { list };
  const top = list.find(agent => agent.run === run); if (!top) return { wrong: `그 번호의 업무가 없거나 보관되었습니다: ${run}. 이어서 하려면 새로 넘깁니다` };
  // 이미 보고한 같은 이름의 업무는, 고르신 것이 아직 끝나지 않았으면 헷갈릴 것으로 치지 않는다.
  const over = (agent: Agent) => agent.work?.state === "reported", twins = list.filter(agent => agent === top || same(agent, top) && (!over(agent) || over(top))); return twins.length > 1 && !sure ? { list: twins } : { top };
}
export const letterOf = (said: string, about: string | undefined, again: boolean) => [`[비서가 전함] 사용자가 비서와의 대화에서 하신 말씀입니다.${again ? " 멈춰 둔 업무를 다시 시작합니다." : ""}`, said.split("\n").map(line => `> ${line}`).join("\n"), ...(about ? [`무엇에 관한 말씀인지(비서의 풀이): ${about}`] : []), "하신 말씀만 따릅니다. 계획의 승인은 아닙니다. 승인받은 계획이 달라지면 질문을 내고, 아니면 지금 하는 일에 반영합니다."].join("\n\n");
/** 같은 말씀을 같은 업무에 두 번 전하지 않게 하는 번호. 멈춘 업무를 다시 시작하는 글은 멈춘 때마다 다르고, 직접 하신 말씀으로 읽힌다(stop.ts) */
export const letterId = (run: string, at: number, what: string, said: string, stopped = "") => `ez-${stopped ? "more" : "tell"}-${run}-${createHash("sha256").update([at, what, plain(said), stopped].join(" ")).digest("hex").slice(0, 12)}`;

/** 말리거나 미루는 말이 든 글로는 멈춘 것을 풀지 않는다. 잘못 막으면 한 번 더 여쭐 뿐이지만, 잘못 풀면 멈춰 두신 일이 돈다. "묻지 말고 바로 해"처럼 다른 것을 말리는 말과 "멈춰 둔 업무"처럼 그 업무를 가리키는 말만 먼저 빼고 본다. 낱말만 보므로 "내일 다시 해" 같은 말은 비서가 가린다. */
const ASIDE = /(묻|물어보|여쭈|여쭤보|확인받|기다리|멈추|쉬|걱정하|신경\s?쓰)지\s?(말고|마시고|않고|않아도|마(세요|십시오|요)?(?!저))|(멈춰|보류해|미뤄)\s?(둔|뒀던|두었던|놓은|놨던)|보류(한|했던)|나중에\s?하(자던|자고 한|기로 한)|기다려\s?(줘서|주셔서)|\b(put|was|were|been)\s+on hold\b|\b(no need to|don'?t|do not|without)\s+(ask|asking|wait|waiting|stop|stopping|pause|worry|confirm)\w*/gi;
const NOT_AGAIN = /(?<!까)지\s?(마(?!저)|말[고아라자]|않)|(?<![가-힣])안\s?(돼|되|된|됩|할|해|하)|그대로 (둬|두)|채로|놔\s?(둬|두)|내버려|기다려|멈춰|보류|나중에|\b(don'?t|do not|never|not|no|wait|hold|later)\b/i;
const unsure = (said: string) => NOT_AGAIN.test(said.replace(ASIDE, " "));
const asked = new Map<string, number>();
export const tellTool = defineAgentTool({
  name: "ez_tell", title: "말씀 전하기", description: "넘긴 업무를 고치거나, 멈추거나, 멈춘 것을 다시 하라고 사용자가 이 대화에서 말씀하셨을 때만 부른다. 그 업무의 대화에 그대로 전한다.",
  input: z.object({ what: z.enum(["change", "stop", "again"]).describe("change 고칠 말을 전한다 | stop 멈춘다 | again 멈춘 것을 다시 한다"), said: z.string().min(1).describe("하신 글이나 문장을 통째로. 고쳐 쓰지 않는다"), about: z.string().max(300).optional().describe("\"그건\"처럼 말씀만으로 알 수 없을 때 무엇에 관한 것인지. 지시를 더하지 않는다"), run: z.string().optional().describe("업무 번호. ez_works나 ez_care에 있다") }),
  execute: async ({ what, said, about, run }, { agent, paseo }: AgentToolContext) => {
    const [entries, words] = await Promise.all([listAll(paseo as Paseo), wordsOf(paseo as Paseo, agent.id)]), world = worldOf(entries), word = quoted(words, said);
    if (!word) return refuse("방금 하신 말씀들에서 그대로 찾을 수 없습니다. 하신 글이나 문장을 통째로 옮깁니다");
    const before = asked.get(agent.id), { top, list, wrong } = pick(world, run, !!before && words.some(row => row.at > before)); if (wrong) return refuse(wrong);
    if (!top) { asked.set(agent.id, Date.now()); return refuse(`어느 업무인지 갈려 전하지 않았습니다. 아래에서 고르시게 여쭙고, 답을 받은 뒤 run을 적어 다시 부릅니다\n${candidates(world, list!)}`); }
    asked.delete(agent.id); const at = new Date().toISOString(), since = top.work?.state === "stopped" ? top.work.at : undefined, id = letterId(top.run!, word.at, what, word.text, since), name = `${runTitle(top)}(run ${top.run})`;
    const keep = () => updateCare(ledger => edit(ledger, top.run!, item => item.notes.some(note => note.text === word.text && Date.parse(note.at) === word.at) ? item : { ...item, state: item.state === "dropped" ? item.state : "active", at, notes: [...item.notes, { at: new Date(word.at).toISOString(), text: word.text }].slice(-LIMITS.notes) }), at);
    if (what === "stop") { const count = await halt(paseo as Paseo, world, top); keep(); return { text: `${name}을 멈췄습니다. 세운 대화 ${count}개. 다시 하라고 하시거나 그 대화에 직접 말씀하실 때까지 그대로 둡니다.` }; }
    if (since && what === "again" && word.at < Date.parse(since)) return refuse(`멈추라고 하신 뒤에 하신 말씀이 아닙니다. 다시 하라고 하실 때까지 ${name}을 그대로 둡니다`);
    if (since && what === "again" && unsure(word.text)) return refuse(`다시 하라는 말씀인지 갈립니다. 시작하지 않고 ${name}을 다시 할지 여쭙습니다`);
    if (since && what === "change") return refuse(`${name}은 멈춰 둔 업무입니다. 다시 시작할지 여쭙고, 하라고 하시면 what: "again"으로 부릅니다`);
    // 도는 중이면 하던 답변에 바로 끼워 넣고, 쉬고 있으면 새 답변을 시작한다.
    await paseo.agents.ref(top.id).send(letterOf(word.text, about, !!since), { activeTurnBehavior: top.running ? "steer" : "queue", messageId: id } as any); keep();
    if (since) await release(paseo as Paseo, top.id, since); // 보낸 뒤에 푼다. 그 사이에 꺼져도 이 글이 풀어 준다
    return { text: `${name}에 전했습니다. ${top.running ? "하던 답변에 바로 반영됩니다" : "그 대화가 이어서 합니다"}. 어느 업무에 무엇을 전했는지 답에 적습니다.` };
  },
});
