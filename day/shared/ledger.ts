// 장부의 모양과 고치는 법. 화면의 단추와 비서의 도구가 같은 change를 쓴다. 저장은 server/store.ts.
import { z } from "zod";
import { nextAt, type Repeat } from "./time";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), day = z.iso.date(), at = z.iso.datetime({ offset: true });
export const repeatSchema = z.discriminatedUnion("kind", [z.object({ kind: z.literal("once"), at }), z.object({ kind: z.literal("daily"), time }), z.object({ kind: z.literal("weekly"), time, weekday: z.number().int().min(0).max(6) })]);
/** removed: 지운 것은 되돌릴 수 있게 남겨 두고 30일 뒤에 없앤다. */
const row = { id: z.string().min(1), text: z.string().min(1), createdAt: at, updatedAt: at, removed: z.boolean().default(false) };
export const todoSchema = z.object({ ...row, dueDate: day.optional(), doneAt: at.nullable().default(null) });
export const noteSchema = z.object(row);
/** missed: 한 번짜리 알림인데 그때 Paseo가 꺼져 있어 보내지 못한 것 */
export const reminderSchema = z.object({ ...row, repeat: repeatSchema, nextDueAt: at, state: z.enum(["active", "sent", "missed"]).default("active") });
export type Todo = z.output<typeof todoSchema>;
export type Note = z.output<typeof noteSchema>;
export type Reminder = z.output<typeof reminderSchema>;

const event = z.object({ title: z.string().min(1).max(80), start: z.string(), end: z.string(), allDay: z.boolean() });
export const readingSchema = z.object({ calendarStatus: z.enum(["read", "not-connected", "error"]), events: z.array(event).max(20), summary: z.string().min(1).max(200), tomorrow: z.object({ count: z.number().int().min(0), first: event.nullable() }).optional() });
export type Reading = z.output<typeof readingSchema>;
/** 마지막 브리핑 하나. agentId는 일정을 읽는 대화이고, auto는 정한 때에 저절로 시작한 것이다. */
export const briefSchema = z.object({ day, startedAt: at, auto: z.boolean(), agentId: z.string(), state: z.enum(["running", "done", "failed", "timed-out"]), endedAt: at.optional(), result: readingSchema.optional() });
export type Brief = z.output<typeof briefSchema>;
export const settingSchema = z.object({ enabled: z.boolean(), time, includeWeekends: z.boolean().default(true) });
export type Setting = z.output<typeof settingSchema>;

export const ledgerSchema = z.object({ v: z.literal(1), setting: settingSchema, todos: z.array(todoSchema), notes: z.array(noteSchema), reminders: z.array(reminderSchema), brief: briefSchema.nullable() });
export type Ledger = z.output<typeof ledgerSchema>;
export const emptyLedger = (): Ledger => ({ v: 1, setting: { enabled: false, time: "07:30", includeWeekends: true }, todos: [], notes: [], reminders: [], brief: null });

export const changeSchema = z.object({
  op: z.enum(["add", "edit", "done", "undone", "remove", "restore"]), kind: z.enum(["todo", "note", "reminder"]), id: z.string().optional(),
  text: z.string().optional(), /** null이면 기한을 지운다 */ dueDate: day.nullable().optional(), repeat: repeatSchema.optional(),
});
export type Change = z.output<typeof changeSchema>;
const boxes = { todo: "todos", note: "notes", reminder: "reminders" } as const, limits = { todo: 200, note: 200, reminder: 100 }, lengths = { todo: 200, note: 2000, reminder: 200 }, names = { todo: "할 일", note: "메모", reminder: "알림" };

/** 고친 장부와 그 줄의 번호. 고칠 수 없으면 까닭. */
export function change(ledger: Ledger, input: Change, now: string, offset: number, newId: string): { ledger: Ledger; id: string } | string {
  const { op, kind } = input, box = boxes[kind], rows = ledger[box] as (Todo & Note & Reminder)[], old = rows.find(one => one.id === input.id), text = input.text?.trim(), live = rows.filter(one => !one.removed && shown(one)).length;
  if (op !== "add" && (!old || old.removed !== (op === "restore"))) return `없는 ${names[kind]}입니다: ${input.id ?? ""}`;
  if (op === "add" ? !text : text === "") return "내용이 비어 있습니다.";
  if (text && text.length > lengths[kind]) return `${lengths[kind]}자까지 적을 수 있습니다.`;
  if ((op === "add" || op === "restore") && live >= limits[kind]) return `${names[kind]} 수가 ${limits[kind]}개를 넘습니다.`;
  if ((op === "done" || op === "undone") && kind !== "todo") return "할 일만 끝낼 수 있습니다.";
  const next = { ...(old ?? { id: newId, createdAt: now, removed: false, ...(kind === "todo" ? { doneAt: null } : {}) }), updatedAt: now } as Todo & Note & Reminder;
  if (text) next.text = text;
  if (op === "remove") next.removed = true;
  if (op === "restore") next.removed = false;
  if (op === "done") next.doneAt = old!.doneAt ?? now;
  if (op === "undone") next.doneAt = null;
  if (kind === "todo" && input.dueDate !== undefined) { if (input.dueDate === null) delete next.dueDate; else next.dueDate = input.dueDate; }
  if (kind === "reminder" && op !== "remove") {
    // 글만 고친 때는 차례를 그대로 둔다. 보내지 못한 알림의 글을 고친다고 다시 보내지 않는다.
    const repeat: Repeat | undefined = input.repeat ?? old?.repeat; if (!repeat) return "알릴 시각이 없습니다.";
    if (op === "restore" && next.state === "missed") return { ledger: { ...ledger, [box]: rows.map(one => one === old ? next : one) }, id: next.id };
    if (op !== "edit" || JSON.stringify(repeat) !== JSON.stringify(old!.repeat)) { const due = nextAt(repeat, now, offset); if (!due) return "이미 지난 시각입니다."; Object.assign(next, { repeat, nextDueAt: due, state: "active" }); }
  }
  return { ledger: { ...ledger, [box]: old ? rows.map(one => one === old ? next : one) : [...rows, next] }, id: next.id };
}
/** 화면에 보이는 줄인가. 보낸 한 번짜리 알림은 빠진다. */
export const shown = (one: { removed: boolean; state?: Reminder["state"] }) => !one.removed && one.state !== "sent";

/** 끝낸 할 일, 지운 것, 보낸 알림은 30일 뒤에 없앤다. */
export function tidy(ledger: Ledger, now: string): Ledger {
  const old = (at: string) => Date.parse(now) - Date.parse(at) > 30 * 86_400_000, keep = (one: { removed: boolean; updatedAt: string; doneAt?: string | null; state?: string }) => !(old(one.updatedAt) && (one.removed || one.doneAt || one.state === "sent"));
  const next = { ...ledger, todos: ledger.todos.filter(keep), notes: ledger.notes.filter(keep), reminders: ledger.reminders.filter(keep) };
  return next.todos.length + next.notes.length + next.reminders.length === ledger.todos.length + ledger.notes.length + ledger.reminders.length ? ledger : next;
}
