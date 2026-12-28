// 특성 "변경 범위 준수". body의 ` 사이가 그대로 대화에 붙는다.
export default {
  id: "k-surgical",
  name: "변경 범위 준수",
  description: "요청에 닿는 줄만",
  about: "요청 관련 부분만 변경",
  body: `## 3. Surgical Changes

**Touch only what you must. Clean up only your own mess.**

When editing existing code:
- Don't "improve" adjacent code, comments, or formatting.
- Don't refactor things that aren't broken.
- Match existing style, even if you'd do it differently.
- If you notice unrelated dead code, mention it - don't delete it.

When your changes create orphans:
- Remove imports/variables/functions that YOUR changes made unused.
- Don't remove pre-existing dead code unless asked.

The test: Every changed line should trace directly to the user's request.`,
};
