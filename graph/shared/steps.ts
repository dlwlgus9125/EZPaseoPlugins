// Paseo의 타임라인 한 줄을 상세가 보이는 한 줄로 바꾸고, 한 일을 하던 동안만 잘라낸다.
export interface Step { seq: number; at: number; /** 다른 대화가 보낸 글이면 그 대화 */ by?: { id: string; title?: string }; kind: "user" | "text" | "call" | "notice" | "error"; text?: string; /** 도구 이름 */ name?: string; line?: string; input?: unknown; result?: string; failed?: boolean }

/** MCP 도구는 서버 이름을 떼고 도구 이름만 보인다. */
const toolName = (name: string) => name.replace(/^mcp__.+__/, "");
const written = (value: unknown) => value === undefined || value === null || value === "" ? undefined : typeof value === "string" ? value : JSON.stringify(value, null, 2);
/** 도구 호출의 한 줄 요약과 입력, 결과 */
function callOf(detail: any): Pick<Step, "line" | "input" | "result"> {
  if (!detail) return {};
  switch (detail.type) {
    // 앞의 cd는 떼고 한 줄로 잇는다.
    case "shell": return { line: String(detail.command ?? "").replace(/^(\s*cd [^\n;&]+(&&|;|\n)\s*)+/, "").replace(/\s+/g, " ").slice(0, 200), input: detail.command, result: written(detail.output) };
    case "read": return { line: detail.filePath, input: detail.filePath, result: written(detail.content) };
    case "write": return { line: detail.filePath, input: [detail.filePath, detail.content].filter(Boolean).join("\n\n") };
    case "edit": return { line: detail.filePath, input: detail.unifiedDiff ?? { file: detail.filePath, before: detail.oldString, after: detail.newString } };
    case "search": return { line: detail.query, input: detail.query, result: written(detail.content ?? detail.filePaths?.join("\n") ?? detail.webResults) };
    case "fetch": return { line: detail.url, input: [detail.url, detail.prompt].filter(Boolean).join("\n\n"), result: written(detail.result) };
    case "sub_agent": return { line: detail.description, input: detail.description, result: written(detail.log) };
    case "plan": return { input: detail.text };
    case "plain_text": return { line: detail.label, input: detail.text ?? detail.label };
    case "worktree_setup": return { line: detail.branchName, input: detail.worktreePath, result: written(detail.log) };
    default: { const input = detail.input, found = typeof input === "string" ? input : input?.line ?? input?.title ?? input?.file_path ?? input?.pattern ?? input?.query ?? input?.text ?? input?.prompt ?? input?.initialPrompt ?? (input?.labels ? JSON.stringify(input.labels) : undefined); return { line: typeof found === "string" ? found.replace(/\s+/g, " ").slice(0, 200) : undefined, input, result: written(detail.output) }; }
  }
}
export function stepOf(row: { item: any; timestamp: string; seqStart: number }): Step | null {
  const { item } = row, base = { seq: row.seqStart, at: Date.parse(row.timestamp) };
  if (item.type === "user_message") return { ...base, kind: "user", text: item.text };
  if (item.type === "assistant_message") return item.text?.trim() ? { ...base, kind: "text", text: item.text } : null;
  if (item.type === "error") return { ...base, kind: "error", text: item.message };
  if (item.type !== "tool_call") return null;
  // 다른 대화가 맡긴 글은 사용자의 글이 아니라 이 이름의 줄로 온다.
  if (item.name === "agent_message") return { ...base, kind: "user", text: item.detail?.text ?? "", by: item.agentMessage?.sender };
  if (item.name === "agent_finished") return { ...base, kind: "notice", name: "완료 알림", line: item.detail?.label, text: /<agent-response>\s*([\s\S]*?)\s*<\/agent-response>/.exec(item.detail?.text ?? "")?.[1] ?? item.detail?.text ?? "" };
  const call = callOf(item.detail), failed = item.status === "failed"; return { ...base, kind: "call", name: toolName(item.name), ...call, ...(failed ? { failed, result: call.result ?? written(item.error?.message ?? item.error) } : {}) };
}

/** 이 일을 하던 동안. 맡긴 쪽이 목록에 적은 때와 글이 닿은 때가 몇 초 다르므로, 가까운 글에 맞춘다. */
export function within(steps: Step[], [from, to]: [number, number]) {
  const near = (at: number) => { if (!at || at === Infinity) return at; const best = steps.filter(step => step.kind === "user").sort((a, b) => Math.abs(a.at - at) - Math.abs(b.at - at))[0]; return best && Math.abs(best.at - at) < 120_000 ? best.at : at; }, start = near(from), end = near(to);
  return steps.filter(step => step.at >= start && step.at < end);
}
