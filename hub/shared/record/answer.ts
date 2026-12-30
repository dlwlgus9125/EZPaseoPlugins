// 복사본. 원본은 plugins/record/answer.ts. 고칠 때는 원본을 고치고 node plugins/sync.mjs
// 답을 누르면 무엇을 보내고 무엇을 적는가. 카드와 결재 화면이 같은 규칙을 쓴다.
import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
import { answerKey } from "./shape";
import { readDocs, type Doc, type Entry } from "./world";

export type Choice = { choice: "yes" } | { choice: "no" } | { choice: "fix"; text: string } | { choice: "pick"; text: string };
export const planPickSchema = z.discriminatedUnion("choice", [
  z.object({ choice: z.literal("yes") }), z.object({ choice: z.literal("no") }), z.object({ choice: z.literal("fix"), text: z.string().trim().min(1) }),
]);
export const planAnswerRpc = defineRpc({
  name: "plan.answer",
  input: z.object({ agentId: z.string().min(1), docId: z.string().min(1), pick: planPickSchema }),
  output: z.object({ opened: z.string().optional(), problem: z.string().optional() }),
});
export type PlanAnswer = (input: z.input<typeof planAnswerRpc.input>) => Promise<z.output<typeof planAnswerRpc.output>>;

/** 대화로 보낼 글. null이면 보내지 않는다. */
export function messageOf(doc: Pick<Doc, "kind" | "version">, pick: Choice): string | null {
  if (doc.kind === "handoff") return null;
  if (pick.choice === "fix" || pick.choice === "pick") return pick.text;
  return doc.kind === "plan" && pick.choice === "yes" ? `계획서 ${doc.version}판을 승인합니다.` : null;
}
interface Ref { refresh(): Promise<Entry | null>; setMetadata(patch: Record<string, any>): Promise<void>; send(text: string, options?: any): Promise<void> }
/** 글마다 다른 짧은 번호. 같은 글이면 늘 같아서, 다시 눌러도 두 번 가지 않는다. */
const mark = (text: string) => [...text].reduce((sum, one) => (sum * 31 + one.codePointAt(0)!) >>> 0, 7).toString(36);
const pause = (ms: number) => new Promise(done => setTimeout(done, ms));
/** 먼저 보내고, 받아들여지면 적는다. 글의 번호가 문서마다 하나라, 두 화면에서 함께 눌러도 Paseo가 같은 글은 한 번만 받고 다른 글은 돌려보낸다. 적기 전에 끊기면 문서가 그대로 남고, 다시 눌러도 두 번 가지 않는다. 이미 답했거나 새 판이 나온 문서면 아무것도 하지 않는다. */
export async function answerDoc(ref: Ref, doc: Pick<Doc, "id">, pick: Choice, now = new Date(), server?: PlanAnswer): Promise<boolean> {
  const entry = await ref.refresh(), live = entry && readDocs(entry).find(one => one.id === doc.id); if (!live || live.answer) return false;
  if (live.kind === "plan" && live.dispatch) {
    if (!server || pick.choice === "pick") throw new Error("계획서의 서버에 답을 보낼 수 없습니다.");
    const result = await server({ agentId: live.agentId, docId: live.id, pick });
    if (result.problem) throw new Error(result.problem);
    return true;
  }
  const message = messageOf(live, pick), send = (messageId: string) => ref.send(message!, { activeTurnBehavior: "queue", messageId });
  if (message !== null) try { await send(`ez-${doc.id}`); } catch (error) {
    // 이 번호로 다른 글이 먼저 갔다. 곧 답이 적히면 다른 화면이 먼저 답한 것이다. 끝내 적히지 않으면 앞서 보낸 뒤 적다가 끊긴 것이라, 지금 글을 새 번호로 보내고 이것을 답으로 적는다.
    if (!/request_key_conflict/.test(String(error))) throw error;
    for (let left = 4; left; left--) { await pause(400); const again = await ref.refresh(); if (!again || readDocs(again).find(one => one.id === doc.id)?.answer) throw error; }
    await send(`ez-${doc.id}-${mark(message)}`);
  }
  const record = () => ref.setMetadata({ [answerKey(doc.id)]: { ...pick, at: now.toISOString() } }); await record().catch(() => pause(400).then(record)); return true;
}
