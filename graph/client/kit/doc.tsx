// 복사본. 원본은 plugins/kit/doc.tsx. 고칠 때는 원본을 고치고 node plugins/sync.mjs
// 계획서·질문·인계 제안·보고서. 대화 안의 카드와 옆 칸의 자세히가 같은 본문을 쓴다. 모양은 지금 허브의 결과 카드와 결과 시트다.
import { useEffect, useState, type ReactNode } from "react";
import { Platform, Text, View } from "react-native";
import { Icon } from "@getpaseo/plugin/client/ui";
import { clock, docLabel, type Choice, type Doc, type DocInput } from "../../shared/record";
import { Button, buttonFace, buttonTextColor } from "./button";
import { Field } from "./field";
import { Fold, FoldChevron } from "./fold";
import { dismissKeyboard } from "./keyboard";
import { PlanCard, PlanList, PlanSection, StatusDot, type Theme } from "./parts";
import { Press } from "./press";
import { SheetFrame } from "./sheet-frame";
import { isDarkSurface, pressTarget, radius, space, type } from "./style";

const yes = { plan: "승인", report: "확인", handoff: "넘기기", question: "" };
export const docWaits = { plan: "승인 기다림", report: "확인 기다림", handoff: "답 기다림", question: "답 기다림" };
export const docOutcome = (doc: Doc) => { const choice = doc.answer?.choice, spoken = doc.answer?.said; return doc.said && !spoken ? doc.kind === "handoff" ? "고친 제안으로 바뀜" : "대화에서 답함" : doc.kind === "plan" ? choice === "yes" ? spoken ? "말로 승인함" : "승인함" : choice === "no" ? "그만둠" : "고칠 것 보냄" : doc.kind === "handoff" ? choice !== "yes" ? "그만둠" : doc.opened ? "넘김" : "넘기는 중" : doc.kind === "question" ? "답함" : choice === "fix" ? "고칠 것 보냄" : "확인함"; };
const counts = (doc: Doc) => doc.kind === "plan" ? `나눠 맡길 일 ${doc.input.steps.length}건 · 정한 것 ${doc.input.summary.length - 1}건 · 되묻는 경우 ${doc.input.askIf.length}건`
  : doc.kind === "handoff" ? `결과물 ${doc.input.output.length}건 · 지킬 것 ${doc.input.keep.length}건 · 알아낸 것 ${doc.input.found.length}건`
  : doc.kind === "question" ? `해 본 것 ${doc.input.tried?.length ?? 0}건` : `못 한 것 ${doc.input.notDone.length}건 · 정한 것 ${doc.input.decided.length}건 · 검증 ${doc.input.verified.length}건`;

function Steps({ theme, steps }: { theme: Theme; steps: DocInput["plan"]["steps"] }) {
  const c = theme.colors, [open, setOpen] = useState<string | null>(null), names = new Map(steps.map(step => [step.item, step.title]));
  return <View>{steps.map((step, index) => <View key={step.item} style={index ? { borderTopWidth: 1, borderColor: c.border } : undefined}>
    <Press accessibilityRole="button" accessibilityLabel={`${step.title}. 완료 기준 ${step.acceptance.length}개`} accessibilityState={{ expanded: open === step.item }} onPress={() => setOpen(open === step.item ? null : step.item)} pressedColor={c.surface2} focusColor={c.foreground}
      face={{ ...pressTarget, minHeight: 56, flexDirection: "row", alignItems: "center", gap: space[8], paddingVertical: space[8] }}>
      <Text style={{ ...type.label, color: c.foregroundMuted, minWidth: 20 }}>{step.item}</Text>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}><Text style={{ ...type.label, color: c.foreground }}>{step.title}</Text>
        <Text style={{ ...type.caption, color: c.foregroundMuted }}>{[step.owner, step.after?.length ? `${step.after.map(id => names.get(id) ?? id).join(", ")} 뒤` : null, `완료 기준 ${step.acceptance.length}개`].filter(Boolean).join(" · ")}</Text></View>
      <FoldChevron open={open === step.item} color={c.foregroundMuted} /></Press>
    <Fold open={open === step.item}><View style={{ paddingBottom: space[12], paddingLeft: 28, gap: space[8] }}>{step.acceptance.map(line => <Text key={line} selectable style={{ ...type.body, fontSize: 15, color: c.foreground }}>{line}</Text>)}</View></Fold>
  </View>)}</View>;
}

