// 비서가 기억하는 것의 목록. 한 줄을 누르면 고치거나 지운다. 지운 직후에는 되돌릴 수 있다.
import { useState } from "react";
import { Text, View } from "react-native";
import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { ScrollView, useToast } from "@getpaseo/plugin/client/ui";
import { dayOf, folderName, howName, MEMORY_MAX, writeMemory, type Memory } from "../../shared/rpc";
import { Button } from "../kit/button";
import { Field } from "../kit/field";
import { FoldChevron } from "../kit/fold";
import { dismissKeyboard } from "../kit/keyboard";
import { useRpc } from "../kit/own-client";
import { Press } from "../kit/press";
import { pressTarget, radius, readWidth, space, type } from "../kit/style";

export function Memories({ theme, compact, list }: { theme: PluginScreenProps["theme"]; compact: boolean; list: Memory[] }) {
  const c = theme.colors, write = useRpc(writeMemory), toast = useToast(), [open, setOpen] = useState<string | null>(null), [draft, setDraft] = useState(""), [gone, setGone] = useState<{ row: Memory; index: number } | null>(null), [busy, setBusy] = useState(false);
  const body = { ...type.body, color: c.foreground }, muted = { ...type.caption, color: c.foregroundMuted };
  /** 저장이 끝나면 목록은 구독으로 온다. 그사이 비서가 지운 줄이면 알린다. */
  const send = async (input: Parameters<typeof write>[0], then: () => void) => {
    dismissKeyboard(); setBusy(true);
    try { if ((await write(input)).done) then(); else toast.error("이미 바뀐 기억입니다."); } catch (error) { toast.error(`저장하지 못했습니다. ${error instanceof Error ? error.message : ""}`.trim()); } finally { setBusy(false); }
  };
  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: compact ? space[16] : space[24], paddingTop: space[8] }}><View testID="memory-list" style={{ width: "100%", maxWidth: readWidth, alignSelf: "center", gap: space[12] }}>
    {gone && <View style={{ flexDirection: "row", alignItems: "center", gap: space[8] }}><Text numberOfLines={1} style={{ ...muted, flex: 1 }}>지웠습니다 · {gone.row.text}</Text><Button theme={theme} compact label="되돌리기" disabled={busy} onPress={() => void send({ op: "restore", ...gone }, () => setGone(null))} /></View>}
    {!list.length ? <Text style={body}>비서가 기억하는 것이 없습니다.</Text> : <View style={{ borderTopWidth: 1, borderColor: c.border }}>{list.map((row, index) => <View key={row.id} style={{ borderBottomWidth: 1, borderColor: c.border }}>
      <Press accessibilityRole="button" accessibilityLabel={`기억 더 보기 · ${row.text}`} accessibilityState={{ expanded: open === row.id }} onPress={() => { setOpen(open === row.id ? null : row.id); setDraft(row.text); }} pressedColor={c.surface2} focusColor={c.foreground} face={{ ...pressTarget, flexDirection: "row", alignItems: "center", gap: space[8], paddingVertical: space[8] }}>
        <View style={{ flex: 1, minWidth: 0 }}><Text style={{ ...body, fontWeight: "600" }}>{row.text}</Text><Text style={muted}>{dayOf(row.at)} · {howName[row.how]}{row.place ? ` · ${folderName(row.place)}` : ""}</Text></View><FoldChevron open={open === row.id} color={c.foregroundMuted} /></Press>
      {open === row.id && <View style={{ gap: space[8], paddingBottom: space[12] }}>{row.from ? <Text style={muted}>적은 대화 · {row.from}</Text> : null}
        <Field accessibilityLabel="기억 고치기" multiline value={draft} onChangeText={setDraft} maxLength={MEMORY_MAX} style={{ ...body, minHeight: 56, padding: space[12], borderRadius: radius.control, backgroundColor: c.surface2 }} />
        <View style={{ flexDirection: "row", gap: space[8] }}><Button theme={theme} compact variant="primary" label="저장" disabled={busy || !draft.trim() || draft.trim() === row.text} onPress={() => void send({ op: "edit", id: row.id, text: draft.trim() }, () => setOpen(null))} />
          <Button theme={theme} compact label="지우기" disabled={busy} onPress={() => void send({ op: "remove", id: row.id }, () => { setGone({ row, index }); setOpen(null); })} /></View></View>}
    </View>)}</View>}
    <Text style={muted}>비서에게 추가나 수정을 요청할 수 있습니다.</Text>
  </View></ScrollView>;
}
