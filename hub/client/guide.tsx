// 채널의 지침을 줄마다 고치는 화면과 지난 판. 고치는 동작은 설정의 글 화면(orchestration/client/roles.tsx)과 같다.
import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { Icon, Loading, ScrollView } from "@getpaseo/plugin/client/ui";
import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { changes, CHIEF_CHANNEL, type Channel, type ChannelVersion } from "../shared/record";
import { pastVersions, saveChannel } from "./channel-store";
import { Button } from "./kit/button";
import { FailureLine } from "./kit/failure-line";
import { Field } from "./kit/field";
import { FoldChevron } from "./kit/fold";
import { bare, chars, GuideChange, GuideHead, GuideLine, GuideText } from "./kit/guide";
import { dismissKeyboard, useKeyboard } from "./kit/keyboard";
import { Press } from "./kit/press";
import { pressTarget, radius, space, type, weight } from "./kit/style";
import { stamp } from "./model";
import { addLines, guideEnds, setLine } from "./guide-lines";
import { Glyph } from "./ring/glyph";

type Theme = PluginScreenProps["theme"];
const wrong = (error: unknown) => error instanceof Error ? error.message : String(error);
/** 고치는 자리. 줄 번호, 그 줄 뒤에 더하기, 이름 */
type Spot = { line: number } | { after: number } | "name";

