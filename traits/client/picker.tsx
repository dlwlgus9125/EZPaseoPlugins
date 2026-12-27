// 특성을 고르는 창. 왼쪽에서 길(미사용 · 캐릭터 · 직접)을, 오른쪽에서 특성을 고르고 "적용"을 눌러야 저장된다.
import type { PluginComposerItemProps } from "@getpaseo/plugin/client";
import { Icon, Modal } from "@getpaseo/plugin/client/ui";
import { useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { against, bundleOf, clean, namesOf, textOf } from "../shared/rules";
import { bundles, traits } from "../shared/traits";
import { Button } from "./kit/button";
import { ChoiceMark, SelectionTint } from "./kit/selection";
import { pressTarget, radius, space, type } from "./kit/style";

type Pane = "none" | "bundles" | "direct";
const routes: [Pane, string][] = [["none", "특성 미사용"], ["bundles", "캐릭터 선택"], ["direct", "직접 선택"]];
const names = (ids: readonly string[]) => namesOf(ids).join(" · ");
const providerName = (provider: string | null) => { const id = provider?.split("/")[0]; return !id ? "미확인" : id === "claude" ? "Claude" : id === "codex" ? "Codex" : id; };

export function TraitPicker({ theme, compact, provider, selection, onApply, onClose }: { theme: PluginComposerItemProps["theme"]; compact: boolean; provider: string | null; selection: string[]; onApply(ids: string[]): Promise<void>; onClose(): void }) {
  const c = theme.colors, first: Pane = selection.length ? "direct" : "none";
  const [draft, setDraft] = useState(selection), [pane, setPane] = useState<Pane>(first), /** 지금 고른 것이 어느 길에서 왔는지 */ [source, setSource] = useState<Pane>(first);
  const [bodyId, setBodyId] = useState<string>(), /** 짝이 겹쳐 바꿀지 묻고 있는 특성 */ [replacement, setReplacement] = useState<string>(), [preview, setPreview] = useState(false);
  const [saving, setSaving] = useState(false), [error, setError] = useState(false), busy = useRef(false);
  const current = clean(draft), bundle = bundleOf(current), fromBundle = source === "bundles" ? bundle : undefined;

  function choose(path: Pane) {
    setPane(path); setReplacement(undefined);
    if (path === "bundles" || path === "direct" && source === "bundles") return;
    setSource(path); if (path === "none") setDraft([]);
  }
  const pick = (ids: string[]) => { setSource("direct"); setDraft(ids); setReplacement(undefined); };
  async function apply() {
    if (busy.current) return; busy.current = true; setSaving(true); setError(false);
    try { await onApply(current); onClose(); } catch { setError(true); } finally { busy.current = false; setSaving(false); }
  }
  const close = () => { if (!busy.current) onClose(); };

  const line = (value: string, muted = false) => <Text style={{ ...(muted ? type.caption : type.body), color: muted ? c.foregroundMuted : c.foreground }}>{value}</Text>;
  const control = { ...pressTarget, flexDirection: "row", alignItems: "center", borderRadius: radius.control, padding: space[8], gap: space[8] } as const;
  const choice = (key: string, label: string, selected: boolean, onPress: () => void) =>
    <Pressable key={key} accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: selected, disabled: saving }} disabled={saving} onPress={onPress} style={{ ...control, borderWidth: 1, borderColor: c.foregroundMuted, backgroundColor: c.surface0 }}>
      {selected && <SelectionTint theme={theme} />}<ChoiceMark theme={theme} checked={selected} /><Text style={{ ...type.label, color: c.foreground, flex: 1 }}>{label}</Text>
    </Pressable>;

  return <Modal title="특성 선택" open onOpenChange={open => { if (!open) close(); }}><Modal.Content><View style={{ gap: space[12] }}>
    {line(`${fromBundle ? `캐릭터 · ${fromBundle.name}` : source === "none" ? "특성 미사용" : "직접 선택"} · ${providerName(provider)}`)}
    {!fromBundle && current.length > 0 && line(`선택 특성 · ${names(current)}`, true)}
    {!fromBundle && bundle && line(`같은 구성의 캐릭터 · ${bundle.name}`, true)}
    <View style={{ flexDirection: compact ? "column" : "row", gap: space[12] }}>
      <View style={{ flex: compact ? undefined : 1, gap: space[8] }} accessibilityRole="radiogroup">{routes.map(([path, label]) => choice(path, label, pane === path, () => choose(path)))}</View>
      {pane === "bundles" && <View style={{ flex: compact ? undefined : 1.3, gap: space[8] }} accessibilityRole="radiogroup">
        {bundles.map(one => choice(one.id, `${one.name} · ${names(one.ids)}`, bundle?.id === one.id, () => { setSource("bundles"); setDraft([...one.ids]); }))}
      </View>}
      {pane === "direct" && <View style={{ flex: compact ? undefined : 1.3, gap: space[8] }}>{traits.map(one => {
        const checked = current.includes(one.id), blocked = against(one.id, current), shown = bodyId === one.id;
        return <View key={one.id} style={{ borderColor: c.border, borderWidth: 1, borderRadius: radius.control }}>
          <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
            <Pressable accessibilityRole="checkbox" accessibilityLabel={one.name} accessibilityHint={blocked.length ? `동시 선택 불가 · ${names(blocked)}` : undefined} accessibilityState={{ checked, disabled: saving }} disabled={saving}
              onPress={() => { if (blocked.length) setReplacement(one.id); else pick(checked ? current.filter(id => id !== one.id) : [...current, one.id]); }} style={{ ...control, flex: 1 }}>
              <ChoiceMark theme={theme} checked={checked} checkbox />
              <View style={{ flex: 1 }}>{line(one.name)}{line(one.description, true)}{!!blocked.length && line(`동시 선택 불가 · ${names(blocked)}`, true)}</View>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`${one.name} 전문 보기`} accessibilityState={{ expanded: shown, disabled: saving }} disabled={saving} onPress={() => setBodyId(shown ? undefined : one.id)} style={{ ...pressTarget, justifyContent: "center", alignItems: "center" }}>
              <Icon name={shown ? "ChevronDown" : "ChevronRight"} color={c.foreground} size={16} />
            </Pressable>
          </View>
          {shown && <Text selectable style={{ ...type.caption, color: c.foreground, padding: space[8] }}>{one.body}</Text>}
          {replacement === one.id && blocked.length > 0 && <View style={{ backgroundColor: c.surface2, padding: space[8], gap: space[8] }}>
            {line("특성을 교체하시겠습니까?")}{line(`제외할 특성 · ${names(blocked)}`, true)}{line(`추가할 특성 · ${one.name}`, true)}
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[8] }}>
              <Button theme={theme} compact={compact} label="유지" disabled={saving} onPress={() => setReplacement(undefined)} />
              <Button theme={theme} compact={compact} label="교체" variant="primary" disabled={saving} onPress={() => pick([...current.filter(id => !blocked.includes(id)), one.id])} />
            </View>
          </View>}
        </View>;
      })}</View>}
    </View>
    <View style={{ backgroundColor: c.surface2, borderRadius: radius.card, padding: space[12], gap: space[8] }}>
      {line(current.length ? `추가 적용 · ${names(current)}` : "추가로 적용되는 특성이 없습니다.")}
      <Pressable accessibilityRole="button" accessibilityLabel="전송 내용 보기" accessibilityState={{ expanded: preview, disabled: saving }} disabled={saving} onPress={() => setPreview(!preview)} style={control}>
        {line("전송 내용 보기")}<Icon name="ChevronDown" size={16} color={c.foreground} />
      </Pressable>
      {preview && <Text selectable style={{ ...type.caption, color: c.foreground }}>{textOf(current) || "전송할 특성 내용이 없습니다."}</Text>}
    </View>
    {saving && <Text accessibilityLiveRegion="polite" style={{ ...type.caption, color: c.foregroundMuted }}>선택 저장 중</Text>}
    {error && <Text accessibilityLiveRegion="polite" style={{ ...type.caption, color: c.foreground }}>특성을 저장하지 못했습니다. 같은 선택으로 다시 시도할 수 있습니다.</Text>}
    <View style={{ flexDirection: "row", gap: space[8] }}>
      <Button theme={theme} compact={compact} label="취소" fill disabled={saving} onPress={close} />
      <Button theme={theme} compact={compact} label={saving ? "저장 중" : "적용"} fill variant={replacement ? "secondary" : "primary"} disabled={saving} onPress={() => void apply()} />
    </View>
  </View></Modal.Content></Modal>;
}