/** 문서의 본문. 자세히와 그래프의 노드 상세가 같이 쓴다. */
export function DocBody({ theme, doc }: { theme: Theme; doc: Doc }) {
  const c = theme.colors, say = (text: string) => <Text selectable style={{ ...type.body, color: c.foreground }}>{text}</Text>;
  const card = (title: string, children: ReactNode, count?: number) => <PlanCard theme={theme}><PlanSection theme={theme} name={title} extra={count === undefined ? undefined : `${count}건`} first>{children}</PlanSection></PlanCard>;
  const list = (title: string, items: readonly string[], counted = false) => card(title, <PlanList theme={theme} items={items} />, counted ? items.length : undefined);
  if (doc.kind === "handoff") { const d = doc.input; return <>{list("결과물", d.output, true)}{list("지킬 것", d.keep, true)}{list("지금까지 알아낸 것", d.found, true)}{d.where ? card("일할 폴더", <Text selectable style={{ ...type.body, color: c.foreground }}>{d.where}</Text>) : null}</>; }
  if (doc.kind === "plan") { const d = doc.input, more = doc.dispatch; return <>{d.changed ? card("인계 제안에서 달라진 것", say(d.changed)) : null}{card("나눠 맡길 일", <Steps theme={theme} steps={d.steps} />, d.steps.length)}{more ? <>{list("결과물", more.output, true)}{list("지킬 것", more.keep, true)}</> : null}{list("정한 것", d.summary.slice(1), true)}{list("승인하면 함께 허락되는 것", d.grants)}{list("되묻는 경우", d.askIf)}{more ? <>{list("지금까지 알아낸 것", more.found, true)}{card("일할 폴더", say(more.where))}</> : null}</>; }
  if (doc.kind === "question") { const d = doc.input; return <>{card("계획에서 바뀌는 것", say(d.changes))}{list("해 본 것", d.tried ?? [])}{card("고르면 달라지는 것", <View style={{ gap: space[12] }}>{d.options.map(option => <View key={option.label} style={{ gap: 2 }}><Text style={{ ...type.label, color: c.foreground }}>{option.label}{option.recommended ? " · 추천" : ""}</Text><Text selectable style={{ ...type.body, fontSize: 15, color: c.foregroundMuted }}>{option.cost}</Text></View>)}</View>)}</>; }
  const d = doc.input;
  return <>{list("한 것", d.done)}{list("못 한 것", d.notDone)}{list("정한 것", d.decided, true)}{list("허락받아 한 것", d.grantsUsed)}
    {card("검증", <View style={{ gap: space[12] }}>{d.verified.map((row, index) => <View key={index} style={{ gap: 2 }}><Text selectable style={{ fontFamily: Platform.OS === "web" ? "ui-monospace, Consolas, monospace" : "monospace", fontSize: 13, lineHeight: 20, color: c.foreground, ...(Platform.OS === "web" ? { overflowWrap: "anywhere" } : {}) } as any}>{row.command}</Text><Text selectable style={{ ...type.body, fontSize: 15, color: c.foregroundMuted }}>{row.result}</Text></View>)}</View>, d.verified.length)}</>;
}

