// 대화가 열릴 때 고른 특성의 글을 붙이고, 붙인 전문과 이름을 그 대화에 적는다.
import { createHash } from "node:crypto";
import type { PluginHookContext } from "@getpaseo/plugin/server";
import type { GuideCard } from "../shared/card";
import { roleName, type Guide, type Role } from "../shared/record";
import { aboutOf, listText, namesOf, textOf } from "../shared/rules";
import { onOf, PARENT, picked, starts, type On } from "../shared/state";
import { listRev, rev, starting, traits } from "../shared/traits";

export type Paseo = PluginHookContext["paseo"];
type Meta = Record<string, any>;
interface Opening { reason: "create" | "resume" | "refresh" | "import"; agentId: string; background: boolean; purpose: string; labels: Record<string, string>; metadata: Meta; capabilities: { appendSystemPrompt: boolean } }

const ID = "ez-traits", GUIDE = `ez.guide.${ID}`;
const roleOf = (agent: { labels?: Meta | null; metadata?: Meta | null }) => (agent.metadata?.["ez.role"] ?? agent.labels?.["ez.role"]) as Role | undefined;

/** 붙일 글과 남길 기록. 고른 것도 줄 목록도 없으면 guide가 없다. */
export function plan({ labels, metadata, reason }: Pick<Opening, "labels" | "metadata" | "reason">, at: string) {
  const started = starts(metadata, labels, reason), ids = started ? [...starting] : picked(metadata, labels), role = roleOf({ labels, metadata }), list = role === "secretary" || role === "lead" || role === "command";
  const parts: GuideCard["parts"] = [...(list ? [{ name: "특성 목록", rev: listRev, text: listText }] : []), ...traits.filter(one => !started && ids.includes(one.id)).map(one => ({ name: `특성 ${one.name}`, rev, text: one.body }))];
  const text = [...(list ? [listText] : []), ...(ids.length ? [textOf(ids)] : [])].join("\n\n"), sha = createHash("sha256").update(text).digest("hex").slice(0, 16);
  const guide: Guide | null = text ? { from: ID, id: [...(list ? ["list"] : []), ...ids].join(","), name: [...(ids.length ? [`특성 ${namesOf(ids).join(" · ")}`] : []), ...(list ? ["특성 목록"] : [])].join(" · "), rev: list ? listRev : rev, chars: text.length, sha, at, text } : null;
  return { ids, started, names: namesOf(ids), about: aboutOf(ids), /** 카드에 보일 것. 처음부터 켠 기본은 새 대화마다 같아서 뺀다 */ parts, guide, /** 사용자가 고른 것이 아니라 라벨로 붙었다 */ labelled: ids.length > 0 && !started && metadata["ez.traits"] == null };
}

const writing = new Map<string, Promise<void>>();
/** 여는 동안 시작한 적기가 끝날 때까지 */
export const written = (id: string) => writing.get(id);

/** 붙일 글을 돌려준다. 적는 것은 기다리지 않는다. 훅 안에서 기다리면 대화가 열리지 않는다. */
export function attach(request: Opening, paseo: Paseo): string | undefined {
  if (request.background || request.purpose === "history") return;
  const { agentId, metadata, labels } = request, at = new Date().toISOString(), { ids, started, names, about, parts, guide, labelled } = plan(request, at), can = request.capabilities.appendSystemPrompt;
  const job = record().catch(error => console.error("[붙은 특성 적기]", error)).finally(() => { if (writing.get(agentId) === job) writing.delete(agentId); });
  writing.set(agentId, job);
  return can ? guide?.text : undefined;

  async function record() {
    const before = onOf(metadata), old = metadata[GUIDE] as Guide | undefined, now = can ? guide : null, fresh = now?.sha !== old?.sha, patch: Meta = {};
    // 붙인 글을 받지 못하는 에이전트면 빈 이름을 적어 "적용 안 됨"으로 보이게 한다.
    const on: On | null = names.length ? { names: can ? names : [], ...(can ? { about } : {}), at, ...(labelled ? { by: await giver(paseo, labels[PARENT]) } : {}) } : null;
    if (started) Object.assign(patch, { "ez.traits": ids, "ez.traits.new": null });
    else if (request.reason !== "create" && metadata["ez.traits.new"] === true) patch["ez.traits.new"] = null;
    if (fresh) patch[GUIDE] = now;
    if (on?.names.join() !== before?.names.join() || on?.about?.join() !== before?.about?.join() || on?.by !== before?.by || fresh && on) patch["ez.traits.on"] = on;
    if (Object.keys(patch).length) await settle(() => paseo.agents.ref(agentId).setMetadata(patch));
    if (now && fresh && parts.length) await settle(() => paseo.agents.ref(agentId).timeline.append({ type: "plugin", id: `guide-${now.sha}`, kind: "ez-guide", version: 1, data: { parts } }));
  }
}
/** 라벨을 붙인 쪽의 이름 */
async function giver(paseo: Paseo, id?: string) {
  const parent = id ? (await paseo.agents.ref(id).refresh().catch(() => null))?.agent : null, role = parent && roleOf(parent as any);
  return role && roleName[role] || "맡긴 쪽";
}
/** 새 대화는 아직 등록되기 전이라 "Agent not found"가 날 수 있어, 등록될 때까지 다시 해 본다. */
async function settle<T>(act: () => Promise<T>): Promise<T> {
  for (let left = 200; ; left--) try { return await act(); } catch (error) { if (!left || !/not found/i.test(String(error))) throw error; await new Promise(done => setTimeout(done, 50)); }
}
