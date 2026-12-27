// 대화에 붙는 카드 둘의 모양.
import { z } from "zod";
/** 문서. 원문은 대화의 기록(ez.docs)에 있고 카드는 번호만 갖는다. */
export const cardSchema = z.object({ doc: z.string() });
/** 받은 지침. 기록(ez.guide.*)에는 마지막 글만 남으므로 카드가 그때 붙은 전문을 갖는다. */
export const guideCardSchema = z.object({ name: z.string(), rev: z.number(), chars: z.number(), text: z.string() });