/** 답하는 단추. 보내는 동안에는 두 번 눌리지 않고, 실패하면 그 자리에 까닭이 남는다. */
export function DocAnswer({ theme, doc, onAnswer }: { theme: Theme; doc: Doc; onAnswer(pick: Choice): void | Promise<unknown> }) {
  const c = theme.colors, half = { flex: 1 } as const, [fix, setFix] = useState<string | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const send = async (pick: Choice) => { if (busy) return; dismissKeyboard(); setBusy(true); setError(null); try { await onAnswer(pick); setFix(null); } catch (reason) { setError(doc.kind === "plan" && doc.dispatch && reason instanceof Error ? reason.message : "보내지 못했습니다. 다시 눌러 주세요."); } finally { setBusy(false); } };
  const primary = (label: string, act: () => void) => <Press accessibilityRole="button" accessibilityLabel={`${doc.input.title} · ${label}`} disabled={busy} onPress={act} style={{ flex: 1, alignSelf: "stretch" }} pressedColor={c.accent} focusColor={c.foreground} face={{ ...buttonFace(theme, "primary"), flexDirection: "row", gap: 6 }}>
    <Icon name="Check" size={18} color={buttonTextColor(theme, true, false)} /><Text style={{ ...type.label, color: buttonTextColor(theme, true, false) }}>{label}</Text></Press>;
  const failed = error ? <Text accessibilityLiveRegion="polite" style={{ ...type.caption, color: c.statusDanger }}>{error}</Text> : null, asked = doc.kind === "question" ? "직접 적기" : "고칠 것";
  if (fix !== null) return <View style={{ gap: space[8] }}>
    <Field accessibilityLabel={asked} autoFocus multiline value={fix} onChangeText={setFix} placeholder={asked} placeholderTextColor={c.foregroundMuted} style={{ ...type.body, color: c.foreground, minHeight: 96, padding: space[12], borderRadius: radius.control, borderWidth: 1, borderColor: c.foregroundMuted, backgroundColor: c.surface1 }} />
    {failed}<View style={{ flexDirection: "row", gap: space[8] }}><View style={half}><Button theme={theme} compact fill label="닫기" onPress={() => { dismissKeyboard(); setFix(null); }} /></View><View style={half}><Button theme={theme} compact fill variant="primary" label="보내기" disabled={busy || !fix.trim()} onPress={() => void send({ choice: "fix", text: fix.trim() })} /></View></View></View>;
  if (doc.kind === "question") return <View style={{ gap: space[8] }}>{failed}
    {doc.input.options.map(option => <Press key={option.label} accessibilityRole="button" accessibilityLabel={`${option.label}. ${option.cost}`} disabled={busy} onPress={() => void send({ choice: "pick", text: option.label })} pressedColor={c.surface2} focusColor={c.foreground}
      face={{ ...pressTarget, gap: 2, paddingHorizontal: space[12], paddingVertical: space[8], borderRadius: radius.control, borderWidth: 1, borderColor: option.recommended ? c.foreground : c.border }}>
      <Text style={{ ...type.label, color: c.foreground }}>{option.label}{option.recommended ? " · 추천" : ""}</Text><Text style={{ ...type.caption, color: c.foregroundMuted }}>{option.cost}</Text></Press>)}
    <Button theme={theme} compact fill label="직접 적기" onPress={() => setFix("")} /></View>;
  return <View style={{ gap: space[8] }}>{failed}<View style={{ flexDirection: "row", gap: space[8] }}><View style={half}>{doc.kind === "handoff" ? <Button theme={theme} compact fill label="그만두기" disabled={busy} onPress={() => void send({ choice: "no" })} /> : <Button theme={theme} compact fill label="고칠 것" onPress={() => setFix("")} />}</View>
    {primary(yes[doc.kind], () => void send({ choice: "yes" }))}</View></View>;
}