/** 이름과 지침. 줄을 누르면 그 자리에서 고친다. */
export function GuideScreen({ theme, hostId, channel: live, onOld, onHide }: { theme: Theme; hostId: string; channel: Channel; onOld(): void; onHide(): void }) {
  const c = theme.colors, body = { ...type.body, color: c.foreground };
  // 고치는 동안에는 고치기 시작한 판을 보인다. 그 사이 다른 곳에서 저장해도 적던 글과 자리가 흔들리지 않는다.
  const [edit, setEdit] = useState<{ spot: Spot; from: Channel } | null>(null), [draft, setDraft] = useState(""), [busy, setBusy] = useState(false), [problem, setProblem] = useState<string | null>(null);
  const channel = edit?.from ?? live, lines = channel.guide.trimEnd().split("\n"), latest = useRef(live); latest.current = live;
  // 고치는 칸이 가리지 않게, 자판이 오르면 그 칸이 위에 오도록, 자판이 없으면 아래의 단추까지 보이도록 민다.
  const scroll = useRef<any>(null), y = useRef(0), seen = useRef({ y: 0, height: 0 }), top = useKeyboard(), typing = top !== null && !!edit;
  const bring = () => scroll.current?.scrollTo({ y: Math.max(0, y.current - 72), animated: false });
  useEffect(() => { if (!typing) return; const timer = setTimeout(bring, 80); return () => clearTimeout(timer); }, [typing]);
  const start = (spot: Spot, text: string) => { setProblem(null); setDraft(text); setEdit({ spot, from: live }); }, stop = () => { dismissKeyboard(); setProblem(null); setEdit(null); };
  const save = async (next: { name?: string; guide?: string }) => {
    if (!edit || busy) return; setBusy(true); setProblem(null);
    try { await saveChannel(hostId, { op: "edit", id: channel.id, ...next }, channel.revision); stop(); }
    catch (error) {
      setProblem(wrong(error));
      // 판이 바뀌어 돌아왔고 고치던 줄이 새 판에도 있으면, 다음 저장은 새 판의 그 줄에 넣는다.
      const now = latest.current, spot = edit.spot; if (now.revision === channel.revision) return;
      const at = spot === "name" ? 0 : now.guide.trimEnd().split("\n").indexOf(lines["line" in spot ? spot.line : spot.after]!);
      if (at >= 0) setEdit({ from: now, spot: spot === "name" ? spot : "line" in spot ? { line: at } : { after: at } });
    } finally { setBusy(false); }
  };
  const editor = (label: string, onSave: () => void, onRemove?: () => void) => <View key="open" onLayout={({ nativeEvent: { layout } }) => { y.current = layout.y; const under = layout.y + layout.height - seen.current.height; if (typing) bring(); else if (under > seen.current.y) scroll.current?.scrollTo({ y: under, animated: false }); }} style={{ gap: space[8], paddingVertical: space[8] }}>
    <Field accessibilityLabel={label} autoFocus multiline={edit?.spot !== "name"} {...(edit?.spot === "name" ? { maxLength: 80 } : {})} value={draft} onChangeText={setDraft} style={{ ...body, minHeight: edit?.spot === "name" ? 48 : 88, padding: space[12], borderRadius: radius.control, borderWidth: 1, borderColor: c.foregroundMuted, backgroundColor: c.surface0, textAlignVertical: "top" }} />
    {problem && <Text accessibilityLiveRegion="polite" style={{ ...type.caption, color: c.statusDanger }}>{problem}</Text>}
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[8] }}><Button theme={theme} compact variant="primary" label="저장" disabled={busy || !draft.trim()} onPress={onSave} />{onRemove && <Button theme={theme} compact label="지우기" disabled={busy} onPress={onRemove} />}<Button theme={theme} compact label="취소" onPress={stop} /></View></View>;
  const row = (key: string, spot: Spot, line: string) => <Press key={key} accessibilityRole="button" accessibilityLabel={`고치기 · ${bare(line)}`} onPress={() => start(spot, spot === "name" ? line : bare(line))} pressedColor={c.surface2} focusColor={c.foreground} face={{ ...pressTarget, justifyContent: "center", paddingVertical: space[4] }}>{spot === "name" ? <Text style={{ ...body, fontWeight: weight.strong }}>{line}</Text> : <GuideLine theme={theme} line={line} />}</Press>;
  const opened = (kind: "line" | "after", index: number) => !!edit && edit.spot !== "name" && kind in edit.spot && (edit.spot as Record<string, number>)[kind] === index;
  const add = (after: number) => opened("after", after) ? editor("새 줄", () => void save({ guide: addLines(channel.guide, after, draft) }))
    : <Press key={`+${after}`} accessibilityRole="button" accessibilityLabel="+ 줄" onPress={() => start({ after }, "")} pressedColor={c.surface2} focusColor={c.foreground} face={{ ...pressTarget, flexDirection: "row", alignItems: "center", gap: space[8] }}><Icon name="Plus" size={14} color={c.foregroundMuted} /><Text style={{ ...type.caption, color: c.foregroundMuted }}>줄</Text></Press>;
  const ends = guideEnds(lines), empty = !channel.guide.trim();
  return <><ScrollView ref={scroll} keyboardShouldPersistTaps="handled" scrollEventThrottle={50} onScroll={({ nativeEvent }) => { seen.current.y = nativeEvent.contentOffset.y; }} onLayout={({ nativeEvent }) => { seen.current.height = nativeEvent.layout.height; if (typing) bring(); /* 자판에 밀려 낮아진 뒤라야 끝의 칸까지 밀린다 */ }} style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: space[8], paddingBottom: space[8] }}>
    <GuideHead theme={theme} text="이름" />
    {edit?.spot === "name" ? editor("이름", () => void save({ name: draft.trim() })) : row("name", "name", channel.name)}
    <View style={{ flexDirection: "row", alignItems: "flex-end", borderTopWidth: 1, borderColor: c.border, marginTop: space[8], paddingTop: space[4] }}><View style={{ flex: 1 }}><GuideHead theme={theme} text="지침" /></View>{empty ? null : <Text style={{ ...type.caption, color: c.foregroundMuted }}>{chars(channel.guide.length)}</Text>}</View>
    {empty ? add(0) : lines.flatMap((line, index) => [!line.trim() ? null : line.startsWith("## ") ? <GuideHead key={index} theme={theme} text={bare(line)} />
      : opened("line", index) ? editor("지침 한 줄", () => void save({ guide: setLine(channel.guide, index, draft) }), () => void save({ guide: setLine(channel.guide, index, null) }))
      : row(String(index), { line: index }, line), ends.has(index) ? add(index) : null])}
  </ScrollView>
    {/* 자판이 오르면 글에 자리를 준다 */}
    {top === null && <View style={{ borderTopWidth: 1, borderColor: c.border, paddingTop: space[8], paddingHorizontal: space[8], flexDirection: "row", alignItems: "center", gap: space[8] }}>
      {live.revision > (live.id === CHIEF_CHANNEL ? 0 : 1) ? <Press accessibilityRole="button" accessibilityLabel="지난 판" onPress={onOld} pressedColor={c.surface2} focusColor={c.foreground} style={{ flex: 1 }} face={{ ...pressTarget, flexDirection: "row", alignItems: "center", gap: space[8], borderRadius: radius.control }}><Icon name="History" size={16} color={c.foreground} /><Text style={{ ...type.label, flex: 1, color: c.foreground }}>지난 판</Text><Glyph name="chevronRight" color={c.foregroundMuted} size={18} /></Press> : <View style={{ flex: 1 }} />}
      {live.id !== CHIEF_CHANNEL && <Button theme={theme} compact label="숨기기" onPress={onHide} />}</View>}</>;
}

