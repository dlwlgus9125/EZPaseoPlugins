// 노드 상세. 그 대화가 받은 글, 부른 도구, 남긴 기록을 원문으로 둔다.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Platform, ScrollView, Text, View } from "react-native";
import { Icon, Markdown } from "@getpaseo/plugin/client/ui";
import { byNumber } from "../shared/fold";
import { clock, DOC_KINDS, type Agent } from "../shared/record";
import { within, type Step } from "../shared/steps";
import type { Node } from "../shared/shape";
import { useGraph } from "./graph-context";
import { colorOf, iconOf } from "./look";
import { wordOf } from "./node";
import { Button } from "./kit/button";
import { DocBody } from "./kit/doc";
import { Fold, FoldChevron } from "./kit/fold";
import type { Theme } from "./kit/parts";
import { Press } from "./kit/press";
import { Segment } from "./kit/segment";
import { pressTarget, projectWidth, radius, readWidth, space, type } from "./kit/style";
import { useTimeline } from "./timeline";

const mono = { fontFamily: Platform.OS === "web" ? "ui-monospace, Consolas, monospace" : "monospace", fontSize: 13, lineHeight: 20 } as const;
const json = (value: unknown) => typeof value === "string" ? value : JSON.stringify(value, null, 2);
const PAGE = 60;
/** 커진 글 */
interface Page { title: string; text: string }

function Section({ theme, title, from, onGrow, children }: { theme: Theme; title: string; from?: string; /** 누르면 그 글만 크게 본다 */ onGrow?(): void; children: ReactNode }) {
  const c = theme.colors, head = <View style={{ flex: 1, minWidth: 0, gap: 2 }}><Text accessibilityRole="header" style={{ ...type.label, color: c.foreground }}>{title}</Text>{from ? <Text style={{ ...type.caption, fontFamily: mono.fontFamily, color: c.foregroundMuted }}>{from}</Text> : null}</View>;
  return <View style={{ padding: space[16], gap: space[8], borderRadius: radius.card, backgroundColor: c.surface1 }}>
    {onGrow ? <Press accessibilityRole="button" accessibilityLabel={`${title} 크게 보기`} onPress={onGrow} pressedColor={c.surface2} focusColor={c.foreground} face={{ flexDirection: "row", alignItems: "center", gap: space[8] }}>{head}<Icon name="ChevronRight" size={16} color={c.foregroundMuted} /></Press> : head}
    {children}</View>;
}
const Raw = ({ theme, children }: { theme: Theme; children: string }) => <Text selectable style={{ ...mono, color: theme.colors.foreground, ...(Platform.OS === "web" ? { overflowWrap: "anywhere" } as object : {}) }}>{children}</Text>;
const Nothing = ({ theme, text = "아직 없음" }: { theme: Theme; text?: string }) => <Text style={{ ...type.body, color: theme.colors.foregroundMuted }}>{text}</Text>;

function Call({ theme, step }: { theme: Theme; step: Step }) {
  const c = theme.colors, [open, setOpen] = useState(false);
  return <View style={{ borderTopWidth: 1, borderColor: c.border }}>
    <Press accessibilityRole="button" accessibilityLabel={`${step.name} ${step.line ?? ""}`} accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} pressedColor={c.surface2} focusColor={c.foreground} face={{ ...pressTarget, flexDirection: "row", alignItems: "center", gap: space[8], paddingVertical: space[4] }}>
      <View style={{ flex: 1, minWidth: 0 }}><Text numberOfLines={1} style={{ ...mono, color: step.failed ? c.statusDanger : c.foreground }}>{step.name}</Text>{step.line ? <Text numberOfLines={1} style={{ ...type.caption, color: c.foregroundMuted }}>{step.line}</Text> : null}</View>
      <Text style={{ ...type.caption, color: c.foregroundMuted }}>{[step.failed ? "실패" : null, clock(step.at)].filter(Boolean).join(" · ")}</Text><FoldChevron open={open} color={c.foregroundMuted} /></Press>
    {open && <Fold open><View style={{ gap: space[8], paddingBottom: space[12] }}>{step.kind === "notice" ? <Markdown>{step.text ?? ""}</Markdown> : <>{step.input === undefined ? null : <Raw theme={theme}>{json(step.input)}</Raw>}{step.result ? <><Text style={{ ...type.caption, color: c.foregroundMuted }}>결과</Text><Raw theme={theme}>{step.result}</Raw></> : null}</>}</View></Fold>}
  </View>;
}

