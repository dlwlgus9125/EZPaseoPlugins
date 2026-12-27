// 설정 화면. 역할마다 프로필이 있는지와, 그 역할의 대화에 붙는 글을 보이고 한 줄씩 고친다.
import { useEffect, useState } from "react";
import { Platform, Text, View } from "react-native";
import { openExternalUrl, usePaseo, useSettings, type PluginSurfaceProps } from "@getpaseo/plugin/client";
import { copyText, Icon, useToast } from "@getpaseo/plugin/client/ui";
import { markedRole, roleMark, roleName, ROLES, type Role } from "../shared/record";
import { roleEdits, type LineEdits } from "../shared/role-edits";
import { roleTexts } from "../shared/roles.gen";
import { Button } from "./kit/button";
import { FailureLine } from "./kit/failure-line";
import { Field } from "./kit/field";
import { dismissKeyboard, FirstTap } from "./kit/keyboard";
import { StatusDot, type Theme } from "./kit/parts";
import { Press } from "./kit/press";
import { Segment } from "./kit/segment";
import { pressTarget, radius, readWidth, space, type } from "./kit/style";

/** 역할 표시가 적힌 프로필이 있는 역할들. 읽는 중이면 null. */
function useMarked(): Set<Role> | null {
  const paseo = usePaseo(), [marked, setMarked] = useState<Set<Role> | null>(null);
  useEffect(() => { let alive = true; paseo.config.get().then(({ config }: any) => { if (alive) setMarked(new Set((config?.agentProfiles ?? []).flatMap((profile: { systemPrompt?: string }) => markedRole(profile.systemPrompt) ?? []))); }, (error: unknown) => console.warn("프로필 읽기", error)); return () => { alive = false; }; }, [paseo]);
  return marked;
}

/** 프로필. 작업자는 프로필 없이 만들어진다. 비서와 업무 지휘는 없으면 팀장 프로필로 열리므로 경고색을 쓰지 않는다. */
function Profile({ theme, role, lack }: { theme: Theme; role: Role; lack: boolean | null }) {
  const c = theme.colors, toast = useToast(), mark = roleMark(role), worker = role === "worker";
  const copy = () => copyText(mark).then(() => toast.show(`${mark} 를 복사했습니다.`), () => toast.error("복사하지 못했습니다."));
  return <View testID="role-profile" style={{ gap: space[8], padding: space[16], borderRadius: radius.card, backgroundColor: c.surface1 }}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: space[8] }}><Text style={{ ...type.label, flex: 1, color: c.foreground }}>에이전트 프로필</Text>
      {!worker && lack !== null && <StatusDot color={!lack ? c.statusSuccess : role === "lead" ? c.statusWarning : c.foregroundMuted} />}<Text style={{ ...type.caption, color: c.foreground }}>{worker ? "필요 없음 · 팀장이 만든다" : lack === null ? "" : lack ? "없음" : "있음"}</Text></View>
    {!worker && lack && <><Text style={{ ...type.caption, color: c.foregroundMuted }}>에이전트 프로필의 시스템 프롬프트 첫 줄에 붙인다.</Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space[8] }}><Text selectable style={{ flex: 1, fontFamily: Platform.OS === "web" ? "ui-monospace, Consolas, monospace" : "monospace", fontSize: 14, color: c.foreground, padding: space[12], borderRadius: radius.control, backgroundColor: c.surface2 }}>{mark}</Text><Button theme={theme} compact label="복사" onPress={() => void copy()} /></View>
      <View style={{ alignSelf: "flex-start" }}><Button theme={theme} compact label="에이전트 프로필 열기" onPress={() => void openExternalUrl("paseo://settings/hosts")} /></View></>}
  </View>;
}

