import { z } from "zod";
/** 대화에 남는 "받은 지침" 카드. 붙은 글의 전문이 들어 있다. */
export const guideCard = z.object({ parts: z.array(z.object({ name: z.string(), rev: z.number(), text: z.string() })) });
export type GuideCard = z.output<typeof guideCard>;