function Given({ theme, agent, got, first, labels, wait, onGrow }: { theme: Theme; agent: Agent; got: Step[]; /** 이 대화의 첫 글 */ first?: number; labels: Record<string, string>; wait?: string; onGrow(page: Page): void }) {
  const { world } = useGraph(), parent = agent.parent ? world.by[agent.parent] : undefined;
  const title = (step: Step, index: number) => step.seq === first ? "첫 메시지" : index ? `다시 맡긴 글 · ${clock(step.at)}` : `이어서 맡긴 글 · ${clock(step.at)}`, from = (step: Step) => parent ? `${step.seq === first ? "create_agent.initialPrompt" : "send_agent_prompt.prompt"} · ${parent.title}` : agent.from ? "인계 제안 · 비서" : "사용자";
  return <>
    {got.length ? got.map((step, index) => <Section key={step.seq} theme={theme} title={title(step, index)} from={from(step)} onGrow={() => onGrow({ title: title(step, index), text: step.text ?? "" })}><Markdown>{step.text ?? ""}</Markdown></Section>) : <Section theme={theme} title="첫 메시지"><Nothing theme={theme} text={wait} /></Section>}
    {agent.guides.map(guide => { const name = guide.id === agent.role ? "역할 글" : guide.name; return <Section key={`${guide.from}/${guide.id}`} theme={theme} title={name} from={`appendSystemPrompt · ${guide.from}/${guide.id}`} onGrow={() => onGrow({ title: name, text: guide.text })}><Markdown>{guide.text}</Markdown></Section>; })}
    {Object.keys(labels).length > 0 && <Section theme={theme} title="라벨" from={parent ? "create_agent.labels" : "agent.labels"}><Raw theme={theme}>{json(labels)}</Raw></Section>}
  </>;
}

function Did({ theme, agent, steps, count, wait }: { theme: Theme; agent: Agent; steps: Step[]; count: number; wait?: string }) {
  const { world } = useGraph(), c = theme.colors, asker = world.by[agent.parent ?? ""]?.title ?? "사용자";
  return <Section theme={theme} title="도구 호출과 답">{!steps.length ? <Nothing theme={theme} text={wait} /> : steps.slice(0, count).map(step => step.kind === "call" || step.kind === "notice" ? <Call key={step.seq} theme={theme} step={step} />
    : <View key={step.seq} style={{ borderTopWidth: 1, borderColor: c.border, paddingTop: space[12], paddingBottom: space[4], gap: space[4] }}><Text style={{ ...type.caption, color: step.kind === "error" ? c.statusDanger : c.foregroundMuted }}>{step.kind === "error" ? "오류" : step.kind === "user" ? step.by?.title ?? asker : agent.title} · {clock(step.at)}</Text>
      {step.kind === "text" ? <Markdown>{step.text ?? ""}</Markdown> : <Text numberOfLines={step.kind === "user" ? 2 : undefined} style={{ ...type.body, color: c.foreground }}>{step.kind === "user" ? step.text!.split("\n")[0] : step.text}</Text>}</View>)}</Section>;
}

/** 진행을 적은 호출: 한 줄(line)이나 문서(kind와 title)를 넣어 부른 도구다. 어느 도구인지는 몰라도 된다. */
const noteOf = (step: Step) => { const input = step.input as { line?: unknown; kind?: unknown; title?: unknown } | undefined; return step.kind !== "call" || step.failed || !input || typeof input !== "object" ? undefined : typeof input.line === "string" ? input.line : DOC_KINDS.some(kind => kind === input.kind) && typeof input.title === "string" ? input.title : undefined; };
function Kept({ theme, agent, node, steps }: { theme: Theme; agent: Agent; node: Node; steps: Step[] }) {
  const { world } = useGraph(), c = theme.colors, row = node.row, owner = world.by[node.ownerId ?? ""]?.title, body = { ...type.body, color: c.foreground }, notes = steps.flatMap(step => { const text = noteOf(step); return text ? [{ step, text }] : []; }), redo = agent.work?.item === row?.item ? agent.work?.redo ?? 0 : 0;
  if (!row && !agent.work && !notes.length) return <Section theme={theme} title="진행 기록"><Nothing theme={theme} text="없음" /></Section>;
  return <>
    {row?.fails.map((fail, index) => <Section key={index} theme={theme} title={`${index + 1}번째 시도 실패`} from={`${owner}의 ez.work.items[${row.item}].fails`}><Text selectable style={body}>{fail.why}</Text></Section>)}
    {row?.result && row.state === "accepted" ? <Section theme={theme} title="합격 근거" from={`${owner}의 ez.work.items[${row.item}].result`}><Text selectable style={body}>{row.result}</Text></Section> : null}
    {notes.length > 0 && <Section theme={theme} title="진행 기록" from={`${notes[0]!.step.name} · ${notes.length}번`}>{notes.map(({ step, text }) => <View key={step.seq} style={{ flexDirection: "row", gap: space[8] }}><Text style={{ ...type.caption, lineHeight: 24, color: c.foregroundMuted }}>{clock(step.at)}</Text><Text style={{ ...body, flex: 1 }}>{text}</Text></View>)}</Section>}
    {agent.work && <Section theme={theme} title="지금 값" from={`agent.metadata["ez.work"]`}><Raw theme={theme}>{json(agent.work)}</Raw></Section>}
    {redo > 0 && <Section theme={theme} title="다시 일한 횟수" from="ez.work.redo"><Text style={body}>{redo}</Text></Section>}
  </>;
}

