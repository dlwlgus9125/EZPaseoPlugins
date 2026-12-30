// 머리 왼쪽의 메뉴. 보고 있는 채널의 새 대화와 지난 대화이고, 맨 아래에서 채널을 관리한다.
import { useEffect, useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { Icon, Loading, ScrollView } from "@getpaseo/plugin/client/ui";
import type { PluginScreenProps } from "@getpaseo/plugin/client";
import type { Agent, Channel } from "../shared/record";
import { saveChannel, seatsOf } from "./channel-store";
import { ChannelList } from "./channels";
import { Editions, GuideScreen } from "./guide";
import { Button } from "./kit/button";
import { FailureLine } from "./kit/failure-line";
import { KeyboardInset } from "./kit/keyboard";
import { Press } from "./kit/press";
import { pressTarget, radius, space, type, weight } from "./kit/style";
import { day, menuBack, spoke, stamp, type Menu } from "./model";
import { Glyph } from "./ring/glyph";

type Theme = PluginScreenProps["theme"];

function Sheet({ theme, compact, tall, title, onBack, onClose, children }: { theme: Theme; compact: boolean; /** 지침과 지난 판. 접은 휴대폰에서는 화면을 다 쓰고, 넓은 화면에서는 읽을 만큼 넓다 */ tall: boolean; title: string; onBack?(): void; onClose(): void; children: ReactNode }) {
  const c = theme.colors, edge = { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 } as const, square = { ...pressTarget, alignItems: "center", justifyContent: "center", borderRadius: radius.control } as const;
  return <View accessibilityViewIsModal onAccessibilityEscape={onClose} style={{ ...edge, justifyContent: compact ? "flex-end" : "flex-start" }}>
    <Pressable accessibilityRole="button" accessibilityLabel={`${title} 닫기`} onPress={onClose} style={{ ...edge, backgroundColor: c.surface0, opacity: 0.7 }} />
    <View testID="hub-menu" style={{ margin: compact ? 0 : space[12], marginTop: compact ? 0 : 64, width: compact ? "100%" : tall ? 560 : 400, ...(compact && tall ? { height: "100%" } as const : { maxHeight: compact || !tall ? "80%" : "88%" } as const), padding: space[16], gap: space[8], backgroundColor: c.surface0, borderWidth: compact && tall ? 0 : 1, borderColor: c.border, borderRadius: compact && tall ? 0 : radius.card, borderBottomLeftRadius: compact ? 0 : radius.card, borderBottomRightRadius: compact ? 0 : radius.card }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space[8] }}>
        {onBack && <Press accessibilityRole="button" accessibilityLabel="뒤로" onPress={onBack} pressedColor={c.surface2} focusColor={c.foreground} face={square}><Glyph name="chevronLeft" color={c.foreground} size={22} /></Press>}
        <View style={{ flex: 1 }}><Text accessibilityRole="header" numberOfLines={2} style={{ ...type.heading, color: c.foreground }}>{title}</Text></View>
        <Press accessibilityRole="button" accessibilityLabel={`${title} 닫기`} onPress={onClose} pressedColor={c.surface2} focusColor={c.foreground} face={square}><Glyph name="close" color={c.foreground} size={20} /></Press>
      </View>
      <KeyboardInset><View style={{ flexShrink: 1, minHeight: 0, gap: space[8] }}>{children}</View></KeyboardInset>
    </View>
  </View>;
}

/** 아이콘 하나와 글 하나인 줄 */
function Act({ theme, icon, label, end, onPress }: { theme: Theme; icon: string; label: string; end?: ReactNode; onPress(): void }) {
  const c = theme.colors;
  return <Press accessibilityRole="button" accessibilityLabel={label} onPress={onPress} pressedColor={c.surface2} focusColor={c.foreground} face={{ ...pressTarget, flexDirection: "row", alignItems: "center", gap: space[8], paddingHorizontal: space[12], borderRadius: radius.control }}><Icon name={icon} size={16} color={c.foreground} /><Text style={{ ...type.caption, flex: 1, color: c.foreground }}>{label}</Text>{end}</Press>;
}
const Next = ({ theme, turn = "0deg" }: { theme: Theme; turn?: string }) => <View style={{ transform: [{ rotate: turn }] }}><Glyph name="chevronRight" color={theme.colors.foregroundMuted} size={18} /></View>;

