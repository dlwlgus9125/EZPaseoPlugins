// 허브의 틀: 머리, 대화, 오른쪽 칸. 넓은 화면은 칸이 옆에 서고 휴대폰은 화면을 덮는다.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Text, View } from "react-native";
import { Icon } from "@getpaseo/plugin/client/ui";
import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { createMotionScope, motion, MotionContext, timing, useForeground, useReduceMotion } from "./kit/motion";
import { Press } from "./kit/press";
import { pressTarget, radius, space, type } from "./kit/style";
import { panelName, type Panel } from "./panel";
import { Glyph, type GlyphName } from "./ring/glyph";

/** 오른쪽 칸의 너비. 지금 허브의 값이다. */
const panelWidth = (width: number, wide: boolean) => wide ? width : Math.min(width, width >= 1260 ? 520 : 400);
const square = { ...pressTarget, alignItems: "center", justifyContent: "center", borderRadius: radius.control } as const;

export function Shell({ theme, compact, ring, title, channels, tools, panel, onPanel, page, sheet, onMenu, children }: {
  theme: PluginScreenProps["theme"]; compact: boolean; /** 큰 링이 보이지 않을 때 머리에 두는 작은 링 */ ring: ReactNode; /** 보고 있는 채널이거나, 그 밖의 대화 */ title: { text: string; big: boolean }; /** 왼쪽 칸이 없을 때 머리에 두는 채널. 채널의 대화를 보는 중이면 제목을 대신한다 */ channels: ReactNode; /** 그 대화에 쓰는 단추 */ tools: ReactNode; /** 열린 장. 닫혀 있으면 비다 */ panel: Panel | null; onPanel(panel: Panel | null): void; page: ReactNode;
  /** 자세히. 넓은 화면은 칸을 덮고, 휴대폰은 아래에서 올라온다 */ sheet: ReactNode; onMenu(): void; children: ReactNode;
}) {
  const c = theme.colors, still = useReduceMotion(), foreground = useForeground(), scope = useRef(createMotionScope()).current;
  const [width, setWidth] = useState(0), [wide, setWide] = useState(false), shown = !!panel || !compact && !!sheet, share = shown && width ? compact ? 1 : panelWidth(width, wide) / width : 0;
  useEffect(() => { scope.update({ reduceMotion: still, foreground, workspaceOpen: shown, sheetOpen: !!sheet, activeTab: panel }); }, [scope, still, foreground, shown, sheet, panel]);
  // 닫히는 동안에도 마지막 장이 보이게 둔다.
  const last = useRef<{ page: ReactNode; panel: Panel | null }>({ page: null, panel: null }); if (panel) last.current = { page, panel };
  const size = useRef(new Animated.Value(share)).current, before = useRef({ compact, width }), [moving, setMoving] = useState(false);
  useEffect(() => {
    const same = before.current.compact === compact && before.current.width === width; before.current = { compact, width };
    if (!same || still || !foreground) { size.setValue(share); setMoving(false); return; }
    setMoving(true); const move = timing(size, share, compact ? motion.slide : 350); move.start(done => { if (done?.finished) setMoving(false); }); return () => move.stop();
  }, [compact, width, share, still, foreground, size]);
  const icon = (label: string, name: GlyphName, act: () => void) => <Press accessibilityRole="button" accessibilityLabel={label} onPress={act} pressedColor={c.surface2} focusColor={c.foreground} face={square}><Glyph name={name} color={c.foreground} size={22} /></Press>;
  const name = panel ?? last.current.panel, body = panel ? page : moving ? last.current.page : null, covered = shown && (compact || wide);
  const over = compact && panel && panel !== "tiles", head = over ? panelName[panel] : compact && panel || channels && title.big ? null : title.text;
  return <MotionContext.Provider value={scope}><View style={{ flex: 1, backgroundColor: c.surface0 }}>
    <View testID="hub-header" style={{ minHeight: 64, paddingHorizontal: space[12], paddingVertical: space[8], gap: space[8], flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderColor: c.border }}>
      {icon("메뉴", "menu", onMenu)}{ring}
      {channels}{(!channels || head) && <View style={{ flex: 1, minWidth: 0 }}>{head && <Text accessibilityRole="header" numberOfLines={1} style={{ ...(!over && title.big ? type.title : type.heading), color: c.foreground }}>{head}</Text>}</View>}
      {compact && panel ? null : tools}
      <Press testID="hub-panel-button" accessibilityRole="button" accessibilityLabel={shown ? "오른쪽 칸 닫기" : "오른쪽 칸 열기"} accessibilityState={{ expanded: shown }} onPress={() => onPanel(shown ? null : "tiles")} pressedColor={c.surface2} focusColor={c.foreground} face={{ ...square, backgroundColor: shown ? c.surface2 : "transparent" }}><Icon name={compact && panel ? "X" : "PanelRight"} size={20} color={c.foreground} /></Press>
    </View>
    <View onLayout={({ nativeEvent: { layout } }) => setWidth(layout.width)} style={{ flex: 1, flexDirection: "row", minHeight: 0, overflow: "hidden" }}>
      <View accessibilityElementsHidden={covered} importantForAccessibility={covered ? "no-hide-descendants" : "auto"} pointerEvents={covered ? "none" : "auto"} style={{ flex: 1, minWidth: 0 }}>{children}</View>
      {(shown || moving) && <Animated.View testID="hub-panel" style={{ ...(compact ? { position: "absolute", top: 0, bottom: 0, left: 0, width: width || "100%", transform: [{ translateX: size.interpolate({ inputRange: [0, 1], outputRange: [width, 0] }) }] } as const : { width: size.interpolate({ inputRange: [0, 1], outputRange: [0, width] }) }), overflow: "hidden", backgroundColor: c.surface0, borderLeftWidth: compact || wide ? 0 : 1, borderColor: c.border }}>
        {!compact && name && name !== "tiles" && <View style={{ minHeight: 56, flexDirection: "row", paddingHorizontal: space[12], gap: space[4], alignItems: "center", borderBottomWidth: 1, borderColor: c.border }}>
          {icon("뒤로", "chevronLeft", () => onPanel("tiles"))}<Text accessibilityRole="header" numberOfLines={1} style={{ ...type.heading, flex: 1, minWidth: 0, color: c.foreground }}>{panelName[name]}</Text>
          <Press accessibilityRole="button" accessibilityLabel={wide ? "나란히" : "넓게"} onPress={() => setWide(!wide)} pressedColor={c.surface2} focusColor={c.foreground} face={{ ...square, paddingHorizontal: space[12], backgroundColor: c.surface1 }}><Text style={{ ...type.caption, color: c.foreground }}>{wide ? "나란히" : "넓게"}</Text></Press>
          {icon(`${panelName[name]} 닫기`, "close", () => onPanel(null))}</View>}
        {body}
        {!compact && sheet ? <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: c.surface0 }}>{sheet}</View> : null}
      </Animated.View>}
    </View>
    {compact ? sheet : null}
  </View></MotionContext.Provider>;
}
