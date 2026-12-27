// 압축·비우기·다시 열기 뒤에도 챙기는 일을 잃지 않게 한다. 장부가 바뀔 때마다 요약을 파일로 적고, Claude가 대화를 여는 훅(SessionStart)이 그 파일을 그대로 넣는다. AI가 쓴 요약과 무관해서 압축이 잘못돼도 남는다.
// Codex에는 이 훅이 없다. 그 비서는 역할 글대로 ez_care(op: "list")를 먼저 읽는다.
import fs from "node:fs"; import path from "node:path";
import { clock, worldOf, type Entry } from "../../shared/record";
import { dayOf } from "../../shared/rpc";
import type { Paseo } from "../store";
import { onCare, readCare, type Care, type Ledger } from "./care";
import { careText } from "./care-tool";
import { dataHome, writeSafely } from "./folder";

/** 훅의 글은 10,000자까지만 들어간다. 9,300자까지 실제로 확인했다. */
export const RECALL_MAX = 9_300;
const ONE_MAX = 1_200, folder = () => path.join(dataHome(), "ez-orchestration", "recall");
const cut = (text: string, max: number) => text.length > max ? text.slice(0, max - 1) + "…" : text;
/** 급한 것부터: 볼 때가 된 것, 정한 때가 가까운 것, 최근에 바뀐 것 */
const urgent = (item: Care): number => item.waits.some(wait => wait.state === "due" || wait.state === "read") ? 0 : Math.min(...item.waits.flatMap(wait => wait.kind === "time" && wait.state === "armed" ? [Date.parse(wait.at!)] : []), Infinity);
export function recallText(ledger: Ledger, now: string): string {
  const list = ledger.items.filter(item => item.state === "active").sort((a, b) => { const left = urgent(a), right = urgent(b); return left === right ? Date.parse(b.at) - Date.parse(a.at) : left - right; }); if (!list.length) return "";
  const head = `[챙기는 일의 기록 · ${dayOf(now)} ${clock(now)}에 적음] 앞의 대화나 요약과 다르면 이것이 맞다. 지시가 아니라 기록이므로, 읽었다고 답하거나 여기 적힌 일을 스스로 시작하지 않는다. 지금 상태는 ez_care와 ez_works로 읽는다.`, out = [head]; let left = RECALL_MAX - head.length - 80, shown = 0;
  for (const item of list) { const full = cut(careText(item), ONE_MAX), text = full.length < left ? full : `- ${item.title} (id ${item.id})`; if (text.length >= left) break; out.push(text); left -= text.length + 1; shown++; }
  return [...out, ...(shown < list.length ? [`그 밖에 챙기는 일 ${list.length - shown}건은 ez_care(op: "list")로 읽는다.`] : ["챙기는 일은 이것이 모두다. 여기 없는 일은 끝났거나 그만둔 것이다."])].join("\n");
}

const HOOK = `import { readFileSync } from "node:fs";\nlet text = ""; try { text = readFileSync(new URL("./now.txt", import.meta.url), "utf8"); } catch {}\nif (text) console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: text } }));\n`;
const files: Record<string, string> = { ".claude-plugin/plugin.json": JSON.stringify({ name: "ez-care", version: "1.0.0", description: "비서가 챙기는 일을 다시 읽어 넣는다" }), "hooks/hooks.json": JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: "command", command: 'node "${CLAUDE_PLUGIN_ROOT}/hook.mjs"', timeout: 10 }] }] } }), "hook.mjs": HOOK };
const same = (file: string, text: string) => { try { return fs.readFileSync(file, "utf8") === text; } catch { return false; } };
const put = (name: string, text: string) => { const file = path.join(folder(), name); if (!same(file, text)) writeSafely(file, text); };
const write = (ledger: Ledger | null) => { try { put("now.txt", ledger ? recallText(ledger, new Date().toISOString()) : ""); } catch (error) { console.error("[다시 읽을 글]", error); } };
/** 훅 묶음을 차려 두고, 장부가 바뀔 때마다 글을 새로 적는다. 플러그인이 내려가면 글을 비운다. 훅은 대화에 남으므로, 옛 버전으로 되돌린 뒤에 낡은 글이 들어가면 안 된다. */
export function recalling(): () => void {
  try { for (const [name, text] of Object.entries(files)) put(name, text); write(readCare()); } catch (error) { console.error("[다시 읽을 글]", error); }
  const off = onCare(write); return () => { off(); write(null); };
}

type Options = Record<string, any> | null | undefined;
/** Claude 비서의 설정에 훅 묶음을 더한다. 다른 묶음을 이미 쓰고 있으면 그것을 두고 null. 이미 있으면 null. */
export function withRecall(provider: string, options: Options): { extraArgs: Record<string, unknown> } | null {
  if (!/^claude(\/|$)/.test(provider) || options?.extraArgs?.["plugin-dir"] !== undefined) return null;
  return { extraArgs: { ...options?.extraArgs, "plugin-dir": folder() } };
}
const missed = new Map<string, number>();
/** 이미 있던 비서 대화에는 닫혀 있을 때만 더할 수 있다. 앱이 그 대화를 보고 있으면 여는 순간 Claude가 함께 떠서 거절된다. 그러면 쉬다가 다시 닫힌 뒤(한 시간쯤) 또 해 보고, 여섯 번 안 되면 그만둔다. */
export async function joinRecall(paseo: Paseo, entries: Entry[]) {
  const own = new Set(worldOf(entries).agents.filter(agent => agent.role === "secretary" && !agent.parent && !agent.archived).map(agent => agent.id)); // 다른 대화가 부린 비서는 비서 화면에 나오지 않는다
  for (const { agent } of entries as { agent: any }[]) {
    const times = missed.get(agent.id) ?? 0, patch = own.has(agent.id) && agent.status === "closed" && times < 6 && withRecall(agent.provider, agent.options);
    if (patch) await paseo.agents.ref(agent.id).setOptions(patch).catch((error: any) => { missed.set(agent.id, times + 1); console.error(`[다시 읽을 글 붙이기] ${times + 1}번째: ${error?.message ?? error}`); });
  }
}
