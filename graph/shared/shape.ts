// 그림의 모양: 노드와 선, 놓인 자리, 카드에 적는 말.
import { z } from "zod";
import type { WorkItem } from "./record";

/** folded: 완료 접기. 전에는 fold였고 기본이 켜짐이었다. 접으면 모델이 가려지므로 기본을 끄고, 열려 있던 탭에 남은 옛 값이 가리지 않게 이름을 바꿨다. */
export const viewSchema = z.object({ dim: z.boolean(), folded: z.boolean().default(false), horizontal: z.boolean().default(false) });
export type GraphView = z.infer<typeof viewSchema>;
export const defaultView: GraphView = { dim: false, folded: false, horizontal: false };

export type Status = "waiting" | "running" | "complete" | "failed" | "skipped";
/** 카드의 맨 아래 줄: 맡은 프로필의 이름과 아이콘, 색 이름 */
export interface Badge { name: string; icon?: string; color?: string }
export interface Node {
  id: string; /** lead 맨 위 대화 · work 맡긴 일 · judgment 확인 · userDecision 사용자가 답하는 자리 */ kind: "lead" | "work" | "judgment" | "userDecision";
  role: string; title: string; status: Status; /** 상태 낱말을 바꿔 적을 때 */ word?: string; /** 화면에 보이는 일 번호 */ number?: string; /** 지금 하는 것이나 알릴 것 한 줄 */ activity?: string;
  /** 실행 중이지만 아무도 일하지 않는다. 빛나지 않고 선도 움직이지 않는다 */ still?: boolean; /** 사용자가 봐야 하는 한 줄 */ warn?: boolean;
  choice?: string; model?: string; /** 맡은 대화 */ agentId?: string; /** 맡긴 대화와 그 목록의 줄 */ ownerId?: string; row?: WorkItem; /** 맡긴 대화의 노드 */ under?: string;
  began?: number; ended?: number; /** 그 대화의 타임라인에서 이 일을 하던 동안 */ slice?: [number, number];
  /** 완료 줄이면 이 줄로 접힌 노드 */ members?: string[];
  assignee?: string; before?: string[]; paper?: "plan" | "report";
  /** 화면에 적을 것. flow.ts가 채운다: 모델과 노력도, 프로필, 붙은 지침, 걸린 시간, 되돌아온 횟수 */
  meta?: string; badge?: Badge; traits?: { name: string; about?: string }[]; spent?: string; retry?: number;
}
export type EdgeKind = "forward" | "deliver" | "requestConfirm" | "confirmed" | "revise" | "spawned";
/** tentative: 아직 일어나지 않은 되돌림. on: 지금 일이 흐르는 선 */
export interface Edge { id: string; from: string; to: string; kind: EdgeKind; label?: string; tentative?: boolean; on?: boolean }
export interface Graph { nodes: Node[]; edges: Edge[] }

export interface Point { x: number; y: number }
export interface Size { width: number; height: number }
export type Box = Point & Size;
/** titleLines: 제목이 차지하는 줄 수 */
export type PlacedNode = Node & Box & { titleLines: number };
/** on: 지금 일이 흐른다. soft: 아직 시작하지 않은 일로 간다. tip: 화살표를 그리는 끝점. 선은 카드 밑까지 이어지므로 끝점과 다르다 */
export interface Line { id: string; points: Point[]; back: boolean; tentative?: boolean; on: boolean; soft: boolean; tip?: Point & { angle: number } }
/** solid: 선 위에 놓여 바탕을 칠한다 */
export interface Label { id: string; text: string; x: number; y: number; width: number; align: "left" | "right" | "center"; on: boolean; soft: boolean; solid: boolean }
/** 일이 흐르는 선을 따라가는 원. 함께 모이고 갈라지는 것은 한 벨트로 움직인다. wait: 멀리서 오는 원을 카드 밑에서 기다리는 길이 */
export interface Belt { id: string; total: number; dots: { points: Point[]; wait: number }[] }
export interface Plot extends Size { nodes: PlacedNode[]; lines: Line[]; labels: Label[]; belts: Belt[]; awaiting: string[] }

export const card = { width: 252, height: 76 } as const, rowHeight = 44, padding = 16;
export const finished = (node: Pick<Node, "status">) => node.status === "complete" || node.status === "skipped";
/** 실제로 일하고 있다. 빛나고, 들어오는 선이 움직인다 */
export const live = (node: Pick<Node, "status" | "still">) => node.status === "running" && !node.still;
export const spentOf = (node: Pick<Node, "began" | "ended">) => node.began && node.ended && node.ended > node.began ? node.ended - node.began : undefined;
export const lasted = (ms: number) => { const all = Math.round(ms / 1000), minutes = Math.floor(all / 60); return all < 60 ? `${all}s` : minutes < 60 ? `${minutes}m ${all % 60}s` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`; };
const capital = (word: string) => word.replace(/^\w/, letter => letter.toUpperCase());
export const modelName = (id: string) => /^gpt-/i.test(id) ? id.split("-").map((part, index) => index ? capital(part) : "GPT").join("-") : capital(id.replace(/^claude-/, "").replace(/-(\d+)-(\d+)$/, " $1.$2"));
/** "GPT-6.2-Sol · High" */
export const metaOf = (model?: string, effort?: string) => [model && modelName(model), effort && capital(effort)].filter(Boolean).join(" · ") || undefined;
/** 카드 안에서 따로 알려야 하는 한 줄. 잘 돌고 있거나 끝난 노드에는 없다 */
export const noteOf = (node: Node) => node.members ? undefined : node.choice ? `고른 답 · ${node.choice}` : node.status === "failed" || node.status === "running" || node.paper ? node.activity : undefined;
