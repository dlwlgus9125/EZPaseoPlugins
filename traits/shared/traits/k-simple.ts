// 특성 "간결성". body의 ` 사이가 그대로 대화에 붙는다.
export default {
  id: "k-simple",
  name: "간결성",
  description: "요청 밖 기능·추상화 금지",
  about: "요청 외 기능·추상화 금지",
  body: `## 2. Simplicity First

**Minimum code that solves the problem. Nothing speculative.**

- No features beyond what was asked.
- No abstractions for single-use code.
- No "flexibility" or "configurability" that wasn't requested.
- No error handling for impossible scenarios.
- If you write 200 lines and it could be 50, rewrite it.

Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.`,
};