/** 완료 줄로 접힌 노드들 */
function DoneList({ theme, nodes, onSelect }: { theme: Theme; nodes: Node[]; onSelect(id: string): void }) {
  const c = theme.colors, caption = { ...type.caption, color: c.foregroundMuted };
  return <View testID="graph-done-list" style={{ borderRadius: radius.card, backgroundColor: c.surface1, overflow: "hidden" }}>{nodes.map((one, index) => { const name = [one.number, one.title].filter(Boolean).join(" "); return <Press key={one.id} accessibilityRole="button" accessibilityLabel={name} onPress={() => onSelect(one.id)} pressedColor={c.surface2} focusColor={c.foreground}
    face={{ ...pressTarget, flexDirection: "row", alignItems: "center", gap: space[12], paddingHorizontal: space[16], paddingVertical: space[12], borderTopWidth: index ? 1 : 0, borderColor: c.border }}>
    <View style={{ flex: 1, minWidth: 0, gap: 2 }}><Text numberOfLines={1} style={{ ...type.label, color: c.foreground }}>{name}</Text><Text numberOfLines={1} style={caption}>{[one.badge?.name ?? one.role, one.meta].filter(Boolean).join(" · ")}</Text></View>
    <Text style={caption}>{one.status === "skipped" ? "생략" : one.spent ?? "완료"}</Text><Icon name="ChevronRight" size={16} color={c.foregroundMuted} /></Press>; })}</View>;
}

