// 넘긴 업무의 답변이 Paseo가 꺼지며 끊겼으면 켜진 뒤 한 번 이어 가게 한다. 도는 답변을 적어 두고, 끝나면 지운다. 켜졌을 때 남아 있고 대화가 닫혀 있으면 끊긴 것이다.
import fs from "node:fs"; import path from "node:path";
import { z } from "zod";
import { dataHome, writeSafely } from "./secretary/folder";
import { isStopped, topOf } from "./stop";
import { readAgent, type Paseo } from "./store";

export const RESUME = "Paseo가 꺼지면서 하던 답변이 끊겼습니다. 파일을 고치거나 밖으로 나가는 일은 이미 됐는지 먼저 확인하고, 되지 않은 것부터 이어 주십시오. 이미 끝났으면 다시 하지 않습니다.";
type Ref = ReturnType<Paseo["agents"]["ref"]>;
export function continueTurn(ref: Ref, turn: string, text = RESUME, detail?: Pick<NonNullable<Parameters<Ref["send"]>[1]>, "attachments">) {
  return ref.send(text, { ...detail, activeTurnBehavior: "queue", messageId: `ez-again-${turn}` });
}

const turnSchema = z.record(z.string(), z.object({ turn: z.string(), at: z.string() })), file = () => path.join(dataHome(), "ez-orchestration", "turns.json");
type Turns = z.output<typeof turnSchema>;
/** 읽지 못하면 비운다. 잃어도 이어 가기를 한 번 놓칠 뿐이다. */
const read = (): Turns => { try { return turnSchema.parse(JSON.parse(fs.readFileSync(file(), "utf8"))); } catch { return {}; } };
const change = (make: (turns: Turns) => void) => { const turns = read(), before = JSON.stringify(turns); make(turns); if (JSON.stringify(turns) !== before) writeSafely(file(), JSON.stringify(turns)); };

export const began = (agent: string, turn: string | null, at: string) => change(turns => { turns[agent] = { turn: turn ?? at, at }; });
/** 앞선 답변이 끝났다는 소식이 늦게 와도 새 답변의 표시는 지우지 않는다. */
export const ended = (agent: string, turn: string | null = null) => change(turns => { if (!turn || turns[agent]?.turn === turn) delete turns[agent]; });
/** 이어 가게 할지. stopped는 그 업무가 멈춰 있는지. 닫힌 대화만 끊긴 것이다. 쉬고 있으면 그사이 끝난 것이고, 돌고 있으면 플러그인만 다시 읽힌 것이다. */
export function fate(agent: { status: string; archivedAt?: string | null; } | null, stopped = false): "resume" | "forget" | "keep" {
  if (!agent || agent.archivedAt) return "forget"; if (agent.status === "running" || agent.status === "initializing") return "keep";
  return agent.status === "closed" && !stopped ? "resume" : "forget";
}
/** 멈춘 업무는 그 아래 대화도 잇지 않는다. 읽지 못하면 던져서 표시를 남겨 두고, 다음에 켜질 때 다시 본다. */
export async function resumeCut(paseo: Paseo) {
  const left = Object.entries(read()); if (!left.length) return;
  const { config } = await paseo.config.get() as any; if (config?.agents?.resumeOnStartup) return change(turns => { for (const [id] of left) delete turns[id]; }); // Paseo가 스스로 이어 간다
  for (const [id, { turn }] of left) try {
    const agent = await readAgent(paseo, id).catch(error => { if (/not found/i.test(String(error))) return null; throw error; }), what = fate(agent, !!agent && isStopped(await topOf(paseo, agent))); if (what === "keep") continue;
    // 같은 번호는 한 번만 받으므로, 보낸 뒤 지우기 전에 꺼져도 두 번 가지 않는다.
    if (what === "resume") await continueTurn(paseo.agents.ref(id), turn);
    change(turns => { if (turns[id]?.turn === turn) delete turns[id]; });
  } catch (error) { console.error("[이어 가기]", id, error); }
}
