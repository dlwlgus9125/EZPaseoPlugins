// 그림의 모양: 노드, 선, 카드의 크기, 선 이름.
import { z } from "zod";
import type { WorkItem } from "./record";

export const viewSchema = z.object({ dim: z.boolean(), fold: z.boolean(), horizontal: z.boolean().default(false) });
export type GraphView = z.infer<typeof viewSchema>;
export const defaultView: GraphView = { dim: false, fold: true, horizontal: false };

export type Status = "waiting" | "running" | "complete" | "failed" | "skipped";
export interface Todo { text: string; status: "pending" | "in_progress" | "completed" }
export interface Node {
  id: string; /** lead 맨 위 대화 · work 맡긴 일 · judgment 확인 · userDecision 사용자가 답하는 자리 */ kind: "lead" | "work" | "judgment" | "userDecision";
  role: string; title: string; status: Status; /** 상태 낱말을 바꿔 적을 때 */ word?: string; /** 화면에 보이는 일 번호 */ number?: string; /** 아래 한 줄 */ activity?: string;
  /** 실행 중이지만 아무도 일하지 않는다. 선이 움직이지 않는다 */ still?: boolean; /** 사용자가 봐야 하는 한 줄 */ warn?: boolean;
  choice?: string; todos?: Todo[]; model?: string; /** 맡은 대화 */ agentId?: string; /** 맡긴 대화와 그 목록의 줄 */ ownerId?: string; row?: WorkItem; /** 맡긴 대화의 노드 */ under?: string;
  /** 완료 접기에서 한 줄로 묶이는 이름 */ group: string; began?: number; ended?: number; /** 그 대화의 타임라인에서 이 일을 하던 동안 */ slice?: [number, number];
  /** 완료 줄이면 이 줄로 접힌 노드 */ members?: string[];
  assignee?: string; before?: string[]; retry?: number; blocked?: boolean; stageRow?: boolean; paper?: "plan" | "report";
}
export type EdgeKind = "forward" | "deliver" | "requestConfirm" | "confirmed" | "revise" | "spawned";
export interface Edge { id: string; from: string; to: string; kind: EdgeKind; condition?: string; label?: string; tentative?: boolean }
export interface Graph { nodes: Node[]; edges: Edge[] }

export interface Point { x: number; y: number }
export interface Size { width: number; height: number }
export type Box = Point & Size;
export type PlacedNode = Node & Box;
export type PlacedEdge = Edge & { points: Point[]; labelAt: Point; labelWidth: number; branch?: boolean };
export interface PlacedStage extends Box { id: string; title: string; status: Status; word?: string; spent?: number; folded: boolean; more?: number }
export interface Plot extends Size { nodes: PlacedNode[]; edges: PlacedEdge[]; stages?: PlacedStage[]; flowing?: string[]; awaiting?: string[] }

export const card = { width: 252, height: 116 } as const, rowHeight = 44, padding = 16;
export const edgeNames: Record<EdgeKind, string> = { forward: "맡김", deliver: "결과물 전달", requestConfirm: "승인 요청", confirmed: "승인", revise: "고칠 것", spawned: "띄움" };
export const edgeText = (edge: Pick<Edge, "kind" | "condition"> & { label?: string }) => edge.label ?? [edgeNames[edge.kind], edge.condition].filter(Boolean).join(" · ");
export const spentOf = (node: Pick<Node, "began" | "ended">) => node.began && node.ended && node.ended > node.began ? node.ended - node.began : undefined;
export const lasted = (ms: number) => { const all = Math.round(ms / 1000), minutes = Math.floor(all / 60); return all < 60 ? `${all}s` : minutes < 60 ? `${minutes}m ${all % 60}s` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`; };
export const modelName = (id: string) => id.replace(/^claude-/, "").replace(/-(\d+)-(\d+)$/, " $1.$2").replace(/^\w/, letter => letter.toUpperCase());
export const doneRowTime = (node: Pick<Node, "began" | "ended">, staged: boolean) => {
  const spent = spentOf(node);
  return spent ? lasted(spent) : staged ? undefined : "완료";
};
