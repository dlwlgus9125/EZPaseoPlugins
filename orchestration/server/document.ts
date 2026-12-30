// 문서 내기. 도구 입력은 납작한 객체 하나로 받고, 종류마다 꼭 있어야 하는 칸은 여기서 살펴 돌려보낸다.
import { z } from "zod";
import { DOC_KINDS, docInputs, docName, docSchema, each, readDocs, type DocKind, type Entry, type Role, type StoredDoc } from "../shared/record";

/** 종류마다 꼭 채울 칸. 도구의 설명과 돌려보내는 글이 같은 표를 쓴다. */
const needs: Record<DocKind, Record<string, string>> = {
  plan: {
    summary: "무엇을 어떻게 나눠 하는지 첫 줄, 그 뒤로 정한 것. 1~5줄",
    steps: "나눠 맡길 일 [{ item, title, owner, stage?, after?, back?, acceptance: [완료 기준] }]. stage는 단계 이름, back은 어긋나면 돌아갈 번호",
    grants: "승인하면 함께 허락되는 삭제·배포·외부 전송·추가 비용. 없으면 []",
    askIf: "하다가 바꾸게 되면 사용자에게 되물을 조건. 1~5개",
  },
  question: { decide: "정할 것 한 줄", changes: "승인받은 계획에서 바뀌는 것", options: "선택지 2~4개 [{ label, cost: 고르면 드는 것, recommended? }]. 추천 하나에 recommended: true" },
  report: {
    done: "된 것", notDone: "안 된 것. 없으면 []", decided: "스스로 정한 것. 없으면 []", grantsUsed: "허락받아 한 것. 없으면 []",
    verified: "실행한 검증 [{ command, result }]. 하나 이상",
    made: "만든 파일의 경로. 실제로 있는지 확인한다. 파일이 아닌 결과물은 적지 않는다. 없으면 []",
  },
  handoff: { size: "팀장 하나로 되면 lead, 둘 이상이면 command", goal: "목표", output: "결과물", keep: "건드리지 않을 것. 없으면 []", found: "알아낸 것. 없으면 []" },
};
/** 도구 설명에 붙는 표 */
export const needsText = DOC_KINDS.map(kind => `[${kind} ${docName[kind]}${kind === "handoff" ? " · 이미 나온 인계를 고치는 경우만" : ""}]\n${Object.entries(needs[kind]).map(([name, what]) => `- ${name}: ${what}`).join("\n")}`).join("\n");

const text = z.string().min(1), list = z.array(text).optional(), of = (kind: DocKind, name: string) => `${kind}에 꼭: ${needs[kind][name]}`;
export const documentInput = z.object({
  kind: z.enum(DOC_KINDS).describe("종류. 꼭 채울 칸은 도구 설명의 표에 있다"), title: text.describe("업무의 이름"),
  said: text.optional().describe("비서의 새 plan: 일을 시작한 말씀의 앞부분이나 한 문장. 글자·숫자 열 자 이상, 짧은 글은 전체. 서버가 시작 글 전체부터 지금까지 직접 하신 말씀을 읽습니다"),
  summary: list.describe(of("plan", "summary")),
  steps: z.array(docInputs.plan.shape.steps.element).optional().describe(of("plan", "steps")),
  grants: list.describe(of("plan", "grants")), askIf: list.describe(of("plan", "askIf")), changed: text.optional().describe("plan: 인계 문서로 시작했을 때, 거기서 달라진 것 한 줄"),
  decide: text.optional().describe(of("question", "decide")), changes: text.optional().describe(of("question", "changes")), tried: list.describe("question: 이미 해 본 것"),
  options: z.array(z.object({ label: text, cost: text, recommended: z.boolean().optional() })).optional().describe(of("question", "options")),
  done: list.describe(of("report", "done")), notDone: list.describe(of("report", "notDone")), decided: list.describe(of("report", "decided")), grantsUsed: list.describe(of("report", "grantsUsed")),
  verified: z.array(z.object({ command: text, result: text })).optional().describe(of("report", "verified")), made: list.describe(of("report", "made")),
  size: z.enum(["lead", "command"]).optional().describe("비서의 plan 또는 handoff: 팀장 하나로 되면 lead, 둘 이상이면 command"), goal: text.optional().describe(of("handoff", "goal")), output: list.describe("비서의 plan 또는 handoff: 결과물"), keep: list.describe("비서의 plan 또는 handoff: 지킬 것. 없으면 []"), found: list.describe("비서의 plan 또는 handoff: 알아낸 것. 없으면 []"),
  traits: z.array(text).optional().describe("비서의 plan 또는 기존 handoff 수정: 받은 지침 목록에서 고른 id 목록. 목록을 받지 못했으면 지어내지 말고 생략한다. 생략하면 기본 넷, 빈 목록이면 붙이지 않는다"),
  where: text.optional().describe("비서의 plan 또는 handoff: 일이 있을 폴더의 전체 경로"), run: text.optional().describe("비서의 plan 또는 handoff: 고쳐 다시 낼 때 같은 업무의 run"),
});
export type DocumentInput = z.output<typeof documentInput>;