/** 역할 글. 줄을 누르면 그 자리에서 고친다. */
function Lines({ theme, role, edits, saving, onSave }: { theme: Theme; role: Role; edits: LineEdits; saving: boolean; onSave(edits: LineEdits): Promise<boolean> }) {
  const c = theme.colors, [open, setOpen] = useState<number | null>(null), [draft, setDraft] = useState(""), body = { ...type.body, color: c.foreground }, muted = { ...type.caption, color: c.foregroundMuted };
  const lines = roleTexts[role].text.split("\n").slice(1), changed = (line: string) => Object.hasOwn(edits, line);
  /** null이면 원래 글로 돌린다. */
  const put = async (line: string, text: string | null) => { dismissKeyboard(); const { [line]: _old, ...rest } = edits; if (await onSave(text === null || text === line ? rest : { ...rest, [line]: text })) setOpen(null); };
  return <View testID="role-text" style={{ paddingHorizontal: space[16], paddingVertical: space[8], borderRadius: radius.card, backgroundColor: c.surface1 }}>
    {lines.map((line, index) => {
      if (!line.trim()) return <View key={index} style={{ height: space[8] }} />;
      if (line.startsWith("## ")) return <Text key={index} accessibilityRole="header" style={{ ...type.label, color: c.foregroundMuted, paddingTop: space[8] }}>{line.slice(3)}</Text>;
      const now = changed(line) ? edits[line]! : line, bare = now.replace(/^- /, "");
      const button = (label: string, off: boolean, act: () => void, primary = false) => <FirstTap onPress={() => { if (!off) act(); }}><Button theme={theme} compact variant={primary ? "primary" : undefined} label={label} disabled={off} onPress={act} /></FirstTap>;
      if (open === index) return <View key={index} style={{ gap: space[8], paddingVertical: space[8] }}>
        <Field accessibilityLabel="역할 글 한 줄" autoFocus multiline value={draft} onChangeText={setDraft} style={{ ...body, minHeight: 88, padding: space[12], borderRadius: radius.control, borderWidth: 1, borderColor: c.foregroundMuted, backgroundColor: c.surface0 }} />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[8] }}>{button("저장", saving || !draft.trim(), () => void put(line, (line.startsWith("- ") ? "- " : "") + draft.trim()), true)}{changed(line) && button("원래 글로", saving, () => void put(line, null))}{button("취소", false, () => { dismissKeyboard(); setOpen(null); })}</View></View>;
      return <Press key={index} accessibilityRole="button" accessibilityLabel={`고치기 · ${bare}`} onPress={() => { setDraft(bare); setOpen(index); }} pressedColor={c.surface2} focusColor={c.foreground} face={{ ...pressTarget, justifyContent: "center", gap: 2, paddingVertical: space[4] }}>
        {changed(line) && <Text style={{ ...muted, color: c.foreground, fontWeight: "600" }}>고침</Text>}<View style={{ flexDirection: "row", gap: space[8] }}>{now.startsWith("- ") && <Text style={{ ...body, color: c.foregroundMuted }}>·</Text>}<Text style={{ ...body, flex: 1 }}>{bare}</Text></View></Press>;
    })}
    {lines.some(changed) && <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: space[8] }}><Icon name="Info" size={14} color={c.foregroundMuted} /><Text style={muted}>새로 여는 {roleName[role]} 대화부터 들어간다.</Text></View>}
  </View>;
}

export function RolesScreen({ theme, layout }: PluginSurfaceProps) {
  const settings = useSettings(roleEdits), marked = useMarked(), [role, setRole] = useState<Role>(ROLES[0]), ready = settings.status === "ready" ? settings : null;
  const failed = settings.saveError ? `저장하지 못했습니다. ${settings.saveError}` : settings.status === "error" || settings.status === "invalid" ? `고친 역할 글을 읽지 못했습니다. ${settings.error}` : null;
  return <View testID="roles-screen" style={{ width: "100%", maxWidth: readWidth, gap: space[16] }}>
    <Segment<Role> theme={theme} compact={layout.compact} value={role} onSelect={value => setRole(value)} options={ROLES.map(value => ({ value, label: roleName[value] }))} />
    <Profile theme={theme} role={role} lack={marked && !marked.has(role)} />
    {failed && <FailureLine theme={theme} compact={layout.compact} text={failed} />}
    {ready && <Lines key={role} theme={theme} role={role} edits={ready.values[role]} saving={ready.saving} onSave={next => ready.save({ ...ready.values, [role]: next }, ready.revision)} />}
  </View>;
}
