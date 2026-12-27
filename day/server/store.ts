// 장부 파일 하나를 읽고 쓰는 한 곳. 화면, 도구, 알림, 브리핑이 모두 여기로만 고친다. 고치면 보고 있는 화면에 바로 보낸다.
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { briefSchema, change, emptyLedger, ledgerSchema, noteSchema, reminderSchema, settingSchema, shown, todoSchema, type Change, type Ledger } from "../shared/ledger";
import { each } from "../shared/record";
import { dayOf } from "../shared/time";
import type { Day, Schedule } from "../shared/rpc";

export const folder = () => path.join(process.env.PASEO_HOME || path.join(os.homedir(), ".paseo"), "plugin-data", "ez-day");
export const offsetNow = () => -new Date().getTimezoneOffset();
export type Store = ReturnType<typeof openStore>;

export function openStore(dir = folder()) {
  const file = path.join(dir, "day.json"), watching = new Set<(day: Day) => void>();
  let ledger = load(file), schedules: Schedule[] = [], rev = 0, made = 0;
  /** 화면이 받는 것. 지운 줄과 보낸 알림, 어제의 브리핑은 빠진다. */
  const day = (): Day => ({ rev, offset: offsetNow(), setting: ledger.setting, todos: ledger.todos.filter(shown), notes: ledger.notes.filter(shown), reminders: ledger.reminders.filter(shown), brief: ledger.brief?.day === dayOf(new Date().toISOString(), offsetNow()) ? ledger.brief : null, schedules });
  const tell = () => { rev = Math.max(rev + 1, Date.now()); const now = day(); for (const one of watching) one(now); };
  tell();
  return {
    get: () => ledger, day, watchers: () => watching.size,
    /** 다시 열 때 읽을 수 있는 장부만 적는다. 아니면 앞의 것을 지키고 false. */
    put(next: Ledger): boolean {
      if (next === ledger) return true;
      const read = ledgerSchema.safeParse(next); if (!read.success) { console.error("[장부] 모양이 달라 저장하지 않았습니다", read.error.issues.map(one => `${one.path.join(".")}: ${one.message}`)); return false; }
      save(file, next); ledger = next; tell(); return true;
    },
    change(input: Change): { id?: string; error?: string } {
      const now = new Date().toISOString(), out = change(ledger, input, now, offsetNow(), `${input.kind}-${Date.now().toString(36)}${(made++).toString(36)}`);
      if (typeof out === "string") return { error: out };
      return this.put(out.ledger) ? { id: out.id } : { error: "저장하지 못했습니다. 글과 때의 모양을 확인합니다." };
    },
    /** 예약 작업은 Paseo의 것이라 장부에 적지 않는다. */
    putSchedules(next: Schedule[]) { if (JSON.stringify(next) !== JSON.stringify(schedules)) { schedules = next; tell(); } },
    watch(listener: (day: Day) => void) { watching.add(listener); listener(day()); return () => { watching.delete(listener); }; },
  };
}

function load(file: string): Ledger {
  if (!fs.existsSync(file)) return emptyLedger();
  const text = fs.readFileSync(file, "utf8"), kept = file.replace(/\.json$/, `.broken-${Date.now()}.json`); // 파일을 열지 못한 것은 깨진 것이 아니다. 빈 장부로 시작하지 않고 던진다.
  let raw: Partial<Record<keyof Ledger, unknown>> | null = null; try { raw = JSON.parse(text); } catch { /* 아래에서 옆에 둔다 */ }
  const whole = ledgerSchema.safeParse(raw); if (whole.success) return whole.data;
  // 깨진 칸과 줄만 버리고 나머지는 살린다. 원래 파일은 옆에 남겨 둔다.
  fs.copyFileSync(file, kept); console.error(`[장부] 읽지 못한 곳이 있어 원래 파일을 ${kept}에 남겼습니다`, whole.error.issues.map(one => `${one.path.join(".")}: ${one.message}`));
  const empty = emptyLedger(), ledger: Ledger = { ...empty, setting: settingSchema.safeParse(raw?.setting).data ?? empty.setting, todos: each(todoSchema, raw?.todos), notes: each(noteSchema, raw?.notes), reminders: each(reminderSchema, raw?.reminders), brief: briefSchema.safeParse(raw?.brief).data ?? null };
  save(file, ledger); return ledger;
}
/** 쓰다 끊겨도 앞의 장부가 남게 임시 파일에 쓰고 바꾼다. */
function save(file: string, ledger: Ledger) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const next = `${file}.next`; fs.writeFileSync(next, JSON.stringify(ledger, null, 1)); fs.renameSync(next, file);
}
