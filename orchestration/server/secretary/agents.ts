// 비서 쪽에서 대화 목록을 읽는 한 곳, 그리고 비서 대화를 여는 일.
import fs from "node:fs";
import { CHIEF_CHANNEL, openSecretary, readAgent, secretaryOf, worldOf, type Entry } from "../../shared/record";
import type { Paseo } from "../store";
import { knownChannelHidden } from "./channel-store";
import { secretaryFolder } from "./folder";

/** 한 쪽에 200개까지만 온다. 살아 있는 대화가 그보다 많아도 빠뜨리지 않게 끝까지 읽는다. */
export async function listAll(paseo: Paseo, first: object = {}, filter: { includeBackground?: boolean; includeArchived?: boolean; excludeSubagents?: boolean } = { includeBackground: true }): Promise<Entry[]> {
  const all: Entry[] = []; let cursor: string | undefined;
  do {
    const page: any = await paseo.agents.list({ filter, page: { limit: 200, ...(cursor ? { cursor } : {}) }, ...(cursor ? {} : first) } as any);
    all.push(...page.entries); cursor = page.pageInfo?.hasMore ? page.pageInfo.nextCursor ?? undefined : undefined;
  } while (cursor);
  return all;
}

/** 사이드바에는 대화가 아니라 워크스페이스의 이름이 보인다. 우리가 연 대화는 이름을 맞춰 둔다. 되지 않아도 여는 데는 지장이 없다. */
export const nameSpace = async (paseo: Paseo, id: string, title: string) => { const space = (await paseo.agents.ref(id).refresh())?.agent.workspaceId; if (space) await paseo.workspaces.ref(space).setTitle(title); };

/** 마지막 비서 대화를 이어서 연다. 새 대화를 눌러도 아직 아무 말도 하지 않은 대화가 있으면 그것을 쓴다. */
export async function seat(paseo: Paseo, fresh: boolean, channel = CHIEF_CHANNEL, problem?: string): Promise<string> {
  const entries = await listAll(paseo), last = secretaryOf(worldOf(entries), channel), folder = secretaryFolder();
  if (problem) {
    const hidden = knownChannelHidden(channel);
    if (hidden === true) throw new Error(problem);
    if (hidden === undefined && !last) {
      const archived = await listAll(paseo, {}, { includeArchived: true, includeBackground: false });
      const known = archived.map(readAgent).some(row => row.role === "secretary" &&
        row.channel === channel && !row.consultation && !row.parent);
      if (!known) throw new Error(problem);
    }
  }
  fs.mkdirSync(folder, { recursive: true });
  return openSecretary({ config: paseo.config, workspaces: paseo.workspaces, agents: { list: async () => ({ entries }), create: options => paseo.agents.create(options) } }, folder, fresh && !!last?.lastUserAt, channel);
}

const names = new Map<string, string>();
/** 비서 대화는 제목이 모두 "비서"라, 처음 하신 말씀으로 부른다. */
export async function nameOf(paseo: Paseo, agent: { id: string; title?: string | null }): Promise<string> {
  if (agent.title && agent.title !== "비서") return agent.title;
  const known = names.get(agent.id); if (known) return known;
  const page: any = await paseo.agents.ref(agent.id).timeline.refetch({ direction: "after", limit: 20 }), said: string | undefined = page.entries.find((row: any) => row.item.type === "user_message" && !/^ez-/.test(row.item.clientMessageId ?? ""))?.item.text;
  const name = said?.replace(/\s+/g, " ").trim(); if (!name) return "비서";
  const short = name.length > 40 ? name.slice(0, 40) + "…" : name; names.set(agent.id, short); return short;
}

/** 비서 대화들. 가장 최근에 말씀하신 것이 위다. */
export async function seats(paseo: Paseo, channel = CHIEF_CHANNEL) {
  const mine = (await listAll(paseo)).filter(entry => !entry.agent.background).map(readAgent).filter(agent => agent.role === "secretary" && agent.channel === channel && !agent.parent && !agent.archived), at = (agent: (typeof mine)[number]) => Math.max(agent.lastUserAt, agent.startedAt);
  return Promise.all(mine.sort((a, b) => at(b) - at(a)).map(async agent => ({ id: agent.id, name: await nameOf(paseo, agent), at: new Date(at(agent)).toISOString(), ...(agent.consultation ? { consultation: true as const } : {}) })));
}
