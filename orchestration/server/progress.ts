// 진행 적기. 입력 하나로 다음 기록을 만든다(부르는 쪽이 저장한다).
import { z } from "zod";
import { ITEM_STATES, itemSchema, workSchema, type Work, type WorkItem } from "../shared/record";

const text = z.string().min(1);
const plainItem = z.object({
  item: text.describe("일 번호"), title: text.optional().describe("결과물이 드러나는 이름"), state: z.enum(ITEM_STATES).optional(),
  stage: text.optional().describe("단계 이름. 같은 단계의 일은 글자까지 같게"), who: text.optional().describe('담당 프로필 이름, "직접", "사용자"'), back: text.optional().describe("어긋나면 돌아갈 번호"),
  after: z.array(text).optional().describe("먼저 끝나야 하는 번호"),
  agentId: text.optional(), result: text.optional().describe("accepted와 failed에는 꼭: 실행한 명령과 결과, 또는 까닭"),
});
export const plainProgressInput = z.object({
  line: text.describe("지금 하는 일 한 줄"),
  title: text.optional().describe("업무의 목표. 처음에 꼭 적는다"),
  items: z.array(plainItem).optional().describe("처음에는 끝까지의 모든 일, 그 뒤에는 바뀐 줄만"),
});
export const progressInput = plainProgressInput.extend({
  title: text.optional().describe("맡은 일의 이름. 처음 한 번"),
  item: text.optional().describe("이 대화가 다음 일을 이어 맡았을 때 그 번호"),
  said: text.optional().describe("계획서의 승인이나 질문의 답을 단추가 아니라 이 대화에서 말로 받았을 때만: 그 글이나 그 문장을 통째로. state는 doing"),
  state: z.enum(["doing", "waiting", "reported"]).optional().describe("doing 하는 중 | reported 맡긴 일을 다 끝내고 보고함 | waiting 사용자의 답을 기다림(맡긴 대화를 기다릴 때는 쓰지 않는다)"),
  items: z.array(plainItem.extend({
    made: z.array(text).max(30).optional().describe("accepted: 그 일이 만든 파일의 경로. 실제로 있는지 확인한다. 파일이 아닌 결과물은 적지 않는다"),
  })).optional().describe("처음에는 끝까지의 모든 일, 그 뒤에는 바뀐 줄만"),
});
export type PlainInput = z.output<typeof plainProgressInput>;
export type ProgressInput = z.output<typeof progressInput>;

export const emptyWork = (run: string, item: string, at: string): Work => ({ v: 1, run, item, state: "doing", line: "", at, redo: 0, items: [] });
export const readWork = (value: unknown): Work | undefined => { const hit = workSchema.safeParse(value); return hit.success ? hit.data : undefined; };
export const workOf = (value: unknown, run: string, item: string, at: string): Work => readWork(value) ?? emptyWork(run, item, at);

function dependencyProblem(items: WorkItem[]): string | undefined {
  const known = new Set(items.map(row => row.item)), lost = items.flatMap(row => [
    ...row.after.filter(before => !known.has(before)).map(before => `${row.item}의 after ${before}`),
    ...(row.back && !known.has(row.back) ? [`${row.item}의 back ${row.back}`] : []),
  ]);
  if (lost.length) return `없는 번호입니다: ${lost.join(", ")}`;
  const waiting = new Map(items.map(row => [row.item, row.after.length])), following = new Map<string, string[]>();
  const ready = items.filter(row => !row.after.length).map(row => row.item);
  for (const row of items) for (const before of row.after) {
    const next = following.get(before);
    if (next) next.push(row.item); else following.set(before, [row.item]);
  }
  for (let i = 0; i < ready.length; i++) for (const next of following.get(ready[i]!) ?? []) {
    const left = waiting.get(next)! - 1; waiting.set(next, left);
    if (!left) ready.push(next);
  }
  if (ready.length !== items.length) return `after가 서로 기다리는 고리가 있습니다. 시작할 수 없는 번호: ${items.filter(row => waiting.get(row.item)).map(row => row.item).join(", ")}`;
}

