// 화면과 서버가 주고받는 것. dir는 그 워크스페이스의 폴더(useWorkspace의 directory)다.
import { defineRpc, defineSubscription } from "@getpaseo/plugin";
import { z } from "zod";
import { deckName, deckRowSchema, deckViewSchema, editSchema, noteSchema, slideId, targetSchema } from "./deck";

/** 탭이 받는 것. 워크스페이스에 탭은 하나이고(identity 없음) 단추를 누른 대화가 agentId가 된다. 열 이름은 그 대화의 목록에서 확인한다. */
export const panelParams = z.object({ agentId: z.string().optional(), name: z.string().optional() });

const place = z.object({ dir: z.string().min(1), name: deckName });
const ownedPlace = place.extend({ agentId: z.string().min(1) });
/** error가 null이 아니면 저장하지 않은 것이다. 화면은 그 글을 그대로 보이고, 적던 글은 버리지 않는다. rev는 이 일이 끝난 뒤의 판이다. */
const answer = z.object({ error: z.string().nullable(), rev: z.number() });

/** 이 대화에서 다룬 슬라이드 목록. last는 도구로 마지막에 다룬 슬라이드 이름이다. */
export const decksSubscription = defineSubscription({ name: "decks", input: z.object({ dir: z.string().min(1), agentId: z.string().min(1) }), event: z.object({ decks: z.array(deckRowSchema), last: deckName.nullable() }) });
/** 한 벌. 처음 한 번, 그 뒤로 바뀔 때마다 통째로. 폴더가 사라지면 view가 null. */
export const deckSubscription = defineSubscription({ name: "deck", input: ownedPlace, event: z.object({ view: deckViewSchema.nullable() }) });
/** 그림의 바이트. path는 쪽의 data-asset에 적힌 "assets/…" */
export const assetRpc = defineRpc({ name: "asset", input: ownedPlace.extend({ path: z.string() }), output: z.instanceof(Uint8Array) });
/** 플러그인이 싣는 글꼴(woff2). 앱을 켠 동안 한 번만 받는다. */
export const fontRpc = defineRpc({ name: "font", input: z.object({}), output: z.instanceof(Uint8Array) });

/** 한 번의 손짓에서 나온 고침을 함께 저장한다. 하나라도 before가 어긋나면 아무것도 저장하지 않는다. */
// 여러 요소의 위치나 삭제는 하나의 저장과 되돌리기로 처리한다.
const editBatch = z.array(editSchema).min(1).refine(edits => edits.length <= 200 ||
  (edits.every(edit => !edit.path.length && (edit.field === "left" || edit.field === "top" || edit.field === "removed")) &&
    new Set(edits.map(edit => JSON.stringify([edit.el, edit.field]))).size === edits.length));
export const editRpc = defineRpc({ name: "edit", input: ownedPlace.extend({ slide: slideId, edits: editBatch, nudgeId: z.string().max(60).optional() }), output: answer });
/** 바로 앞의 변경을 되돌린다. AI가 고친 것도 된다. baseRev는 화면이 보고 있던 판이고, 그 사이 바뀌었으면 되돌리지 않는다. 누를 때마다 한 판씩 더 뒤로 간다(rev는 그래도 커진다). slide는 되돌려진 쪽이고, 화면은 그 쪽으로 옮겨 보인다. */
export const undoRpc = defineRpc({ name: "undo", input: place.extend({ baseRev: z.number() }), output: answer.extend({ slide: slideId.nullable() }) });

/** 메모를 새로 적거나(id 없음) 아직 보내지 않은 메모의 글을 고친다. 저장되면 note가 늘 있다. "지금 요청"은 이것이 저장된 뒤 받은 id로 send를 부른다. */
export const noteRpc = defineRpc({ name: "note", input: place.extend({ id: z.string().optional(), slide: slideId, target: targetSchema.nullable(), spot: z.tuple([z.number(), z.number()]), about: z.string().max(200), text: z.string().min(1).max(4000) }), output: answer.extend({ note: noteSchema.nullable() }) });
/** 아직 보내지 않은 메모를 지운다. */
export const dropNoteRpc = defineRpc({ name: "note.drop", input: place.extend({ id: z.string() }), output: answer });
/** 메모들을 그 대화로 보낸다. 같은 메모 묶음은 두 번 보내도 한 번만 간다. 받아들여진 뒤에 sent로 적는다. 이미 보낸 메모는 건너뛴다. */
export const sendRpc = defineRpc({ name: "send", input: place.extend({ ids: z.array(z.string()).min(1).max(50), agentId: z.string() }), output: answer });
