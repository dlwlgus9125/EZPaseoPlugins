// 노드 상세가 읽는 것: 이 업무의 대화들과 열린 탭.
import { createContext, useContext } from "react";
import type { World } from "../shared/record";

export type DetailTab = "given" | "did" | "kept";
export const GraphContext = createContext<{ world: World; tab: DetailTab; setTab(tab: DetailTab): void } | null>(null);
export const useGraph = () => useContext(GraphContext)!;