/** 대화 안의 카드. onDetail이 있으면 자세히는 옆 칸에서, 없으면 카드 안에서 펼친다. */
export function DocCard({ theme, doc, from, onAnswer, onDetail, beside = false }: { theme: Theme; doc: Doc; from: string; onAnswer(pick: Choice): void | Promise<unknown>; onDetail?(): void; /** 옆 칸에서 읽는 중. 답한 문서처럼 한 줄로 접는다 */ beside?: boolean }) {
  const c = theme.colors, caption = { ...type.caption, color: c.foregroundMuted }, [open, setOpen] = useState(false), detail = onDetail ?? (() => setOpen(!open)), answered = !!doc.answer, meta = [docLabel(doc), from, clock(doc.at)].filter(Boolean).join(" · "), state = doc.answer ? docOutcome(doc) : docWaits[doc.kind];
  useEffect(() => { if (answered) setOpen(false); }, [answered]); // 답하면 한 줄로 접는다
  if (doc.answer || beside) return <View testID={`doc-card-${doc.kind}`}><Press accessibilityRole="button" accessibilityLabel={`${state} · ${doc.input.title}`} onPress={detail} pressedColor={c.surface2} focusColor={c.foreground} face={{ ...pressTarget, gap: space[4], paddingVertical: space[8], borderBottomWidth: 1, borderColor: c.border }}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><StatusDot color={doc.answer ? c.foregroundMuted : c.statusWarning} /><Text style={caption}>{state}{doc.answer?.said && doc.answer.text ? ` “${doc.answer.text.slice(0, 40)}”` : ""} · {meta}</Text></View>
    <View style={{ flexDirection: "row", alignItems: "center", gap: space[8] }}><Text style={{ ...type.label, color: c.foreground, flex: 1, minWidth: 0 }}>{doc.input.title}</Text><Icon name="ChevronRight" size={18} color={c.foregroundMuted} /></View></Press>
    {open && <View style={{ gap: space[12], paddingTop: space[12] }}><DocBody theme={theme} doc={doc} /></View>}</View>;
  return <PlanCard theme={theme} testID={`doc-card-${doc.kind}`}>
    <View style={{ gap: space[4] }}><View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><StatusDot color={c.statusWarning} /><Text style={{ ...type.caption, color: c.foreground, flexShrink: 1 }}>{docWaits[doc.kind]} · {meta}</Text></View>
      <Text accessibilityRole="header" style={{ ...type.label, fontSize: 16, lineHeight: 24, color: c.foreground }}>{doc.input.title}</Text></View>
    {doc.kind === "report" ? <PlanList theme={theme} items={doc.input.done} /> : <Text selectable style={{ ...type.body, color: c.foreground }}>{doc.kind === "plan" ? doc.input.summary[0] : doc.kind === "handoff" ? doc.input.goal : doc.input.decide}</Text>}
    {doc.kind === "plan" && doc.input.changed ? <PlanSection theme={theme} name="인계 제안에서 달라진 것"><Text selectable style={{ ...type.body, color: c.foreground }}>{doc.input.changed}</Text></PlanSection> : null}
    {doc.kind === "plan" ? <PlanSection theme={theme} name="승인하면 함께 허락되는 것"><PlanList theme={theme} items={doc.input.grants} /></PlanSection> : null}
    {doc.kind === "question" ? <PlanSection theme={theme} name="계획에서 바뀌는 것"><Text selectable style={{ ...type.body, color: c.foreground }}>{doc.input.changes}</Text></PlanSection> : null}
    {doc.kind === "handoff" && doc.input.where ? <PlanSection theme={theme} name="일할 폴더"><Text selectable style={{ ...type.body, color: c.foreground }}>{doc.input.where}</Text></PlanSection> : null}
    <Press accessibilityRole="button" accessibilityLabel={`자세히 · ${counts(doc)}`} onPress={detail} pressedColor={c.surface2} focusColor={c.foreground} face={{ ...pressTarget, flexDirection: "row", alignItems: "center", gap: space[8], paddingHorizontal: space[12], paddingVertical: space[8], borderRadius: radius.control, backgroundColor: isDarkSurface(c.surface0) ? c.surface1 : c.surface2 }}>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}><Text style={{ ...type.label, color: c.foreground }}>자세히</Text><Text style={caption}>{counts(doc)}</Text></View><Icon name={open ? "ChevronDown" : "ChevronRight"} size={20} color={c.foreground} /></Press>
    {open && <DocBody theme={theme} doc={doc} />}
    <DocAnswer theme={theme} doc={doc} onAnswer={onAnswer} />
  </PlanCard>;
}
/** 옆 칸(휴대폰은 아래 시트)에 여는 자세히 */
export function DocSheet({ theme, compact, doc, from, onAnswer, onClose }: { theme: Theme; compact: boolean; doc: Doc; from: string; onAnswer(pick: Choice): void | Promise<unknown>; onClose(): void }) {
  return <SheetFrame theme={theme} compact={compact} title={doc.input.title} meta={[docLabel(doc), from, clock(doc.at), doc.answer ? docOutcome(doc) : docWaits[doc.kind]].filter(Boolean).join(" · ")} onClose={onClose}
    footer={doc.answer ? undefined : <DocAnswer theme={theme} doc={doc} onAnswer={onAnswer} />}><DocBody theme={theme} doc={doc} /></SheetFrame>;
}