/** 돌려보낼 까닭이 있으면 글로, 없으면 다음 기록을 준다. */
export function applyProgress(work: Work, input: ProgressInput, at: string): string | Work {
  if (work.state === "stopped") return "멈춘 업무입니다. 적지 않았습니다";
  const bare = (input.items ?? []).filter(row => (row.state === "accepted" || row.state === "failed") && !row.result);
  if (bare.length) return bare.map(row => `items ${row.item}: ${row.state}에는 result가 있어야 합니다. 직접 확인한 방법이나 까닭을 적어 주세요`).join("\n");
  // 자기 번호의 줄은 목록에 두지 않는다. 자기 일은 line과 state로 적고, 합격은 맡긴 쪽이 적는다.
  const item = input.item ?? work.item, moved = item !== work.item, items = work.items.filter(row => row.item !== item).map(row => {
    const { back, ...rest } = row;
    return { ...rest, after: row.after.filter(before => before !== item), ...(back && back !== item ? { back } : {}) };
  });
  const accepted = new Map(items.filter(row => row.state === "accepted").map(row => [row.item, row.title]));
  for (const next of (input.items ?? []).filter(row => row.item !== item)) {
    const index = items.findIndex(row => row.item === next.item), old: WorkItem = index < 0 ? itemSchema.parse({ item: next.item }) : items[index]!;
    const title = accepted.get(next.item) ?? (old.state === "accepted" ? old.title : undefined);
    if (title && next.title && next.title !== title) return `${next.item}번은 이미 합격한 일(${title})입니다. 새 일에는 새 번호를 쓰세요`;
    const row = { ...old, ...Object.fromEntries(Object.entries(next).filter(([, value]) => value !== undefined)), fails: next.state === "failed" ? [...old.fails, { at, why: next.result! }] : old.fails } as WorkItem;
    if (index < 0) items.push(row); else items[index] = row;
    if (row.state === "doing" && !row.began) row.began = at;
    if (row.state === "accepted" || row.state === "dropped") row.ended ??= at; else delete row.ended;
  }
  // 전부터 있던 어긋남까지 막으면 옛 기록을 가진 대화가 보고도 승인도 적지 못한다.
  const problem = dependencyProblem(items);
  if (problem && problem !== dependencyProblem(work.items)) return problem;
  const state = input.state ?? (work.state === "reported" ? "doing" : work.state), { doc, ...rest } = work;
  return { ...rest, ...(state === "waiting" && doc ? { doc } : {}), item, title: input.title ?? (moved ? undefined : work.title), line: input.line, state, items, at, redo: moved ? 0 : work.redo + (work.state === "reported" && state === "doing" ? 1 : 0) };
}

/** 이번에 합격한 일의 끝난 때를 맡은 대화가 멈춘 때로 적는다. 확인하느라 늦게 적은 만큼 걸린 시간이 늘지 않게 한다. */
export const endedAtRest = (work: Work, rested: ReadonlyMap<string, string>, at: string): Work => ({ ...work, items: work.items.map(row => {
  const end = rested.get(row.item); return end && row.state === "accepted" && row.ended === at && row.began && end > row.began && end < at ? { ...row, ended: end } : row;
}) });

/** 답을 받았으면 기다림을 푼다. 에이전트가 state를 따로 적지 않아도 된다. asking은 아직 답이 없는 문서가 있는지. */
export function resumed(work: Work, asking: boolean): Work {
  if (work.state !== "waiting" || asking) return work;
  const { doc: _doc, ...rest } = work; return { ...rest, state: "doing" };
}

/** 라벨을 달고 만들어진 자식을 부모의 목록에 적는다. 이미 끝낸 줄을 되돌리지는 않는다. 멈춘 업무의 at은 멈춘 때라서 바꾸지 않는다. */
export function assign(work: Work, child: { item: string; agentId: string; title?: string | null }, at: string): Work {
  const old = work.items.find(row => row.item === child.item), row: WorkItem = { ...(old ?? itemSchema.parse({ item: child.item })), title: old?.title ?? child.title ?? undefined, state: "doing", agentId: child.agentId, began: old?.began ?? at };
  delete row.ended;
  return { ...work, state: work.state === "waiting" || work.state === "stopped" ? work.state : "doing", redo: work.redo + (work.state === "reported" ? 1 : 0), at: work.state === "stopped" ? work.at : at, items: old ? work.items.map(one => one.item === child.item ? row : one) : [...work.items, row] };
}
/** 새 일을 받은 대화의 첫 기록 */
export const started = (work: Work, title: string | null | undefined, at: string): Work => ({ ...work, title: work.title ?? title ?? undefined, at });
export const summary = (work: Work) => work.items.map(row => `${row.item}:${row.state}`).join(" ") || "나눠 맡긴 일 없음";
/** 앞의 일이 모두 끝난 대화에 새 일을 올리면 그 뒤에 잇는다. 그러지 않으면 새 단계가 지난 일의 같은 이름 단계에 섞인다. */
export function following(work: Work, input: PlainInput): PlainInput {
  if (!work.items.length || work.items.some(row => row.state !== "accepted" && row.state !== "dropped")) return input;
  const have = new Set(work.items.map(row => row.item)), last = work.items.filter(row => !work.items.some(other => other.after.includes(row.item))).map(row => row.item);
  return { ...input, items: input.items?.map(row => have.has(row.item) || row.after?.length ? row : { ...row, after: last }) };
}
export function warnings(work: Work): string[] {
  const rows = work.items, states = new Map(rows.map(row => [row.item, row.state]));
  const unstaged = rows.length > 1 ? rows.filter(row => !row.stage).map(row => row.item) : [];
  const early = rows.flatMap(row => {
    if (!row.began && !["doing", "accepted", "failed"].includes(row.state)) return [];
    const before = row.after.filter(item => !["accepted", "dropped"].some(state => state === states.get(item)));
    return before.length ? [`${row.item}번의 앞일 ${before.join(", ")}번이 아직 끝나지 않았습니다`] : [];
  });
  return [...(unstaged.length ? [`stage가 없는 번호: ${unstaged.join(", ")}`] : []), ...early];
}