/** 저장할 때마다 남은 판. 맨 위가 지금 판이다. */
export function Editions({ theme, compact, hostId, channel, now }: { theme: Theme; compact: boolean; hostId: string; channel: Channel; now: number }) {
  const c = theme.colors, [all, setAll] = useState<ChannelVersion[] | null>(null), [open, setOpen] = useState<number | null>(null), [busy, setBusy] = useState(false), [problem, setProblem] = useState<string | null>(null);
  useEffect(() => { let live = true; pastVersions(hostId, channel.id).then(rows => { if (live) setAll(rows); }, error => { if (live) setProblem(wrong(error)); }); return () => { live = false; }; }, [hostId, channel.id, channel.revision]);
  const restore = async (revision: number) => { if (busy) return; setBusy(true); setProblem(null); try { await saveChannel(hostId, { op: "restore", id: channel.id, revision }, channel.revision); setOpen(null); } catch (error) { setProblem(wrong(error)); } finally { setBusy(false); } };
  const failed = problem ? <FailureLine theme={theme} compact={compact} text={problem} /> : null;
  if (!all) return failed ?? <Loading />;
  return <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: space[8], paddingBottom: space[8] }}>{failed}{all.map((one, index) => { const before = all[index - 1], shown = open === one.revision, title = [`${one.revision}판`, one.at ? stamp(Date.parse(one.at), now) : null].filter(Boolean).join(" · ");
    return <View key={one.revision} style={{ borderBottomWidth: index ? 1 : 0, borderColor: c.border }}>
      <Press accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ expanded: shown }} onPress={() => setOpen(shown ? null : one.revision)} pressedColor={c.surface2} focusColor={c.foreground} face={{ ...pressTarget, flexDirection: "row", alignItems: "center", gap: space[8], paddingVertical: space[8] }}>
        <View style={{ flex: 1, minWidth: 0, gap: space[4] }}><Text style={{ ...type.label, color: c.foreground }}>{title}</Text>{before ? <GuideChange theme={theme} small {...changes(before, one)} /> : <Text numberOfLines={1} style={{ ...type.caption, color: c.foregroundMuted }}>{one.guide.split("\n")[0]}</Text>}</View><FoldChevron open={shown} color={c.foregroundMuted} /></Press>
      {shown && <View style={{ gap: space[12], paddingBottom: space[12] }}>{one.revision !== channel.revision && <Button theme={theme} compact variant="primary" label="이 판으로 되돌리기" disabled={busy} onPress={() => void restore(one.revision)} />}<GuideText theme={theme} text={one.guide} /></View>}
    </View>; }).reverse()}</ScrollView>;
}