const allowed: Record<Role, DocKind[]> = { secretary: ["plan", "handoff"], command: ["plan", "question", "report"], lead: ["plan", "question", "report"], worker: [] };
/** 글마다 앞뒤 공백을 뗀다. 공백만 든 칸이 채운 것으로 지나가지 않게 한다. */
const trimmed = (value: unknown): unknown => typeof value === "string" ? value.trim() : Array.isArray(value) ? value.map(trimmed) : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([name, one]) => [name, trimmed(one)])) : value;
/** 돌려보낼 까닭이 있으면 글로, 없으면 새 문서를 준다. */
export function makeDoc(role: Role, stored: StoredDoc[], raw: DocumentInput, run: string, at: string): string | StoredDoc {
  if (!allowed[role].length) return "이 대화에서는 문서를 내지 않습니다. 마지막 답으로 맡긴 쪽에 말합니다";
  if (!allowed[role].includes(raw.kind)) return `이 대화에서 내는 문서는 ${allowed[role].join(", ")}입니다`;
  const { kind, run: _run, ...input } = raw, checked = (kind === "report" ? docInputs.report.required({ made: true }) : docInputs[kind]).safeParse(trimmed(input));
  if (!checked.success) {
    const wrong = checked.error.issues.map(({ path, message }) => { const name = String(path[0]), sent = (input as Record<string, unknown>)[name] !== undefined; return `- ${sent ? `${path.join(".")} (${message})` : name}: ${needs[kind][name] ?? message}`; });
    return `${docName[kind]}를 내지 못했습니다. 아래 칸을 채우고, 보낸 나머지 칸도 그대로 넣어 다시 부릅니다.\n${[...new Set(wrong)].join("\n")}`;
  }
  const same = stored.filter(doc => doc.kind === kind), count = Math.max(0, ...same.map(doc => Number(doc.id.split("-").at(-1)) || 0)) + 1;
  const series = kind === "handoff" || kind === "plan" && role === "secretary" ? same.filter(doc => doc.run === run) : same;
  const version = (series.at(-1)?.version ?? 0) + 1;
  return docSchema.parse({ id: `${kind}-${count}`, kind, version, run, at, input: checked.data });
}
export const storedDocs = (value: unknown) => each(docSchema, value);
/** 아직 보이지 않았거나 답이 없는 문서가 있는가 */
export const asking = (agent: object, meta: Record<string, unknown>) => storedDocs(meta["ez.docs"]).some(doc => !doc.shown) || readDocs({ agent: { ...agent, metadata: meta } } as Entry).some(doc => !doc.answer);
/** 답변이 끝난 때 아직 보이지 않은 문서를 보인 것으로 바꾼다. ids는 카드를 붙인 것들. */
export const reveal = (docs: StoredDoc[], at: string, ids = docs.map(doc => doc.id)) => docs.map(doc => doc.shown || !ids.includes(doc.id) ? doc : { ...doc, shown: at });
/** 카드에 보일 첫 줄 */
export const lineOf = (doc: StoredDoc) => doc.kind === "question" ? doc.input.decide : doc.input.title;
