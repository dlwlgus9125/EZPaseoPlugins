// 할 일, 알림, 메모 하나를 더하거나 고치는 창.
import { useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import type { Change, Note, Reminder, Todo } from "../shared/ledger";
import { dayAfter, dayOf, readWritten, weekday, written, type Repeat } from "../shared/time";
import { Button } from "./kit/button";
import { Field } from "./kit/field";
import { FormSheet } from "./kit/form-sheet";
import { dismissKeyboard } from "./kit/keyboard";
import { LoadingButton, useSuccessDwell } from "./kit/loading-button";
import { useMotionEnvironment, useMotionScope } from "./kit/motion";
import type { Theme } from "./kit/parts";
import { Press } from "./kit/press";
import { ChoiceMark, SelectionTint } from "./kit/selection";
import { pressHeight, pressTarget, radius, space, type } from "./kit/style";

export type Editing = { kind: "todo"; row?: Todo } | { kind: "note"; row?: Note } | { kind: "reminder"; row?: Reminder };
const names = { todo: "할 일", note: "메모", reminder: "알림" }, texts = { todo: "할 일", note: "메모", reminder: "알릴 내용" }, longest = { todo: 200, note: 2000, reminder: 200 };

/** onSave와 onRemove는 저장하지 못한 까닭을 돌려준다. 다 되면 빈 값이다. */
export function Editor({ theme, compact, editing, offset, onSave, onRemove, onClose }: {
  theme: Theme; compact: boolean; editing: Editing; offset: number; onSave(change: Change): Promise<string | undefined>; onRemove(): Promise<string | undefined>; onClose(): void;
}) {
  const { kind, row } = editing, c = theme.colors, body = { ...type.body, color: c.foreground }, muted = { ...type.caption, color: c.foregroundMuted };
  const [text, setText] = useState(row?.text ?? ""), [due, setDue] = useState(kind === "todo" ? editing.row?.dueDate ?? "" : "");
  const [repeat, setRepeat] = useState<Repeat>(kind === "reminder" && editing.row ? editing.row.repeat : { kind: "once", at: "" }), [when, setWhen] = useState(repeat.kind === "once" && repeat.at ? written(repeat.at, offset) : ""), [quick, setQuick] = useState("");
  const [busy, setBusy] = useState(false), [saved, setSaved] = useState(false), [error, setError] = useState<string | null>(null), env = useMotionEnvironment(useMotionScope()), animate = env?.reduceMotion === false && env.foreground;
  useSuccessDwell(saved, animate, onClose);

  const now = new Date().toISOString(), today = dayOf(now, offset), at = readWritten(when, offset), dueWrong = !!due && !readWritten(`${due} 00:00`, offset);
  const timeWrong = kind === "reminder" && (repeat.kind === "once" ? !at : !/^([01]\d|2[0-3]):[0-5]\d$/.test(repeat.time)), can = !!text.trim() && text.trim().length <= longest[kind] && !dueWrong && !timeWrong;
  async function run(work: () => Promise<string | undefined>, done: () => void) {
    if (busy) return; dismissKeyboard(); setBusy(true); setError(null);
    const wrong = await work(); if (wrong) { setError(wrong); setBusy(false); } else done();
  }
  const save = () => run(() => onSave({ op: row ? "edit" : "add", kind, ...(row ? { id: row.id } : {}), text, ...(kind === "todo" ? { dueDate: due.trim() || null } : {}), ...(kind === "reminder" ? { repeat: repeat.kind === "once" ? { kind: "once", at: at! } : repeat } : {}) }), () => setSaved(true));

  const wrap = { flexDirection: "row", flexWrap: "wrap", gap: 8 } as const;
  const field = (label: string, value: string, change: (value: string) => void, multiline = false, wrong?: string | false) => <View style={{ gap: 8 }}><Text style={muted}>{label}</Text>
    <Field accessibilityLabel={label} value={value} onChangeText={change} editable={!busy} multiline={multiline} style={{ ...body, minHeight: multiline ? 72 : pressHeight(compact), maxHeight: multiline ? 160 : undefined, padding: 8, borderRadius: radius.control, backgroundColor: c.surface2 }} />
    {wrong ? <Text accessibilityLiveRegion="polite" style={{ ...muted, color: c.statusDanger }}>{wrong}</Text> : null}
  </View>;
  const choice = (label: string, selected: boolean, onPress: () => void): ReactNode => <Press key={label} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected, disabled: busy }} disabled={busy} pressedColor={c.surface2} focusColor={c.foreground} onPress={onPress}
    face={{ ...pressTarget, flexDirection: "row", alignItems: "center", gap: space[8], padding: space[8], borderRadius: radius.control, borderWidth: 1, borderColor: c.foregroundMuted, backgroundColor: c.surface0 }}>
    {selected && <SelectionTint theme={theme} />}<ChoiceMark theme={theme} checked={selected} /><Text style={{ ...type.label, color: c.foreground }}>{label}</Text>
  </Press>;

  const dues: [string, string][] = [["없음", ""], ["오늘", today], ["내일", dayAfter(today, 1)]];
  const quicks: [string, () => string][] = [["10분 뒤", () => written(new Date(Date.now() + 10 * 60_000).toISOString(), offset)], ["1시간 뒤", () => written(new Date(Date.now() + 60 * 60_000).toISOString(), offset)], ["내일 아침", () => `${dayAfter(dayOf(new Date().toISOString(), offset), 1)} 09:00`]];
  function pickRepeat(next: Repeat["kind"]) {
    if (next === repeat.kind) return; setQuick("");
    const base = written(kind === "reminder" && editing.row ? editing.row.nextDueAt : at ?? now, offset), time = repeat.kind === "once" ? base.slice(11) : repeat.time;
    if (next === "once") { setRepeat({ kind: "once", at: "" }); if (row) setWhen(base); } else setRepeat(next === "daily" ? { kind: "daily", time } : { kind: "weekly", time, weekday: weekday(base.slice(0, 10)) });
  }
  return <FormSheet theme={theme} compact={compact} title={`${names[kind]} ${row ? "편집" : "추가"}`} error={error} onClose={() => { if (!busy) onClose(); }} actions={<>
    <LoadingButton theme={theme} compact={compact} label="저장" primary disabled={!can} phase={saved ? "success" : busy ? "pending" : "idle"} animateSuccess={animate} onPress={save} />
    {row && <Button theme={theme} compact={compact} label="지우기" disabled={busy} onPress={() => void run(onRemove, onClose)} motion />}
    <Button theme={theme} compact={compact} label="취소" disabled={busy} onPress={onClose} motion />
  </>}>
    {field(texts[kind], text, setText, kind !== "todo", text.trim().length > longest[kind] && `${longest[kind]}자까지 적을 수 있습니다.`)}
    {kind === "todo" && <><View style={wrap}>{dues.map(([label, value]) => choice(label, due === value, () => setDue(value)))}</View>
      {field("기한", due, setDue, false, dueWrong && "실제 날짜를 YYYY-MM-DD 형식으로 적어 주세요.")}</>}
    {kind === "reminder" && <>
      {repeat.kind === "once" ? <>{field("시각", when, value => { setWhen(value); setQuick(""); }, false, timeWrong && "실제 날짜와 시각을 YYYY-MM-DD HH:MM 형식으로 적어 주세요.")}
        <View style={wrap}>{quicks.map(([label, make]) => choice(label, quick === label, () => { setWhen(make()); setQuick(label); }))}</View></>
        : field("시각", repeat.time, time => setRepeat({ ...repeat, time }), false, timeWrong && "시각을 HH:MM 형식으로 적어 주세요.")}
      <Text style={muted}>반복</Text>
      <View style={wrap}>{([["한 번", "once"], ["매일", "daily"], ["매주 같은 요일", "weekly"]] as const).map(([label, value]) => choice(label, repeat.kind === value, () => pickRepeat(value)))}</View>
    </>}
  </FormSheet>;
}
