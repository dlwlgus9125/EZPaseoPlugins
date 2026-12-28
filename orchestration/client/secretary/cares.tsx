// 비서가 챙기는 일. 한 줄을 열어 자세히 보고 그만 챙길 수 있다.
import { useState } from "react";
import { Text, View } from "react-native";
import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { ScrollView, useToast } from "@getpaseo/plugin/client/ui";
import { dropCare, type CareRow } from "../../shared/rpc";
import { Button } from "../kit/button";
import { FoldChevron } from "../kit/fold";
import { dismissKeyboard } from "../kit/keyboard";
import { useRpc } from "../kit/own-client";
import { Press } from "../kit/press";
import { pressTarget, readWidth, space, type } from "../kit/style";

export function Cares({ theme, compact, list }: { theme: PluginScreenProps["theme"]; compact: boolean; list: CareRow[] }) {
  const c = theme.colors, drop = useRpc(dropCare), toast = useToast(), [open, setOpen] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const body = { ...type.body, color: c.foreground }, muted = { ...type.caption, color: c.foregroundMuted };
  // 저장한 목록은 구독으로 돌아오므로 여기서 줄을 따로 빼지 않는다.
  const stop = async (id: string) => {
    dismissKeyboard(); setBusy(true);
    try { if ((await drop({ id })).done) setOpen(current => current === id ? null : current); else toast.error("이미 바뀐 일입니다."); } catch (error) { toast.error(`저장하지 못했습니다. ${error instanceof Error ? error.message : ""}`.trim()); } finally { setBusy(false); }
  };
  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: compact ? space[16] : space[24], paddingTop: space[8] }}><View testID="care-list" style={{ width: "100%", maxWidth: readWidth, alignSelf: "center", gap: space[12] }}>
    {!list.length ? <Text style={body}>비서가 챙기는 일이 없습니다.</Text> : <View style={{ borderTopWidth: 1, borderColor: c.border }}>{list.map(row => <View key={row.id} style={{ borderBottomWidth: 1, borderColor: c.border }}>
      <Press accessibilityRole="button" accessibilityLabel={`챙기는 일 더 보기 · ${row.title}`} accessibilityState={{ expanded: open === row.id }} onPress={() => setOpen(open === row.id ? null : row.id)} pressedColor={c.surface2} focusColor={c.foreground} face={{ ...pressTarget, flexDirection: "row", alignItems: "center", gap: space[8], paddingVertical: space[8] }}>
        <View style={{ flex: 1, minWidth: 0 }}><Text style={{ ...body, fontWeight: "600" }}>{row.title}</Text><Text numberOfLines={1} style={muted}>{row.line}</Text></View><FoldChevron open={open === row.id} color={c.foregroundMuted} /></Press>
      {open === row.id && <View style={{ gap: space[8], paddingBottom: space[12] }}>{row.detail.map((line, index) => <Text key={index} style={muted}>{line}</Text>)}
        <View style={{ flexDirection: "row", gap: space[8] }}><Button theme={theme} compact label="그만 챙기기" disabled={busy} onPress={() => void stop(row.id)} /></View></View>}
    </View>)}</View>}
    <Text style={muted}>비서에게 추가나 수정을 요청할 수 있습니다.</Text>
  </View></ScrollView>;
}