export function Detail({ theme, all, node, beside, full, holder, onSelect, onClose, onOpenAgent }: { theme: Theme; all: readonly Node[]; node: Node; /** 그림 오른쪽에 붙일 때의 폭. 0이면 화면을 덮는다 */ beside: number; full: number; /** 이 노드를 접고 있는 완료 줄 */ holder?: Node; onSelect(id: string): void; onClose(): void; onOpenAgent?(id: string): void }) {
  const c = theme.colors, { world, tab, setTab } = useGraph(), heading = useRef<View>(null), scroll = useRef<ScrollView>(null), [count, setCount] = useState(PAGE), [page, setPage] = useState<Page | null>(null);
  const group = holder?.members && holder.members.length > 1 ? holder : undefined, listing = group?.id === node.id, papers = node.paper, agent = listing ? undefined : world.by[node.agentId ?? ""], docs = world.docs.filter(one => one.agentId === node.agentId);
  const doc = papers ? docs.filter(one => one.kind === papers).at(-1) : undefined, plan = world.docs.filter(one => one.kind === "plan").at(-1), step = plan?.input.steps.find(one => one.item === node.row?.item && !all.some(other => other.id === node.under && other.kind === "work")), timeline = useTimeline(papers ? undefined : agent?.id);
  useEffect(() => { heading.current?.focus(); }, [node.id]);
  useEffect(() => { setCount(PAGE); scroll.current?.scrollTo({ y: 0, animated: false }); }, [tab]);
  const caption = { ...type.caption, color: c.foregroundMuted }, body = { ...type.body, color: c.foreground }, name = page?.title ?? (listing ? `완료 ${group!.members!.length}개` : [node.number, node.badge?.name ?? node.role].filter(Boolean).join(" ") || node.title);
  const before = (node.before ?? []).flatMap(id => all.find(one => one.id === id) ?? []);
  const steps = within(timeline.steps, node.slice ?? [0, Infinity]), first = timeline.steps.find(one => one.kind === "user"), direct = node.ownerId && node.ownerId === node.agentId, whole = direct ? all.find(one => one.id === node.under)?.slice : node.slice;
  // 맨 위 대화는 처음 받은 글만, 맡은 대화는 이 일을 하던 동안 받은 글을 모두 보인다. 직접 하는 일은 그 대화가 받은 글이다.
  const got = agent?.parent ? within(timeline.steps, whole ?? [0, Infinity]).filter(one => one.kind === "user" && (!one.by || one.by.id === agent.parent)) : first ? [first] : [], wait = timeline.failed ? `읽지 못했습니다. ${timeline.failed}` : timeline.ready ? undefined : "불러오는 중";
  return <View accessibilityViewIsModal={!beside} onAccessibilityEscape={page ? () => setPage(null) : onClose} testID="graph-detail" style={{ position: "absolute", top: 0, right: 0, bottom: 0, width: page || !beside ? full : beside, ...(beside && !page ? { borderLeftWidth: 1, borderColor: c.border } : {}), backgroundColor: c.surface0 }}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: space[12], padding: space[8], paddingLeft: space[16], backgroundColor: c.surface1 }}>
      <View ref={heading} focusable accessibilityRole="header" accessibilityLabel={name} style={{ flex: 1, outlineStyle: "solid", outlineWidth: 0 }}><Text style={{ ...type.heading, color: c.foreground }}>{name}</Text></View>
      {page ? <Button theme={theme} compact label="닫기" onPress={() => setPage(null)} /> : <>
        {group && !listing && <Button theme={theme} compact label="목록" accessibilityLabel={`완료 ${group.members!.length}개 목록으로`} onPress={() => onSelect(group.id)} />}
        {agent && onOpenAgent && !papers && <Button theme={theme} compact label="대화 열기" onPress={() => onOpenAgent(agent.id)} />}
        <Button theme={theme} compact label="상세 닫기" onPress={onClose} /></>}
    </View>
    {page && <ScrollView testID="graph-page-text" contentContainerStyle={{ padding: space[24] }}><View style={{ width: "100%", maxWidth: projectWidth, alignSelf: "center" }}><Markdown>{page.text}</Markdown></View></ScrollView>}
    <ScrollView ref={scroll} style={page ? { display: "none" } : undefined} contentContainerStyle={{ padding: space[16] }} scrollEventThrottle={100} onScroll={({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) => { if (tab === "did" && count < steps.length && contentOffset.y + layoutMeasurement.height > contentSize.height - 600) setCount(count + PAGE); }}><View style={{ width: "100%", maxWidth: readWidth, alignSelf: "center", gap: space[12] }}>
      {listing ? <DoneList theme={theme} nodes={all.filter(one => group!.members!.includes(one.id)).sort(byNumber)} onSelect={onSelect} /> : <>
        <View style={{ padding: space[16], gap: space[4], borderRadius: radius.card, backgroundColor: c.surface1 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>{node.badge && iconOf(node.badge) ? <Icon name={iconOf(node.badge)!} size={14} color={colorOf(node.badge, c)} /> : null}<Text style={caption}>{[papers ? "문서" : "맡은 일", node.badge?.name].filter(Boolean).join(" · ")}</Text></View><Text style={{ ...type.heading, color: c.foreground }}>{node.title}</Text>
          <Text style={caption}>{[papers ? null : wordOf(node, false), ...(papers ? [] : [agent?.title, node.meta, node.spent]), ...(papers && !doc ? ["아직 없음"] : [])].filter(Boolean).join(" · ")}</Text>
          {(node.status === "running" || node.status === "failed") && node.activity ? <Text style={node.warn ? { ...body, color: c.statusWarning } : body}>{node.activity}</Text> : null}
        </View>
        {node.traits && <Section theme={theme} title="적용된 지침">{node.traits.map(one => <View key={one.name} style={{ gap: 2 }}><Text style={{ ...type.label, color: c.foreground }}>{one.name}</Text>{one.about ? <Text style={caption}>{one.about}</Text> : null}</View>)}</Section>}
        {!!before.length && <Section theme={theme} title="선행 작업">{before.map(one => <Text key={one.id} style={body}>{[one.number, one.title].filter(Boolean).join(" ")}</Text>)}</Section>}
        {papers ? doc && <><DocBody theme={theme} doc={doc} /><Section theme={theme} title="도구 호출" from={`agent.metadata["ez.docs"]`}><Raw theme={theme}>{json(doc.input)}</Raw></Section></>
          : agent ? <>
            <Segment theme={theme} compact stretch value={tab} onSelect={setTab} options={[{ value: "given", label: "받은 지시" }, { value: "did", label: "실행" }, { value: "kept", label: "기록" }]} />
            {tab === "given" ? <Given theme={theme} agent={agent} got={got} first={first?.seq} labels={timeline.labels} wait={wait} onGrow={setPage} /> : tab === "did" ? <Did theme={theme} agent={agent} steps={steps.filter(one => one.seq !== first?.seq)} count={count} wait={wait} /> : <Kept theme={theme} agent={agent} node={node} steps={steps} />}
          </> : step ? <Section theme={theme} title="완료 기준" from={`계획서 ${plan!.version}판 · ${step.owner}`}>{step.acceptance.map(line => <Text key={line} selectable style={body}>· {line}</Text>)}</Section> : null}
      </>}
    </View></ScrollView>
  </View>;
}
