// 비서가 대화 안에 내는 채널 카드 둘: 새 채널, 지침 고침. 모양은 문서 카드(kit/doc.tsx)와 같고, 누르셔야 저장된다.
import { useContext, useEffect, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { Icon } from "@getpaseo/plugin/client/ui";
import { useAgent, useRpc, type PluginTimelineItemProps } from "@getpaseo/plugin/client";
import { answerChannel, channelHistory, CHANNEL_CARD_KEY, type ChannelCard as Card, type ChannelVersion } from "../shared/record";
import { groups, savedBy } from "./channel-lines";
import { Button, buttonFace, buttonTextColor } from "./kit/button";
import { ToChannel } from "./kit/detail";
import { bare, chars, GuideChange, GuideText } from "./kit/guide";
import { PlanCard, PlanSection, StatusDot } from "./kit/parts";
import { Press } from "./kit/press";
import { pressTarget, space, type } from "./kit/style";

type State = "pending" | "saved" | "canceled";

export function ChannelCard({ agentId, item: { data }, theme }: PluginTimelineItemProps<Card>) {
  const c = theme.colors, caption = { ...type.caption, color: c.foregroundMuted }, toChannel = useContext(ToChannel), change = data.change, channelId = change.op === "create" ? data.id : change.id;
  const last = useAgent(agentId, agent => agent?.metadata[CHANNEL_CARD_KEY] ?? null) as { id?: string; state?: State } | null, history = useRpc(channelHistory), answer = useRpc(answerChannel);
  const [versions, setVersions] = useState<ChannelVersion[] | null | undefined>(undefined), [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [problem, setProblem] = useState<string | null>(null);
  const known = last?.id === data.id ? last.state : undefined, needs = !known || change.op === "edit";
  useEffect(() => { if (!needs) return; let live = true; history({ channelId }).then(out => { if (live) setVersions("problem" in out ? null : [...out.history, out.current]); }, () => { if (live) setVersions(null); }); return () => { live = false; }; }, [history, channelId, needs]);
  const state = known ?? (versions === undefined ? undefined : savedBy(data, versions) ? "saved" : "canceled"); if (!state) return null;
  const act = async (choice: "save" | "cancel") => {
    if (busy) return; setBusy(true); setProblem(null);
    try { const out = await answer({ agentId, cardId: data.id, choice }); if ("problem" in out) setProblem(out.problem); else if ("channelId" in out && change.op === "create") toChannel?.(out.channelId); }
    catch { setProblem("보내지 못했습니다. 다시 눌러 주세요."); } finally { setBusy(false); }
  };
  const body: ReactNode = change.op === "create" ? <GuideText theme={theme} text={change.guide} /> : <><Text style={{ ...type.body, color: c.foregroundMuted }}>“{data.said}”</Text>
    {groups(versions?.find(one => one.revision === data.base)?.guide, change.lines).map(({ head, gone, came }, index) => head ? <PlanSection key={index} theme={theme} name={bare(head)}><GuideChange theme={theme} gone={gone} came={came} /></PlanSection> : <GuideChange key={index} theme={theme} gone={gone} came={came} />)}</>;
  if (state !== "pending") {
    const meta = change.op === "create" ? `새 채널 · ${chars(data.chars)}` : `${data.name} · 지침`, line = change.op === "create" ? data.name : bare(change.lines.flatMap(one => one.after)[0] ?? change.lines[0]!.before[0]!);
    return <View testID="channel-card"><Press accessibilityRole="button" accessibilityLabel={line} accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} pressedColor={c.surface2} focusColor={c.foreground} face={{ ...pressTarget, gap: space[4], paddingVertical: space[8], borderBottomWidth: 1, borderColor: c.border }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><StatusDot color={c.foregroundMuted} /><Text style={{ ...caption, flexShrink: 1 }}>{state === "canceled" ? "그만둠 · " : ""}{meta}</Text></View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space[8] }}><Text numberOfLines={1} style={{ ...type.label, color: c.foreground, flex: 1, minWidth: 0 }}>{line}</Text><Icon name={open ? "ChevronDown" : "ChevronRight"} size={18} color={c.foregroundMuted} /></View></Press>
      {open && <View style={{ gap: space[12], paddingTop: space[12] }}>{body}</View>}</View>;
  }
  const yes = change.op === "create" ? "만들기" : "넣기", on = buttonTextColor(theme, true, false);
  return <PlanCard theme={theme} testID="channel-card">
    <View style={{ gap: space[4] }}><View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><StatusDot color={c.statusWarning} /><Text style={{ ...type.caption, color: c.foreground, flexShrink: 1 }}>답 기다림 · {change.op === "create" ? "새 채널" : `지침 · ${data.base! + 1}판`} · {chars(data.chars)}</Text></View>
      <Text accessibilityRole="header" style={{ ...type.label, fontSize: 16, lineHeight: 24, color: c.foreground }}>{data.name}</Text></View>
    {body}
    {problem && <Text accessibilityLiveRegion="polite" style={{ ...type.caption, color: c.statusDanger }}>{problem}</Text>}
    <View style={{ flexDirection: "row", gap: space[8] }}><View style={{ flex: 1 }}><Button theme={theme} compact fill label="그만두기" disabled={busy} onPress={() => void act("cancel")} /></View>
      <Press accessibilityRole="button" accessibilityLabel={yes} disabled={busy} onPress={() => void act("save")} style={{ flex: 1, alignSelf: "stretch" }} pressedColor={c.accent} focusColor={c.foreground} face={{ ...buttonFace(theme, "primary"), flexDirection: "row", gap: 6 }}><Icon name="Check" size={18} color={on} /><Text style={{ ...type.label, color: on }}>{yes}</Text></Press></View>
  </PlanCard>;
}
