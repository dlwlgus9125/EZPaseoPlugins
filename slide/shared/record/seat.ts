// 복사본. 원본은 plugins/record/seat.ts. 고칠 때는 원본을 고치고 node plugins/sync.mjs
// 역할을 맡을 대화를 어떤 모델로 여는가, 그리고 비서 대화 하나를 찾거나 여는 법. 비서 대화를 여는 화면이 여럿이어도 규칙은 하나다.
import { markedRole, roleMark, type Role } from "./shape";
import { CHIEF_CHANNEL, secretaryOf, worldOf, type Entry } from "./world";

export interface Profile { id: string; name: string; provider: string; model?: string; modeId?: string; thinkingOptionId?: string; options?: Record<string, unknown>; systemPrompt?: string }
export interface Config { provider: string; modeId?: string; thinkingOptionId?: string; options?: Record<string, any>; systemPrompt?: string }
type Like = { provider: string; model?: string | null; currentModeId?: string | null; thinkingOptionId?: string | null } | undefined;
const join = (provider: string, model?: string | null) => model && !provider.includes("/") ? `${provider}/${model}` : provider;
/** 역할 표시가 든 프로필 → (비서는 지난 비서 대화) → 팀장 프로필 → 넘긴 대화와 같은 모델. 아무것도 없으면 null. */
export function configFor(role: Role, profiles: readonly Profile[], like?: Like): Config | null {
  const marked = (want: Role) => profiles.find(profile => markedRole(profile.systemPrompt) === want), own = marked(role), lead = marked("lead");
  const from = (profile: Profile): Config => ({ provider: join(profile.provider, profile.model), ...(profile.modeId ? { modeId: profile.modeId } : {}), ...(profile.thinkingOptionId ? { thinkingOptionId: profile.thinkingOptionId } : {}), ...(profile.options ? { options: profile.options } : {}), systemPrompt: profile === own ? profile.systemPrompt! : roleMark(role) });
  const same = like && { provider: join(like.provider, like.model), ...(like.currentModeId ? { modeId: like.currentModeId } : {}), ...(like.thinkingOptionId ? { thinkingOptionId: like.thinkingOptionId } : {}), systemPrompt: roleMark(role) };
  return own ? from(own) : role === "secretary" && same ? same : lead ? from(lead) : same ?? null;
}

interface Paseo {
  workspaces: {
    create(options: { source: { kind: "directory"; path: string }; title: string; background: true }): Promise<{ id: string }>;
    archive(id: string): Promise<{ archivedAt: string | null; error: string | null }>;
  };
  config: { get(): Promise<any> };
  agents: { list(options?: any): Promise<any>; create(options: any): Promise<{ id: string }> };
}
const opening = new Map<string, Promise<string>>();
/** 마지막 비서 대화를 이어서 연다. 없거나 fresh면 새로 만든다. 폴더(cwd)는 부르는 쪽이 미리 만든다. 연달아 눌러도 하나만 만든다. */
export function openSecretary(paseo: Paseo, cwd: string, fresh = false, channel = CHIEF_CHANNEL): Promise<string> {
  const pending = opening.get(channel); if (pending) return pending;
  const next = (async () => {
    // 최근에 쓴 차례로 온다. 비서 대화를 찾으면 거기서 멈춘다.
    const entries: (Entry & { agent: { currentModeId?: string | null } })[] = []; let cursor: string | undefined;
    do { const page = await paseo.agents.list({ filter: { includeBackground: true }, page: { limit: 200, ...(cursor ? { cursor } : {}) } }); entries.push(...page.entries); cursor = page.pageInfo?.hasMore ? page.pageInfo.nextCursor : undefined; } while (cursor && !secretaryOf(worldOf(entries), channel));
    const world = worldOf(entries), last = secretaryOf(world, channel); if (last && !fresh) return last.id;
    const recent = entries.filter(entry => !entry.agent.background).sort((a, b) => Date.parse(b.agent.updatedAt) - Date.parse(a.agent.updatedAt))[0]?.agent, before = entries.find(entry => entry.agent.id === (last ?? secretaryOf(world))?.id)?.agent;
    const { config } = await paseo.config.get(), profiles: Profile[] = config?.agentProfiles ?? [], made = configFor("secretary", profiles, before) ?? configFor("secretary", [], recent); if (!made) throw new Error("비서로 쓸 모델이 없습니다. 프로필 지침의 첫 줄에 [ez.role: secretary]를 적어 주세요.");
    const workspace = await paseo.workspaces.create({ source: { kind: "directory", path: cwd }, title: "비서", background: true });
    try {
      return (await paseo.agents.create({ cwd, workspaceId: workspace.id, background: false, title: "비서", config: made, metadata: { "ez.role": "secretary", "ez.channel": channel } })).id;
    } catch (error) {
      try {
        const archived = await paseo.workspaces.archive(workspace.id);
        if (!archived.archivedAt) console.warn("빈 비서 자리 보관", archived.error ?? workspace.id);
      }
      catch (problem) { console.warn("빈 비서 자리 보관", problem); }
      throw error;
    }
  })().finally(() => opening.delete(channel));
  opening.set(channel, next);
  return next;
}
