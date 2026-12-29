// 슬라이드 한 벌의 모양. 파일은 <작업 폴더>/slides/<이름>/ 에 있고, 파일이 원본이다.
import { z } from "zod";
import { readOrder } from "./order";

export const ROOT = "slides";
/** 폴더 이름. 한글이 되고, 경로를 벗어나는 글자는 안 된다. */
export const deckName = z.string().regex(/^[\p{L}\p{N}][\p{L}\p{N} _-]{0,59}$/u);
export const slideId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/);

/** deck.json */
export const deckSchema = z.object({ v: z.literal(1), title: z.string().min(1).max(200), size: z.tuple([z.number().int().min(200).max(4000), z.number().int().min(200).max(4000)]), slides: z.array(slideId).max(200).refine(ids => new Set(ids).size === ids.length, "쪽 이름이 겹칩니다") });
export type Deck = z.output<typeof deckSchema>;

/** 쪽 안의 한 자리. el은 맨 위 요소의 data-el, path는 그 요소에서 children(요소만)의 0부터 센 차례로 내려간 길이다. 비면 그 요소 자신이다. */
export const targetSchema = z.object({ el: z.string().min(1).max(80), path: z.array(z.number().int().min(0)).max(20).default([]) });
export type Target = z.output<typeof targetSchema>;

export const orderValue = z.string().refine(value => readOrder(value) !== undefined);

const px = z.number().finite(), at = <F extends string, V extends z.ZodType>(field: z.ZodLiteral<F> | z.ZodEnum<{ [K in F]: K }>, value: V) => targetSchema.extend({ field, before: value, after: value });
/**
 * 사용자가 화면에서 고친 것 하나.
 * before는 화면이 보고 있던 값이다. 파일의 값이 이와 다르면 덮지 않고 돌려보낸다.
 * - left·top·width·height·fontSize: 인라인 style의 px 숫자. 적혀 있지 않으면 null. 화면이 소수 한 자리로 맞추고, 서버는 0.05 안이면 같다고 본다. fontSize의 before도 계산된 크기가 아니라 적힌 값이다.
 * - color: 인라인 style에 적힌 글자 그대로(style.ts의 readStyle). 적혀 있지 않으면 null. after는 #rrggbb나 var(--이름).
 * - text: 그 자리의 innerHTML. 서버는 파일의 그 자리를 parse5로 읽고 다시 적은 글과 견준다(브라우저의 innerHTML과 같은 규칙).
 *   글과 b·i·strong·em·span·br만 든 자리에만 쓴다.
 * - removed: 그 요소를 지운다. 늘 before false, after true.
 * left·top·width·height·removed는 맨 위 요소에만 쓴다(path가 빈다).
 */
export const editSchema = z.union([
  at(z.enum(["left", "top", "width", "height", "fontSize"]), px.nullable()),
  at(z.literal("color"), z.string().max(80).nullable()),
  at(z.literal("order"), orderValue.nullable()),
  at(z.literal("text"), z.string().max(20000)),
  targetSchema.extend({ field: z.literal("removed"), before: z.literal(false), after: z.literal(true) }),
]);
export type Edit = z.output<typeof editSchema>;

/** 메모. kept 모아 둠 → sent 보냄 → done 끝남. 파일이 아니라 <Paseo 홈>/plugin-data/ez-slide/에 둔다. AI가 폴더를 다시 만들어도 남는다. */
export const noteSchema = z.object({
  /** no는 화면에 보이는 번호. 서버가 매기고, 지운 번호는 다시 쓰지 않는다. */
  id: z.string(), no: z.number().int(), slide: slideId, target: targetSchema.nullable(),
  /** 누른 자리. 슬라이드의 왼쪽 위에서 잰 px. 요소를 고른 메모는 맨 위 요소(target.el)의 왼쪽 위에서 잰다. */
  spot: z.tuple([z.number(), z.number()]),
  /** 적을 때 그 자리에 있던 글. 요소가 바뀌거나 사라져도 무엇을 두고 한 말인지 남는다. */
  about: z.string().max(200), text: z.string().min(1).max(4000),
  state: z.enum(["kept", "sent", "done"]), at: z.string(), sentAt: z.string().optional(), doneAt: z.string().optional(), reply: z.string().max(500).optional(),
});
export type Note = z.output<typeof noteSchema>;

/** 화면이 그리는 한 쪽. html은 검사를 지난 것이고 그림 주소는 data-asset으로 바뀌어 있다. 검사에 걸리면 html은 null이고 까닭이 problems에 있다. */
export const slideViewSchema = z.object({ id: slideId, html: z.string().nullable(), problems: z.array(z.string()) });
export type SlideView = z.output<typeof slideViewSchema>;

/**
 * 화면이 그리는 한 벌. rev는 한 벌마다 늘 커지고 Paseo를 다시 켜도 작아지지 않는다. 늦게 온 옛 것을 버리고, 저장의 답에 온 rev 이상이 오면 내 고침이 든 것으로 본다.
 * theme는 shadow DOM 안에 그대로 넣을 글이다(서버가 :root를 :host로 바꾼다). base.ts의 글을 그 앞에 넣는다.
 */
export const deckViewSchema = z.object({
  rev: z.number(), name: deckName, title: z.string(), size: z.tuple([z.number(), z.number()]), theme: z.string(), slides: z.array(slideViewSchema), notes: z.array(noteSchema),
  /** 쪽이 아닌 파일의 잘못(deck.json, theme.css) */
  problems: z.array(z.string()), canUndo: z.boolean(),
  /** 열쇠는 쪽의 data-asset과 같은 "assets/…". 그림의 지금 판. 같은 이름의 그림이 바뀌면 값이 바뀐다. 없는 그림은 null. */
  assets: z.record(z.string(), z.string().nullable()),
});
export type DeckView = z.output<typeof deckViewSchema>;

export const deckRowSchema = z.object({ name: deckName, title: z.string(), slides: z.number(), at: z.string() });
export type DeckRow = z.output<typeof deckRowSchema>;
