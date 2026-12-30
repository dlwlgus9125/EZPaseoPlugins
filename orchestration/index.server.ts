import type { PluginServerContext } from "@getpaseo/plugin/server";
import { asking, reveal, storedDocs } from "./server/document";
import { assign, readWork, resumed, workOf } from "./server/progress";
import { guideOf, ID, plainGuide, roleOfPrompt, seatFor, type Seat } from "./server/roles";
import { secretary } from "./server/secretary";
import { readyDispatch } from "./server/secretary/dispatch";
import { worksTool } from "./server/secretary/works";
import { memoryListTool } from "./server/secretary/memory";
import { careListTool } from "./server/secretary/care-tool";
import { channelAt, readChannels } from "./server/secretary/channel-store";
import { guideCardId } from "./server/secretary/words";
import { change, readAgent, settle, type Paseo } from "./server/store";
import { documentTool, plainProgressTool, progressTool } from "./server/tools";
import { allow, channelOf, CONSULTATION, dispatchedPlanKey, type Guide } from "./shared/record";
import { roleEdits } from "./shared/role-edits";

/** 이 플러그인만 쓰는 칸. 대화에 마지막으로 보인 지침 카드 */
const CARD = `${ID}.card`;

import { registerHost } from "./server/kit/host-server";

export default function contribute(server: PluginServerContext) {
  registerHost(server);
  const note = (what: string) => (error: unknown) => console.error(`[${what}]`, error);

  const desk = secretary(server), edits = server.registerSettings(roleEdits);
  /** 고친 줄을 읽지 못하거나 1초 안에 오지 않으면 기본 글을 붙인다. 여기서 오래 기다리면 대화가 열리지 않는다. */
  const late = () => new Promise<never>((_, fail) => setTimeout(() => fail(new Error("1초 안에 읽지 못함")), 1000));
  const editsOf = async (role: Seat["role"]) => { try { const now = await Promise.race([edits.read(), late()]); if (now.status === "ready") return now.values[role]; note("고친 역할 글")(now.error); } catch (error) { note("고친 역할 글")(error); } return {}; };

  // 프로필 지침의 첫 줄에 적힌 역할을 기록으로 옮긴다. 업무 번호는 라벨을 볼 수 있는 여는 때에 정한다.
  // 여기서는 라벨이 보이지 않아 누가 역할을 가질지 모른다. 그래서 모든 새 대화에 기록 도구를 미리 허락한다.
  server.addHook("agent.create.before", async ({ request }) => {
    const role = roleOfPrompt(request.config.systemPrompt), given = allow(request.config, [progressTool, documentTool, ...desk.quiet].map(tool => tool.name)), config = (request.metadata?.["ez.role"] ?? role) === "secretary" ? desk.furnish(given) : given;
    return { ...request, config, ...(role && !request.metadata?.["ez.role"] ? { metadata: { ...request.metadata, "ez.role": role } } : {}) };
  });

  // 역할 글과 도구를 붙인다. 여기서 던지면 대화가 열리지 않으므로 실패하면 받은 그대로 둔다. 기록은 기다리지 않는다.
  server.addHook("agent.open.before", async ({ request }, { paseo }) => {
    try {
      const { agentId, metadata, labels, capabilities } = request, seat = seatFor(agentId, labels, metadata);
      if (request.reason === "refresh" && request.purpose !== "history") desk.channelSessions.opening(agentId);
      if (request.background || request.purpose === "history" || !capabilities.appendSystemPrompt) return;
      if (!seat) {
        if (labels["paseo.parent-agent-id"] || !capabilities.tools || capabilities.disabledTools.includes(progressTool.name) || request.tools.some(tool => tool.name === progressTool.name)) return; // 이름이 겹치면 대화가 열리지 않는다
        const guide = plainGuide();
        return { ...request, appendSystemPrompt: [...(request.appendSystemPrompt ?? []), guide.text], tools: [...request.tools, plainProgressTool(guide)] };
      }
      const lines = await editsOf(seat.role), channelId = channelOf(metadata);
      const channel = seat.role === "secretary" ? channelAt(readChannels(), channelId) : undefined;
      const guide = guideOf(seat, new Date(), lines, channel);
      if (seat.role === "secretary") desk.channelSessions.opened(agentId, channelId, channel, !!metadata[CONSULTATION]);
      if (seat.role === "secretary" && metadata[CONSULTATION]) {
        return {
          ...request,
          appendSystemPrompt: [...(request.appendSystemPrompt ?? []), guide.text, "이 대화는 업무 하나의 논의입니다. 직접 하신 말씀이 들어오면 반영해 고친 답을 쓰세요. 답과 직접 하신 말씀은 서버가 물은 대화에 돌려줍니다. 필요하면 ez_memory와 ez_care의 list로 기억과 챙기는 일을 읽으세요. 여기서는 업무를 맡기거나 승인·기억·챙기는 일·지침을 저장하지 않습니다."],
          tools: [...request.tools, memoryListTool, careListTool, worksTool],
        };
      }
      void keep(paseo, agentId, metadata, seat, guide).catch(note("받은 글 적기"));
      const approved = metadata[dispatchedPlanKey] ? ["서버에서 승인받은 계획서로 열린 업무입니다. 첫 글의 계획과 허락 범위 안에서 바로 시작하세요."] : [];
      return { ...request, appendSystemPrompt: [...(request.appendSystemPrompt ?? []), guide.text, ...approved], tools: [...request.tools, progressTool, ...(seat.role === "worker" ? [] : [documentTool]), ...(seat.role === "secretary" ? desk.tools : [])] };
    } catch (error) { note("글 붙이기")(error); }
  });

  /** 역할, 번호, 붙은 글을 기록에 적고 카드로도 보인다. 보인 카드를 CARD에 적고, 같은 글이면 다시 붙이지 않는다. 비서의 카드는 다음 말씀 전까지 같은 번호를 써서 그 자리에서 바뀐다. */
  async function keep(paseo: Paseo, id: string, metadata: Record<string, unknown>, seat: Seat, guide: Guide) {
    const patch: Record<string, any> = {}, shown = metadata[CARD] === guide.sha; if (!shown) cards.set(id, guide);
    if (metadata["ez.role"] !== seat.role) patch["ez.role"] = seat.role;
    if (metadata["ez.run"] !== seat.run) patch["ez.run"] = seat.run;
    if ((metadata[`ez.guide.${ID}`] as Guide | undefined)?.sha !== guide.sha) patch[`ez.guide.${ID}`] = guide;
    if (Object.keys(patch).length) await settle(() => paseo.agents.ref(id).setMetadata(patch)); if (shown) return;
    await new Promise(done => setTimeout(done, 1000)); if ((await readAgent(paseo, id))?.status === "idle") await showGuide(paseo, id);
  }
  // 답변 도중에 붙은 카드는 답변이 끝나면 접힌 줄 안으로 들어가 보이지 않는다. 대화는 보통 첫 글과 함께 열리므로, 쉬는 대화에는 바로, 답하는 대화에는 그 답변이 끝난 뒤에 붙인다.
  const cards = new Map<string, Guide>();
  async function showGuide(paseo: Paseo, id: string) {
    const guide = cards.get(id); if (!guide) return; cards.delete(id); const { name, rev, chars, text, sha } = guide, ref = paseo.agents.ref(id);
    await (async () => ref.timeline.append({ type: "plugin", id: guide.id === "secretary" ? await guideCardId(ref) : `guide-${sha}`, kind: "ez-guide", version: 1, data: { name, rev, chars, text } }))().then(() => paseo.agents.ref(id).setMetadata({ [CARD]: sha })).catch(note("지침 카드"));
  }

  // 라벨을 달고 만들어진 자식은 부모의 목록에 저절로 적힌다.
  server.addHook("agent.create.after", async ({ agent }, { paseo }) => {
    if (!agent.parentAgentId || agent.background) return;
    try {
      const child = await readAgent(paseo, agent.id), item = child?.labels?.["ez.item"]; if (!item) return;
      await change(paseo, agent.parentAgentId, (meta, parent) => {
        const seat = seatFor(parent.id, parent.labels ?? {}, meta), at = new Date().toISOString();
        const work = seat ? resumed(workOf(meta["ez.work"], seat.run, seat.item, at), asking(parent, meta)) : readWork(meta["ez.work"]);
        if (!work || !seat && !work.items.some(row => row.item === item)) return { out: null };
        return { patch: { "ez.work": assign(work, { item, agentId: agent.id, title: agent.title }, at) }, out: null };
      });
    } catch (error) { note("맡긴 일 적기")(error); }
  });

  // 답변이 끝나야 문서가 보인다. 답변 도중에 낸 카드는 화면에서 접힌다. 끊긴 답변에서 낸 문서는 다음 답변 끝에 보인다.
  // 카드를 먼저 붙이고 보인 때를 적는다. 그 사이에 꺼져도 다음 답변 끝에 같은 번호의 카드로 다시 한다. 카드를 붙이지 못했어도 보인 것으로 적는다. 그래야 기록을 읽는 다른 화면에서 답할 수 있다.
  // 답변하는 동안 줄 서 있던 글은 문서를 보기 전에 쓴 것이라 답이 아니다. 그 글이 먼저 나가도록 잠깐 뒤에 보인 때를 적는다.
  server.addHook("agent.turn.after", async ({ agent, outcome }, { paseo }) => {
    await showGuide(paseo, agent.id);
    const hidden = storedDocs(agent.metadata["ez.docs"]).filter(doc => !doc.shown); if (!hidden.length) return;
    const shown: string[] = [], proposals: string[] = [];
    for (const doc of hidden) {
      const dispatch = doc.kind === "plan" && doc.dispatch;
      if (dispatch && outcome.kind !== "completed") continue;
      try {
        await paseo.agents.ref(agent.id).timeline.append({ type: "plugin", id: doc.id, kind: "ez-document", version: 1, data: { doc: doc.id } });
        if (dispatch) proposals.push(doc.id);
      } catch (error) { note("문서 카드")(error); if (dispatch) continue; }
      shown.push(doc.id);
    }
    if (!shown.length) return;
    await new Promise(done => setTimeout(done, 400));
    await change(paseo, agent.id, meta => ({ patch: { "ez.docs": reveal(storedDocs(meta["ez.docs"]), new Date().toISOString(), shown) }, out: null }));
    await readyDispatch(paseo, agent.id, proposals).catch(note("계획서 게시"));
  });
  return desk.close;
}
