// 화면 위쪽: 날짜와 제목, 읽기 단추, 한마디, 오늘 일정.
import { Text, View } from "react-native";
import { Icon } from "@getpaseo/plugin/client/ui";
import type { BriefingModel } from "./briefing-model";
import { Button } from "./kit/button";
import { FailureLine } from "./kit/failure-line";
import type { Theme } from "./kit/parts";
import { radius, space, type } from "./kit/style";

export function Heading({ theme, compact, model: m, pending, failure, onRead, onEnable }: { theme: Theme; compact: boolean; model: BriefingModel; pending: boolean; failure: string | null; onRead(): void; onEnable(): void }) {
  const c = theme.colors, bad = m.session === "failed" || m.session === "timed-out";
  return <View style={{ gap: space[8] }}>
    <Text style={{ ...type.caption, color: c.foregroundMuted }}>{m.date}</Text>
    <Text accessibilityRole="header" style={{ ...type.title, color: c.foreground }}>{m.headline}</Text>
    {m.session !== "not-made" && <View style={{ flexDirection: "row", alignItems: "center", gap: space[8] }}>
      {m.session === "running" ? <Icon name="Play" size={16} color={c.foreground} />
        : <View style={{ width: 8, height: 8, borderRadius: radius.pill, backgroundColor: bad ? c.statusDanger : m.session === "done" ? c.statusSuccess : c.foregroundMuted }} />}
      <Text style={{ ...type.caption, color: c.foreground }}>{m.sessionLabel}</Text>
    </View>}
    {(m.retry || m.readNow) && <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[8] }}>
      <Button theme={theme} compact={compact} variant={m.retry || m.enable ? "primary" : "secondary"} label={m.retry ? "다시 읽기" : "지금 읽기"} disabled={pending} onPress={onRead} motion />
      {m.enable && <Button theme={theme} compact={compact} label="매일 아침 받기" disabled={pending} onPress={onEnable} motion />}
    </View>}
    {failure && <FailureLine theme={theme} compact={compact} text={failure} />}
  </View>;
}

export function Summary({ theme, text }: { theme: Theme; text: string }) {
  return <View style={{ padding: space[16], borderRadius: radius.card, backgroundColor: theme.colors.surface1 }}><Text style={{ ...type.body, color: theme.colors.foreground }}>{text}</Text></View>;
}

export function Agenda({ theme, compact, model: { state, calendar: m }, onConnect }: { theme: Theme; compact: boolean; model: BriefingModel; onConnect(): void }) {
  const c = theme.colors, body = { ...type.body, color: c.foreground }, muted = { ...type.caption, color: c.foregroundMuted };
  return <View style={{ padding: space[16], borderRadius: radius.card, gap: 12, backgroundColor: c.surface1 }}>
    <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 8 }}>
      <Text style={{ ...type.heading, color: c.foreground }}>오늘 일정</Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {state === "error" ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.statusDanger }} /> : null}
        <Text style={muted}>{m.status}</Text>
      </View>
    </View>
    {m.events.map((one, index) => <View key={index} style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
      <Text numberOfLines={1} style={{ ...muted, width: 148, flexShrink: 0 }}>{one.time}</Text><Text style={{ ...body, flex: 1 }}>{one.title}</Text>
    </View>)}
    {m.empty ? <Text style={muted}>{m.empty}</Text> : null}
    {m.message ? <Text style={body}>{m.message}</Text> : null}
    {state === "not-connected" ? <Button theme={theme} compact={compact} label="연결하는 법" onPress={onConnect} /> : null}
    {m.tomorrow ? <Text style={muted}>{m.tomorrow}</Text> : null}
  </View>;
}