/** 그 채널의 지난 대화. 지금 대화는 채널을 누르면 열리므로 여기에는 없다. 이름은 처음 하신 말씀이고, 받지 못하면 대화의 제목이다. */
function Past({ theme, hostId, channel, rows, selected, now, onNew, onOpen, onManage }: { theme: Theme; hostId: string; channel: string; rows: readonly Agent[]; selected: string | null; now: number; onNew(): void; onOpen(id: string): void; onManage(): void }) {
  const c = theme.colors, hint = { ...type.caption, color: c.foregroundMuted }, [names, setNames] = useState<ReadonlyMap<string, string> | null>(null);
  useEffect(() => { let live = true; seatsOf(hostId, channel).then(list => new Map(list.map(({ id, name }) => [id, name])), error => { console.warn("지난 대화의 이름", error); return new Map<string, string>(); }).then(next => { if (live) setNames(next); }); return () => { live = false; }; }, [hostId, channel]);
  return <>
    <Act theme={theme} icon="Plus" label="새 대화" onPress={onNew} />
    {!rows.length ? <Text style={{ ...hint, padding: space[12] }}>이전 대화가 없습니다.</Text> : !names ? <Loading /> : <ScrollView style={{ flexGrow: 0 }}>{rows.map((row, index) => { const group = day(spoke(row), now), on = row.id === selected, title = names.get(row.id) ?? row.title, time = stamp(spoke(row), now); return <View key={row.id}>
      {(!index || day(spoke(rows[index - 1]!), now) !== group) && <Text accessibilityRole="header" style={{ ...hint, paddingHorizontal: space[12], paddingTop: space[12], paddingBottom: space[4] }}>{group}</Text>}
      <Press testID="secretary-row" accessibilityRole="button" accessibilityLabel={`${title} ${time}`} accessibilityState={{ selected: on }} onPress={() => onOpen(row.id)} pressedColor={c.surface2} focusColor={c.foreground}
        face={{ ...pressTarget, flexDirection: "row", alignItems: "center", gap: space[8], paddingHorizontal: space[12], borderRadius: radius.control, backgroundColor: on ? c.surface2 : undefined }}>
        <Icon name="MessageSquare" size={16} color={on ? c.statusSuccess : c.foregroundMuted} /><Text numberOfLines={1} style={{ ...type.caption, flex: 1, color: c.foreground, fontWeight: on ? weight.strong : weight.normal }}>{title}</Text><Text style={hint}>{time}</Text></Press></View>; })}</ScrollView>}
    <View style={{ borderTopWidth: 1, borderColor: c.border, paddingTop: space[8] }}><Act theme={theme} icon="Settings2" label="채널 관리" end={<Next theme={theme} />} onPress={onManage} /></View>
  </>;
}

