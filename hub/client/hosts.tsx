import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { getPaseoClient, useHosts, type PluginClientContext, type PluginScreenProps } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/ui";
import { hostRows, hubSettle, type HostRow, type OpenHub } from "./host-rows";
import { hostSignal, type InstallationHost } from "./kit/host-signal";
import { Press } from "./kit/press";
import { space, type, weight } from "./kit/style";
import { watchWorld } from "./kit/use-world";
import { waitingOf } from "./model";
import { Count } from "./kit/tile-grid";

const hub = hostSignal<null, OpenHub>("hub-screen");
export function offerHub(owner: InstallationHost, client: PluginClientContext) {
  const open: OpenHub = params => client.openScreen({ screenId: "main", params });
  return hub.offer(owner, () => open);
}

export function useHubRows(hostId: string, waiting: number, front: boolean) {
  const hosts = useHosts();
  const active = front && hosts.length > 1;
  const [version, redraw] = useReducer((n: number) => n + 1, 0);
  const [counts, setCounts] = useState<ReadonlyMap<string, number>>(new Map());
  const since = useRef(new Map<string, number>());
  const offers = useMemo(() => {
    const ready = new Map<string, OpenHub>();
    if (active) for (const host of hosts) {
      if (host.serverId === hostId || host.status !== "online") continue;
      const open = hub.read(null, host.serverId);
      if (open) ready.set(host.serverId, open);
    }
    return ready;
  }, [active, hosts, hostId, version]);

  useEffect(() => {
    if (!active) return;
    const stop = hub.subscribe(redraw);
    redraw();
    return stop;
  }, [active]);

  // A live connection can precede its plugin catalog and local execution approval.
  useEffect(() => {
    const now = Date.now(), online = new Set(active ? hosts.filter(host => host.status === "online").map(host => host.serverId) : []);
    let next = Infinity;
    for (const id of since.current.keys()) if (!online.has(id)) since.current.delete(id);
    for (const id of online) {
      if (!since.current.has(id)) since.current.set(id, now);
      if (id === hostId || offers.has(id)) continue;
      const left = hubSettle - (now - since.current.get(id)!);
      if (left > 0) next = Math.min(next, left);
    }
    const timer = Number.isFinite(next) ? setTimeout(redraw, next) : undefined;
    return () => clearTimeout(timer);
  }, [active, hosts, offers, hostId]);

  const remoteIds = JSON.stringify([...offers.keys()]);
  useEffect(() => {
    const ids: string[] = JSON.parse(remoteIds);
    const stops = ids.map(id => {
      const update = (count: number) => setCounts(before => {
        if (before.get(id) === count) return before;
        const next = new Map(before); next.set(id, count); return next;
      });
      try { return watchWorld(getPaseoClient(id), world => update(waitingOf(world).length)); }
      catch (error) { console.warn("다른 호스트의 답할 것", error); return () => {}; }
    });
    return () => { stops.forEach(stop => stop()); };
  }, [remoteIds]);

  return hostRows(hosts, hostId, waiting, offers, counts, since.current, Date.now());
}

export function HostTabs({ theme, rows, onPick }: {
  theme: PluginScreenProps["theme"]; rows: readonly HostRow[]; onPick(id: string, open: OpenHub): void;
}) {
  const c = theme.colors, scroll = useRef<ScrollView>(null), at = useRef(0);
  const show = () => scroll.current?.scrollTo({ x: Math.max(0, at.current - 64), animated: false });
  if (rows.length < 2) return null;
  const line = { borderBottomWidth: 1, borderColor: c.border };
  return <View testID="host-strip" style={{ backgroundColor: c.surface1 }}><ScrollView
    ref={scroll} onContentSizeChange={show} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1 }}>
    {rows.map((row, index) => {
      const status = row.state === "offline" ? "연결 끊김" : row.state === "unavailable" ? "열 수 없음" : null;
      const color = row.current ? c.foreground : c.foregroundMuted;
      const label = status ? `${row.label}. ${status}` : [
        row.label, row.count ? `답할 것 ${row.count}건` : null,
        row.current ? "보고 있음" : row.open ? "허브 열기" : null,
      ].filter(Boolean).join(". ");
      return <View key={row.id} testID={row.current ? "host-here" : "host-tab"}
        onLayout={row.current ? ({ nativeEvent: { layout } }) => { at.current = layout.x; show(); } : undefined}
        style={row.current ? { backgroundColor: c.surface0, borderRightWidth: 1, borderLeftWidth: index ? 1 : 0, borderColor: c.border } : line}>
        <Press accessibilityRole="tab" accessibilityState={{ selected: row.current, disabled: !row.current && !row.open }}
          disabled={!row.open} accessibilityLabel={label} onPress={row.open && (() => onPick(row.id, row.open!))}
          pressedColor={c.surface2} focusColor={row.open ? c.foreground : undefined}
          face={{ flexDirection: "row", alignItems: "center", gap: space[8], height: 48, paddingHorizontal: space[16] }}>
          <Icon name="Server" size={16} color={color} />
          <Text numberOfLines={1} style={{ ...type.label, maxWidth: 160, fontWeight: row.current ? weight.strong : weight.normal, color }}>{row.label}</Text>
          {status ? <Text style={{ ...type.caption, color }}>{status}</Text> : <Count theme={theme} count={row.count} testID="host-count" />}
        </Press>
      </View>;
    })}
    <View style={{ flex: 1, ...line }} />
  </ScrollView></View>;
}
