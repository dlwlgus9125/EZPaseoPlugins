// 입력창 단추 하나: 아이콘과 고른 이름. 누르면 고르는 창이 열리고, 라벨로 붙은 대화면 붙은 글을 보여 준다.
import { useComposer, useRpc, type PluginComposerItemProps } from "@getpaseo/plugin/client";
import { Icon, Markdown, Modal } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { applyRpc } from "../shared/rpc";
import { shortName } from "../shared/rules";
import { stateOf } from "../shared/state";
import { traits } from "../shared/traits";
import { space, type } from "./kit/style";
import { TraitPicker } from "./picker";

export function TraitButton({ theme, layout }: PluginComposerItemProps) {
  const c = theme.colors, composer = useComposer(), apply = useRpc(applyRpc), [open, setOpen] = useState(false), started = composer.context === "agent";
  const { ids, by, text } = stateOf(composer.agent.metadata), name = shortName(ids), state = started ? text : "", label = ["특성", name, state].filter(Boolean).join(" · ");
  async function pick(next: string[]) {
    const mark = started ? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}` : null;
    await composer.setMetadata({ "ez.traits": next.length ? next : null, ...(mark ? { "ez.traits.pick": mark } : {}) });
    // 이미 열린 대화는 다시 열려야 붙는다. 지금 실패해도 다음 답변이 끝날 때 서버가 다시 해 본다.
    if (mark) void apply({ pick: mark }).catch(error => console.warn("특성 붙이기", error));
  }
  return <>
    {layout.compact ? <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => setOpen(true)} style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 20, borderRadius: 14, backgroundColor: c.surface1 }}>
        <Icon name="Drama" size={15} color={c.foregroundMuted} /><Text style={{ fontSize: 14, fontWeight: "500", color: c.foreground }}>{label}</Text></Pressable>
      : <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => setOpen(true)} style={({ hovered }: any) => ({ height: 28, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 8, borderRadius: 14, backgroundColor: hovered ? c.surface2 : "transparent" })}>
        <Icon name="Drama" size={14} color={c.foregroundMuted} /><Text style={{ fontSize: 14, color: c.foregroundMuted }}>{!name ? "특성" : state === "이 답변 뒤 붙음" || state === "적용 안 됨" ? `${name} · ${state}` : name}</Text></Pressable>}
    {open && (by ? <Modal title={`특성 · ${state}`} open onOpenChange={setOpen}><Modal.Content>
        {traits.filter(one => ids.includes(one.id)).map(one => <View key={one.id} style={{ gap: space[8] }}><Text style={{ ...type.label, color: c.foreground }}>{one.name}</Text><Text style={{ ...type.caption, color: c.foregroundMuted }}>{one.description}</Text><Markdown>{one.body}</Markdown></View>)}
      </Modal.Content></Modal>
      : <TraitPicker theme={theme} compact={layout.compact} provider={composer.agent.provider} selection={ids} onApply={pick} onClose={() => setOpen(false)} />)}
  </>;
}
