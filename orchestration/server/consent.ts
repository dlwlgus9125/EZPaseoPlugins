// 말로 받은 답. 단추로 받은 답은 화면이 적지만, 대화에서 말로 받은 답은 무슨 뜻인지 그 대화의 에이전트만 안다.
// 그래서 에이전트가 하신 말을 그대로 옮겨 적게 하고, 문서가 보인 뒤에 정말 온 글인지 대화에서 찾아본 뒤에만 답으로 적는다.
import { answerKey, CONSULTATION, docLabel, readDocs, type Answer, type Doc, type Entry } from "../shared/record";
import { storedDocs } from "./document";
import type { Meta, Paseo, Snapshot } from "./store";

/** Paseo의 다른 대화·예약은 tool_call이다. 이전 판에서 보낸 표식과 우리 서버가 보낸 글도 뺀다. */
export function directText(item: { type: string; text?: string; clientMessageId?: string; messageId?: string }): string | undefined {
  if (item.type !== "user_message" || /^ez-/i.test(item.clientMessageId ?? item.messageId ?? "") ||
    /(?:^|\n)<paseo-message\s[^\n]*\/>\s*$/.test(item.text ?? "")) return;
  return item.text?.trim() ? item.text : undefined;
}
const plain = (text: string) => text.replace(/\s+/g, " ").replace(/[\s.!?~…]+$/, "").trim();
export interface Said { at: number; text: string; id?: string }
/** 사용자가 이 대화에 직접 적은 글들. 단추로 보낸 답(번호가 ez-로 시작)은 그 문서의 답일 뿐이라 뺀다. 문서를 고르기 전에 한 번 읽는다. */
export async function wordsOf(paseo: Paseo, id: string): Promise<Said[]> {
  const page: any = await paseo.agents.ref(id).timeline.refetch({ direction: "tail", limit: 200 });
  if (page.agent?.metadata?.[CONSULTATION]) return [];
  return page.entries.flatMap(({ item, timestamp }: any) => {
    const text = directText(item);
    return text === undefined ? [] : [{ at: Date.parse(timestamp), text }];
  });
}

/** 현재 턴에 직접 쓰신 글 하나만 받는다. 다른 글을 끼워 넣은 턴에서는 다시 말씀을 받는다. */
export async function currentWord(paseo: Paseo, id: string, turn: string | null | undefined, said?: string): Promise<Said | undefined> {
  if (!turn) return;
  const page = await paseo.agents.ref(id).timeline.refetch({ direction: "tail", limit: 1, wholeTurns: true });
  if (page.agent?.metadata?.[CONSULTATION]) return;
  const words = page.entries.filter(row => row.turnId === turn && row.item.type === "user_message");
  if (words.length !== 1) return;
  const { item, timestamp } = words[0]!;
  const text = directText(item);
  if (text === undefined || /^\s*(?:\[|>|\x60\x60\x60)/.test(text)) return;
  const at = Date.parse(timestamp);
  if (Number.isFinite(at) && (said === undefined || text === said)) return { text, at, id: item.type === "user_message" ? item.clientMessageId ?? item.messageId : undefined };
}
/** 그 문서를 보신 뒤에(이미 누른 답이 있으면 그 뒤에) 온 글 가운데 옮겨 적은 말과 같은 것. 글 전체나 한 문장이 통째로 같아야 한다. "승인 안 해"에서 "승인"만 떼어 올 수 없다. */
export const heard = (words: Said[], doc: { shown?: string; answer?: { at: string }; said?: boolean }, said: string): string | undefined => {
  const after = Math.max(Date.parse(doc.shown ?? "") || Infinity, doc.answer && !doc.said ? Date.parse(doc.answer.at) : 0), want = plain(said);
  return want ? words.find(row => row.at > after && [row.text, ...row.text.split(/\n|(?<=[.!?~…])\s/)].some(part => plain(part) === want))?.text : undefined;
};
/** 넘기거나 시작하지 말라는 말씀은 어디에 있든 승인이 아니다. "걱정하지 말고 넘겨"는 승인이다. */
const NOT_THIS = /(넘기|맡기|(진행|시작|착수|승인|실행)하?)(지[는도]?\s?(마|말|않|못)|[은는을를]?\s?(안|못)(?![가-힣])|면\s?안)|하지\s?(마(세요|십시오|요|라)?|말(아|아요|아\s?(줘|주세요)|자|라))[\s.!~…"'”’]*$|(?<![가-힣])안\s?(넘기|넘길|넘겨|맡기|맡길|맡겨)|\b(don'?t|do not|not)\s+(yet|start|proceed|begin|approve|hand|delegate|do)\b/i;
/** 미루거나 거절로 시작하는 말씀. 옮겨 적은 말이 진짜여도 이것을 승인으로 적지 않는다. 애매하면 승인이 아닌 쪽으로 읽고 다시 여쭙게 한다. */
export const refusal = (said: string) => NOT_THIS.test(said) || /^["'“‘\s]*(아니(요|오|야)?(?![가-힣])|아직(은|요)?(\s*(아니|안|못|일러|이르)|[\s.!~…"'”’]*$)|나중에|기다려|미뤄|안\s?(돼|되|된|됩|할|해|하)|하지\s?(마|말)|취소|보류|그만|중단|멈춰|멈추|거절|반대|승인(을|은)?\s*(하지|안|못|보류|취소|거부|거절|아니)|(no|not|don'?t|do not|stop|reject)\b)/i.test(said);
export const NOT_YES = "승인이 아닌 말씀으로 보입니다. 시작하지 않습니다. 고칠 것을 말씀하셨으면 고쳐 다시 내고, 뜻이 갈리면 여쭙니다";
/** 시작하기 전에 답이 있어야 하는 문서. 마지막 계획서가 승인되지 않았으면 그것이고, 아니면 아직 답이 없는 질문이다. 방금 내서 아직 보이지 않는 것도 든다. */
export function waitingDoc(agent: Snapshot, meta: Meta): Doc | null {
  const docs = [...readDocs({ agent: { ...agent, metadata: meta } } as Entry), ...storedDocs(meta["ez.docs"]).filter(doc => !doc.shown) as Doc[]], plan = docs.filter(doc => doc.kind === "plan").at(-1);
  return plan && plan.answer?.choice !== "yes" ? plan : docs.filter(doc => doc.kind === "question" && !doc.answer).at(-1) ?? null;
}
export const notYet = (doc: Doc) => `${docLabel(doc)}${doc.kind === "plan" ? "이 아직 승인되지 않았습니다" : "에 아직 답이 없습니다"}. 이 대화에서 말로 답하셨으면 said에 그 글이나 그 문장을 통째로 옮겨 다시 부르고, 아니면 답을 기다립니다`;
export const saidPatch = (doc: Doc, said: string, at: string): Record<string, Answer> => ({ [answerKey(doc.id)]: { choice: doc.kind === "plan" ? "yes" : "fix", text: said, at, said: true } });