function Manage({ theme, compact, all, onEdit, onShow }: { theme: Theme; compact: boolean; all: readonly Channel[]; onEdit(id: string): void; onShow(id: string): void }) {
  const c = theme.colors, [open, setOpen] = useState(false), hidden = all.filter(one => one.hidden);
  return <ScrollView style={{ flexGrow: 0 }}>
    {all.filter(one => !one.hidden).map(({ id, name, guide }) => <Press key={id} accessibilityRole="button" accessibilityLabel={`${name} 고치기`} onPress={() => onEdit(id)} pressedColor={c.surface2} focusColor={c.foreground} face={{ ...pressTarget, flexDirection: "row", alignItems: "center", gap: space[8], paddingVertical: space[8], paddingHorizontal: space[12], borderRadius: radius.control }}>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}><Text style={{ ...type.label, color: c.foreground }}>{name}</Text>{guide ? <Text style={{ ...type.caption, color: c.foregroundMuted }}>{guide.split("\n")[0]}</Text> : null}</View><Next theme={theme} /></Press>)}
    {hidden.length > 0 && <Act theme={theme} icon="EyeOff" label={`숨긴 채널 ${hidden.length}`} end={<Next theme={theme} turn={open ? "-90deg" : "90deg"} />} onPress={() => setOpen(!open)} />}
    {open && hidden.map(({ id, name }) => <View key={id} style={{ flexDirection: "row", alignItems: "center", gap: space[8], paddingLeft: 36, paddingRight: space[12] }}><Text numberOfLines={1} style={{ ...type.label, flex: 1, color: c.foreground }}>{name}</Text><Button theme={theme} compact={compact} label="다시 보이기" accessibilityLabel={`${name} 다시 보이기`} onPress={() => onShow(id)} /></View>)}
  </ScrollView>;
}

export function ChannelMenu({ theme, compact, hostId, menu, onMenu, listless, all, current, unread, name, rows, selected, now, onPick, onNew, onOpen }: { theme: Theme; compact: boolean; hostId: string; menu: Menu; onMenu(menu: Menu | null): void; /** 채널 목록을 받지 못한 까닭 */ listless: ReactNode; all: readonly Channel[]; /** 보고 있는 채널 */ current: string; /** 새 답이 있는 채널 */ unread: ReadonlySet<string>; name: string; /** 그 채널의 지난 대화 */ rows: readonly Agent[]; selected: string | null; now: number; onPick(id: string): void; onNew(): void; onOpen(id: string): void }) {
  const close = () => onMenu(null), back = menuBack(menu), one = menu.at === "edit" || menu.at === "old" ? all.find(channel => channel.id === menu.id) : undefined, /** 지침을 받지 못했다. 빈 지침으로 보이지 않게 까닭만 보인다 */ blank = !!listless && !!one && !one.guide, [problem, setProblem] = useState<string | null>(null);
  useEffect(() => { setProblem(null); }, [menu.at]);
  const hide = async (id: string, hidden: boolean) => { setProblem(null); try { await saveChannel(hostId, { op: "hide", id, hidden }); if (hidden) onMenu({ at: "manage" }); } catch (error) { setProblem(error instanceof Error ? error.message : String(error)); } };
  return <Sheet theme={theme} compact={compact} tall={!!one} title={menu.at === "past" ? name : menu.at === "all" ? "채널" : menu.at === "manage" ? "채널 관리" : menu.at === "old" ? "지난 판" : one?.name ?? ""} onBack={back ? () => onMenu(back) : undefined} onClose={close}>
    {problem && <FailureLine theme={theme} compact={compact} text={problem} />}{!problem && (menu.at === "manage" || blank) && listless}
    {menu.at === "past" ? <Past key={current} theme={theme} hostId={hostId} channel={current} rows={rows} selected={selected} now={now} onNew={() => { close(); onNew(); }} onOpen={id => { close(); onOpen(id); }} onManage={() => onMenu({ at: "manage" })} />
      : menu.at === "all" ? <ChannelList theme={theme} testID="channel-all" channels={all.filter(channel => !channel.hidden)} current={current} here unread={unread} onPick={id => { close(); onPick(id); }} />
      : menu.at === "manage" ? <Manage theme={theme} compact={compact} all={all} onEdit={id => onMenu({ at: "edit", id })} onShow={id => void hide(id, false)} />
      : !one || blank ? null : menu.at === "old" ? <Editions theme={theme} compact={compact} hostId={hostId} channel={one} now={now} />
      : <GuideScreen theme={theme} hostId={hostId} channel={one} onOld={() => onMenu({ at: "old", id: one.id })} onHide={() => void hide(one.id, true)} />}
  </Sheet>;
}
