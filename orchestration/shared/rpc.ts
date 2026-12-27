// 비서 화면과 서버가 주고받는 것. 이름은 여기에만 적는다.
import { defineRpc, defineSubscription } from "@getpaseo/plugin";
import { z } from "zod";

/** 비서가 기억하는 한 줄. from은 적은 대화의 이름이고, 옮겨 온 것에는 없다. place가 있으면 그 폴더의 일에만 맞는 기억이다. */
export const memorySchema = z.object({ id: z.string().min(1), text: z.string().min(1), at: z.string().min(1), how: z.enum(["said", "asked", "edited", "confirmed"]), from: z.string().optional(), place: z.string().optional() });
export type Memory = z.output<typeof memorySchema>;
export const howName: Record<Memory["how"], string> = { said: "직접 말씀하심", asked: "기억해 달라고 하심", edited: "직접 고치심", confirmed: "확인하심" };
export const MEMORY_MAX = 300;
export const folderName = (place: string) => place.split(/[\\/]/).filter(Boolean).at(-1) ?? place;
/** 12월 25일 */
export const dayOf = (at: string) => { const day = new Date(at); return `${day.getMonth() + 1}월 ${day.getDate()}일`; };

const nothing = z.object({});
/** 앱이 켜져 있는 동안 서버가 넘기기를 지켜본다. */
export const watchHandoff = defineSubscription({ name: "handoff.watch", input: nothing, event: nothing });
/** 마지막 비서 대화를 연다. fresh면 새 대화. 열지 못하면 까닭이 온다. */
export const openSeat = defineRpc({ name: "secretary.open", input: z.object({ fresh: z.boolean() }), output: z.object({ id: z.string().optional(), problem: z.string().optional() }) });
const seatRow = z.object({ id: z.string(), name: z.string(), at: z.string() });
export type SeatRow = z.output<typeof seatRow>;
/** 비서 대화들. 이름은 처음 하신 말씀이고, 최근 것이 위다. */
export const listSeats = defineRpc({ name: "secretary.list", input: nothing, output: z.object({ rows: z.array(seatRow) }) });
/** 기억이 바뀔 때마다 전체 목록이 온다. */
export const watchMemory = defineSubscription({ name: "memory.watch", input: nothing, event: z.object({ items: z.array(memorySchema) }) });
/** 화면에서 고치기, 지우기, 되돌리기. 이미 지워진 줄이면 done이 false다. */
export const writeMemory = defineRpc({ name: "memory.write", input: z.object({ op: z.enum(["edit", "remove", "restore"]), id: z.string().optional(), text: z.string().max(MEMORY_MAX).optional(), row: memorySchema.optional(), index: z.number().int().min(0).optional() }), output: z.object({ done: z.boolean() }) });

const careRow = z.object({ id: z.string(), title: z.string(), line: z.string(), detail: z.array(z.string()) });
export type CareRow = z.output<typeof careRow>;
/** 장부에서 화면에 쓰는 줄만 보낸다. */
export const watchCares = defineSubscription({ name: "care.watch", input: nothing, event: z.object({ items: z.array(careRow) }) });
export const dropCare = defineRpc({ name: "care.drop", input: z.object({ id: z.string().min(1) }), output: z.object({ done: z.boolean() }) });
