// 화면과 서버가 주고받는 것.
import { defineRpc, defineSubscription } from "@getpaseo/plugin";
import { z } from "zod";
import { briefSchema, changeSchema, noteSchema, reminderSchema, settingSchema, todoSchema } from "./ledger";

/** Paseo의 예약 작업 하나. 여기서는 보기만 한다. */
export const scheduleSchema = z.object({ id: z.string(), text: z.string(), at: z.string(), project: z.string().optional() });
export type Schedule = z.output<typeof scheduleSchema>;
/** rev는 늘 커진다. 늦게 온 옛 것을 화면이 버릴 때 쓴다. offset은 이 PC의 시간대(분). */
export const daySchema = z.object({ rev: z.number(), offset: z.number(), setting: settingSchema, todos: z.array(todoSchema), notes: z.array(noteSchema), reminders: z.array(reminderSchema), brief: briefSchema.nullable(), schedules: z.array(scheduleSchema) });
export type Day = z.output<typeof daySchema>;
const answer = z.object({ day: daySchema, id: z.string().optional(), /** 저장하지 않은 까닭 */ error: z.string().optional() });

export const daySubscription = defineSubscription({ name: "day", input: z.object({}), event: daySchema });
export const changeRpc = defineRpc({ name: "change", input: changeSchema, output: answer });
export const settingRpc = defineRpc({ name: "setting", input: settingSchema.partial(), output: answer });
/** 오늘 일정을 지금 읽는다 */
export const readRpc = defineRpc({ name: "read", input: z.object({}), output: answer });
/** 앱이 켜질 때 한 번 부른다. 서버가 브리핑 대화를 열 수 있게 되는 때다. */
export const wakeRpc = defineRpc({ name: "wake", input: z.object({}), output: z.object({}) });
