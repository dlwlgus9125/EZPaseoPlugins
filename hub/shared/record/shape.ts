// 복사본. 원본은 plugins/record/shape.ts. 고칠 때는 원본을 고치고 node plugins/sync.mjs
// 대화에 남는 기록의 모양. 쓰는 쪽과 읽는 쪽이 이 파일 하나를 함께 쓴다. 뜻은 docs/structure.md 3절.
import { z } from "zod";

export const ROLES = ["secretary", "command", "lead", "worker"] as const;
export type Role = (typeof ROLES)[number];
export const roleName: Record<Role, string> = { secretary: "비서", command: "업무 지휘", lead: "팀장", worker: "작업자" };
/** 프로필 지침의 첫 줄에 적는 역할 표시 */
export const roleMark = (role: Role) => `[ez.role: ${role}]`;
export const markedRole = (prompt?: string | null) => /^\s*\[ez\.role:\s*(secretary|command|lead|worker)\]/.exec(prompt ?? "")?.[1] as Role | undefined;

const text = z.string().min(1);
export const ITEM_STATES = ["planned", "doing", "accepted", "failed", "dropped"] as const;
/** stopped는 사용자가 멈추라고 하신 업무. 도구나 늦게 온 자식이 되살리지 못한다 */
export const WORK_STATES = ["doing", "waiting", "reported", "stopped"] as const;
export const itemSchema = z.object({
  item: text, title: text.optional(), state: z.enum(ITEM_STATES).default("planned"), after: z.array(text).default([]),
  agentId: text.optional(), result: text.optional(), /** 그 일이 만든 파일. 합격으로 적을 때 실제로 있는지 본다 */ made: z.array(text).optional(), /** 처음 맡긴 때와 합격하거나 뺀 때 */ began: text.optional(), ended: text.optional(), fails: z.array(z.object({ at: text, why: text })).default([]),
  /** 이 일이 든 단계의 이름. 이름이 같으면 한 단계다 */ stage: text.optional(), /** 맡을 프로필의 이름, "직접", "사용자" */ who: text.optional(), /** 어긋나면 돌아갈 번호 */ back: text.optional(),
});
export type WorkItem = z.output<typeof itemSchema>;
export const workSchema = z.object({
  v: z.literal(1), run: text, item: text, title: text.optional(), state: z.enum(WORK_STATES), doc: text.optional(), line: z.string().default(""),
  at: text, redo: z.number().int().min(0).default(0), items: z.array(itemSchema).default([]), /** 보고서가 돌아온 까닭. 보고서를 받으면 비운다 */ fails: z.array(z.object({ at: text, why: text })).optional(),
});
export type Work = z.output<typeof workSchema>;

export const DOC_KINDS = ["handoff", "plan", "question", "report"] as const;
export type DocKind = (typeof DOC_KINDS)[number];
export const docInputs = {
  plan: z.object({ title: text, summary: z.array(text).min(1).max(5), steps: z.array(z.object({ item: text, title: text, owner: text, stage: text.optional(), after: z.array(text).optional(), back: text.optional(), acceptance: z.array(text).min(1) })).min(1), changed: text.optional(), grants: z.array(text), askIf: z.array(text).min(1).max(5) }),
  handoff: z.object({ title: text, size: z.enum(["lead", "command"]), where: text.optional(), goal: text, output: z.array(text).min(1), keep: z.array(text), found: z.array(text) }),
  question: z.object({ title: text, decide: text, changes: text, tried: z.array(text).optional(), options: z.array(z.object({ label: text, cost: text, recommended: z.boolean().optional() })).min(2).max(4) }),
  report: z.object({ title: text, done: z.array(text).min(1), notDone: z.array(text), decided: z.array(text), grantsUsed: z.array(text), verified: z.array(z.object({ command: text, result: text })).min(1), /** 만든 파일. 전에 낸 보고서에는 없다 */ made: z.array(text).optional() }),
};
export type DocInput = { [K in DocKind]: z.output<(typeof docInputs)[K]> };
export const dispatchSchema = z.object({ size: z.enum(["lead", "command"]), where: text, output: z.array(text).min(1), keep: z.array(text), found: z.array(text), words: z.array(text).min(1), start: z.object({ seq: z.number(), at: z.iso.datetime() }).optional(), traits: z.array(text).optional() });
const docBase = { id: text, version: z.number().int().min(1), run: text, at: text, /** 답변이 끝나 화면에 보인 때. 없으면 아직 보이지 않는다 */ shown: text.optional(), /** 넘기기를 눌러 연 대화 */ opened: text.optional() };
export const docSchema = z.discriminatedUnion("kind", [
  z.object({ ...docBase, kind: z.literal("plan"), input: docInputs.plan, dispatch: dispatchSchema.optional() }),
  z.object({ ...docBase, kind: z.literal("handoff"), input: docInputs.handoff }),
  z.object({ ...docBase, kind: z.literal("question"), input: docInputs.question }),
  z.object({ ...docBase, kind: z.literal("report"), input: docInputs.report }),
]);
export type StoredDoc = z.output<typeof docSchema>;

/** 답은 문서마다 따로 적는다. 두 화면이 서로 다른 문서에 동시에 답해도 덮이지 않는다. */
export const answerKey = (doc: string) => `ez.answer.${doc}`;
export const answerSchema = z.object({ choice: z.enum(["yes", "no", "fix", "pick"]), text: z.string().optional(), at: text, /** 단추가 아니라 대화에서 말로 받은 답. 도구가 적는다 */ said: z.boolean().optional() });
export const dispatchAnswerKey = (doc: string) => `ez.dispatch.answer.${doc}`;
export const dispatchAnswerSchema = z.object({ digest: text, answer: answerSchema, notified: z.boolean().optional() });
export const dispatchedPlanKey = "ez.dispatch.source";
export const dispatchReadyKey = (doc: string) => `ez.dispatch.ready.${doc}`;
export type Answer = z.output<typeof answerSchema>;
export const guideSchema = z.object({ from: text, id: text, name: text, rev: z.number().int(), chars: z.number().int(), sha: text, at: text, text: z.string() });
export type Guide = z.output<typeof guideSchema>;
export const fromSchema = z.object({ agentId: text, doc: text });
export const traitsOnSchema = z.object({ names: z.array(text), /** names와 같은 차례의 설명 */ about: z.array(z.string()).optional(), at: text, by: text.optional() });
/** 한 줄이 깨져도 나머지는 읽는다. */
export const each = <T extends z.ZodType>(schema: T, value: unknown): z.output<T>[] => Array.isArray(value) ? value.flatMap(row => { const hit = schema.safeParse(row); return hit.success ? [hit.data] : []; }) : [];
