import { defineAgentTool, type AgentToolContext } from "@getpaseo/plugin/server";
import { z } from "zod";
import { deckName, deckSchema, slideId } from "../shared/deck";
import { message, workspace } from "./files";
import { guide } from "./guide";
import { bookPath, dataFolder } from "./journal";
import { capture } from "./png";
import type { Store } from "./store";

export type Paseo = AgentToolContext["paseo"];
export async function directory(paseo: Paseo, agent: { workspaceId?: string | null; cwd: string }) {
  if (!agent.workspaceId) return agent.cwd;
  const space = await paseo.workspaces.ref(agent.workspaceId).refresh();
  if (!space?.workspaceDirectory) throw new Error("워크스페이스 폴더를 찾을 수 없습니다.");
  return space.workspaceDirectory;
}

async function ownersOf(paseo: Paseo, agent: AgentToolContext["agent"]): Promise<[string, ...string[]]> {
  const ids = new Set<string>();
  let parent = agent.parentAgentId;
  while (parent && parent !== agent.id && !ids.has(parent)) {
    ids.add(parent);
    try { parent = (await paseo.agents.ref(parent).refresh())?.agent.labels?.["paseo.parent-agent-id"] ?? null; }
    catch { break; }
  }
  return [agent.id, ...ids];
}

const edge = z.number().int().min(200).max(4000);
// 도구의 JSON Schema로 보낼 때 정규식의 Unicode 플래그는 전달되지 않는다.
const nameInput = z.string().min(1).max(60);
const fail = (error: unknown) => ({ text: message(error), isError: true });
const output = (data: unknown) => JSON.stringify(data, null, 2);

export function slideTools(store: Store) {
  return [
    defineAgentTool({
      name: "ez_slide_start", title: "슬라이드 시작",
      description: "슬라이드나 화면 시안을 만들어 달라고 하면 먼저 부른다. 파일 자리와 작성 규칙을 돌려준다.",
      input: z.object({ name: nameInput, title: z.string().min(1).max(200), width: edge.optional(), height: edge.optional() }),
      async execute({ name, title, width = 1280, height = 720 }, { agent, paseo }) {
        try {
          deckName.parse(name);
          const dir = await directory(paseo, agent), deck = deckSchema.parse({ v: 1, title, size: [width, height], slides: [] });
          const { made } = store.start(dir, name, deck, await ownersOf(paseo, agent));
          if (!made && !store.owns(dir, agent.id, name)) {
            return fail("이미 있는 슬라이드 이름입니다. 이어서 하려면 ez_slide_read에 이 이름을 지정해 읽어 주세요. 새로 만들려면 다른 이름을 써 주세요.");
          }
          const current = store.read(dir, name);
          return { text: guide + "\n\n" + output({ created: made, folder: current.root, title: current.view?.title,
            size: current.view?.size, slides: current.pages.map(page => page.id), problems: current.problems }) };
        } catch (error) { return fail(error); }
      },
    }),
    defineAgentTool({
      name: "ez_slide_read", title: "슬라이드 읽기",
      description: "이름이 없으면 폴더의 슬라이드 전체 목록을 돌려준다. 다른 대화의 슬라이드를 이어서 할 때는 파일을 직접 고치기 전에 이름을 지정해 이 도구로 읽는다. 이때부터 그 대화에도 슬라이드가 보인다. 쪽을 지정하면 PNG 경로도 돌려준다. keptNotes는 사용자가 모아 두고 아직 보내지 않은 메모라, 대화에서 하라고 하기 전에는 고치지도 끝내지도 않는다.",
      input: z.object({ name: nameInput.optional(), slide: slideId.optional() }),
      async execute({ name, slide }, { agent, paseo, signal }) {
        try {
          const dir = workspace(await directory(paseo, agent));
          if (!name) {
            if (slide) return fail("쪽을 읽으려면 슬라이드 이름도 적어 주세요.");
            return { text: output(store.list(dir).decks) };
          }
          deckName.parse(name);
          const { root, view, pages, changes, problems } = store.read(dir, name);
          store.mark(dir, await ownersOf(paseo, agent), name);
          let png: string | undefined;
          if (slide && view) {
            try { png = await capture(view, slide, root, bookPath(dataFolder(), dir, name), signal); }
            catch (error) { problems.push(message(error)); }
          }
          return { text: output({ folder: root, title: view?.title, size: view?.size, pages, notes: view?.notes.filter(note => note.state === "sent"), keptNotes: view?.notes.filter(note => note.state === "kept"),
            "유지할 것": changes, problems, png }) };
        } catch (error) { return fail(error); }
      },
    }),
    defineAgentTool({
      name: "ez_slide_done", title: "슬라이드 메모 끝내기",
      description: "메모에 따라 고친 뒤 메모마다 한 줄 답을 남긴다.",
      input: z.object({ name: nameInput, note: z.string().min(1), said: z.string().trim().min(1).max(500).regex(/^[^\r\n]+$/) }),
      async execute({ name, note, said }, { agent, paseo }) {
        try {
          deckName.parse(name);
          const dir = await directory(paseo, agent), result = store.done(dir, name, note, said);
          store.mark(dir, await ownersOf(paseo, agent), name);
          return { text: output(result) };
        } catch (error) { return fail(error); }
      },
    }),
  ];
}
