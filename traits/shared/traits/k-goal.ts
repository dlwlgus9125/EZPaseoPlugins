// 특성 "완료 기준 검증". body의 ` 사이가 그대로 대화에 붙는다.
export default {
  id: "k-goal",
  name: "완료 기준 검증",
  description: "성공 기준 정하고 반복",
  about: "성공 기준 설정 후 충족까지 반복",
  body: `## 4. Goal-Driven Execution

**Define success criteria. Loop until verified.**

Transform tasks into verifiable goals:
- "Add validation" → "Write tests for invalid inputs, then make them pass"
- "Fix the bug" → "Write a test that reproduces it, then make it pass"
- "Refactor X" → "Ensure tests pass before and after"

Strong success criteria let you loop independently. Weak criteria ("make it work") require constant clarification.

---

**These guidelines are working if:** fewer unnecessary changes in diffs, fewer rewrites due to overcomplication, and clarifying questions come before implementation rather than after mistakes.`,
};
