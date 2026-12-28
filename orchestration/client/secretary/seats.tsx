// "대화 목록"을 누르면 보이는 지난 비서 대화. 고르면 이 화면에서 이어진다.
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { Loading, Modal } from "@getpaseo/plugin/client/ui";
import { dayOf, listSeats, type SeatRow } from "../../shared/rpc";
import { clock } from "../../shared/record";
import { FailureLine } from "../kit/failure-line";
import { useRpc } from "../kit/own-client";
import { Press } from "../kit/press";
import { pressTarget, radius, space, type } from "../kit/style";

export function Seats({ theme, current, onPick, onClose }: { theme: PluginScreenProps["theme"]; current: string | null; onPick(id: string): void; onClose(): void }) {
  const c = theme.colors, load = useRpc(listSeats), [rows, setRows] = useState<SeatRow[] | null>(null), [problem, setProblem] = useState<string | null>(null);
  useEffect(() => { let live = true; load({}).then(out => { if (live) setRows(out.rows); }, error => { if (live) setProblem(String(error?.message ?? error)); }); return () => { live = false; }; }, [load]);
  return <Modal title="대화 목록" open onOpenChange={open => { if (!open) onClose(); }}><Modal.Content contentContainerStyle={{ padding: space[8], gap: 0 }}>
    {problem ? <FailureLine theme={theme} compact text={problem} /> : !rows ? <Loading /> : <View testID="seat-list">{rows.map(row => <Press key={row.id} accessibilityRole="button" accessibilityLabel={row.name} accessibilityState={{ selected: row.id === current }} onPress={() => onPick(row.id)} pressedColor={c.surface2} focusColor={c.foreground}
      face={{ ...pressTarget, flexDirection: "row", alignItems: "center", gap: space[12], paddingHorizontal: space[12], borderRadius: radius.control, backgroundColor: row.id === current ? c.surface2 : undefined }}>
      <Text numberOfLines={1} style={{ ...type.body, color: c.foreground, flex: 1, minWidth: 0 }}>{row.name}</Text><Text style={{ ...type.caption, color: c.foregroundMuted }}>{dayOf(row.at)} {clock(row.at)}</Text></Press>)}</View>}
  </Modal.Content></Modal>;
}
