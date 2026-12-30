// 비서 화면. Paseo의 대화 옆에서 챙기는 일과 기억을 본다.
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { AgentChat, Icon, Loading } from "@getpaseo/plugin/client/ui";
import { watchCares, watchMemory, type CareRow, type Memory } from "../../shared/rpc";
import { openSeat } from "../../shared/record";
import { Button } from "../kit/button";
import { useEntryHandled } from "../kit/entry";
import { FailureLine } from "../kit/failure-line";
import { hasPaseoUIExport } from "../kit/host-exports";
import { useRpc, useSubscription } from "../kit/own-client";
import { Press } from "../kit/press";
import { Segment } from "../kit/segment";
import { pressTarget, radius, space } from "../kit/style";
import { Cares } from "./cares";
import { Memories } from "./memories";
import { Seats } from "./seats";

export function SecretaryScreen({ theme, host, layout, navigation }: PluginScreenProps) {
  const c = theme.colors, compact = layout.compact, open = useRpc(openSeat);
  const handled = useEntryHandled("secretary", host.id);
  const [picked, setTab] = useState<"chat" | "care" | "memory">("chat"), [items, setItems] = useState<Memory[] | null>(null), [id, setId] = useState<string | null>(null), [problem, setProblem] = useState<string | null>(null), [listing, setListing] = useState(false);
  const tab = handled && picked === "chat" ? "care" : picked;
  const [careRows, setCareRows] = useState<CareRow[] | null>(null);
  const cares = useSubscription(watchCares, {}, event => setCareRows(event.items));
  const memory = useSubscription(watchMemory, {}, event => setItems(event.items));
  // 새 대화가 열리는 사이에 앞의 대화에 적지 않도록 먼저 비운다.
  const enter = useCallback((fresh: boolean) => { setProblem(null); setId(null); void open({ fresh }).then(out => out.id ? setId(out.id) : setProblem(out.problem ?? "비서 대화를 열지 못했습니다."), error => setProblem(String(error?.message ?? error))); }, [open]);
  useEffect(() => { if (!handled) enter(false); }, [enter, handled]);
  const tool = (label: string, icon: "List" | "Plus", size: number, onPress: () => void) => <Press accessibilityRole="button" accessibilityLabel={label} onPress={onPress} pressedColor={c.surface2} focusColor={c.foreground} face={{ ...pressTarget, alignItems: "center", justifyContent: "center", borderRadius: radius.control }}><Icon name={icon} size={size} color={c.foreground} /></Press>;
  const edge = { padding: compact ? space[16] : space[24] };
  return <View testID="secretary-page" style={{ flex: 1, minHeight: 0, backgroundColor: c.surface0 }}>
    <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: compact ? space[12] : space[16], paddingVertical: space[8] }}>
      <Segment<"chat" | "care" | "memory"> theme={theme} compact={compact} value={tab} onSelect={setTab} options={[...(handled ? [] : [{ value: "chat" as const, label: "대화" }]), { value: "care", label: careRows?.length && cares.status !== "error" ? `챙기는 일 ${careRows.length}` : "챙기는 일", accessibilityLabel: "챙기는 일" }, { value: "memory", label: items?.length ? `기억 ${items.length}` : "기억", accessibilityLabel: "기억" }]} /><View style={{ flex: 1 }} />
      {tab === "chat" && tool("대화 목록", "List", 18, () => setListing(true))}
      {tab === "chat" && tool("새 대화", "Plus", 20, () => enter(true))}
    </View>
    <View style={{ flex: 1, minHeight: 0 }}>
      {tab === "memory" ? items ? <Memories theme={theme} compact={compact} list={items} /> : <View style={edge}>{memory.status === "error" ? <FailureLine theme={theme} compact={compact} text={memory.error.message} /> : <Loading />}</View>
        : tab === "care" ? cares.status === "error" ? <View style={edge}><FailureLine theme={theme} compact={compact} text={cares.error.message} /></View> : careRows ? <Cares theme={theme} compact={compact} list={careRows} /> : <View style={edge}><Loading /></View>
        : problem ? <View style={edge}><FailureLine theme={theme} compact={compact} text={problem} action={{ label: "다시 시도", onPress: () => enter(false) }} /></View>
        : !id ? <View style={edge}><Loading /></View>
        : hasPaseoUIExport("AgentChat") ? <AgentChat key={id} agentId={id} testID="chat-secretary" />
        : <View style={edge}><Button theme={theme} compact={compact} label="대화 열기" onPress={() => navigation?.openAgent({ agentId: id })} /></View>}
    </View>
    {!handled && listing && <Seats theme={theme} current={id} onClose={() => setListing(false)} onPick={next => { setProblem(null); setId(next); setListing(false); }} />}
  </View>;
}

/** 다른 화면의 칸 안에 그리는 챙기는 일과 기억. */
export function SecretaryLists({ theme, compact }: { theme: PluginScreenProps["theme"]; compact: boolean }) {
  const [tab, setTab] = useState<"care" | "memory">("care"), [rows, setRows] = useState<CareRow[] | null>(null), [items, setItems] = useState<Memory[] | null>(null);
  const cares = useSubscription(watchCares, {}, event => setRows(event.items)), memory = useSubscription(watchMemory, {}, event => setItems(event.items)), link = tab === "care" ? cares : memory;
  return <View style={{ flex: 1, minHeight: 0 }}>
    <View style={{ padding: compact ? space[12] : space[16], paddingBottom: space[8] }}><Segment<"care" | "memory"> theme={theme} compact={compact} value={tab} onSelect={setTab} options={[{ value: "care", label: rows?.length ? `챙기는 일 ${rows.length}` : "챙기는 일", accessibilityLabel: "챙기는 일" }, { value: "memory", label: items?.length ? `기억 ${items.length}` : "기억", accessibilityLabel: "기억" }]} /></View>
    <View style={{ flex: 1, minHeight: 0 }}>{link.status === "error" ? <View style={{ padding: space[16] }}><FailureLine theme={theme} compact={compact} text={link.error.message} /></View>
      : tab === "care" ? rows ? <Cares theme={theme} compact={compact} list={rows} /> : <Loading /> : items ? <Memories theme={theme} compact={compact} list={items} /> : <Loading />}</View>
  </View>;
}
