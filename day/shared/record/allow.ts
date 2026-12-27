// 복사본. 원본은 plugins/record/allow.ts. 고칠 때는 원본을 고치고 node plugins/sync.mjs
// 자기 플러그인의 도구를 부를 때마다 허락을 묻지 않게 한다. agent.create.before에서 쓴다. 대화의 기록과 자기 파일만 만지는 도구에만 쓴다.
type Grant = { kind: "mcp"; server: string; tool: string } | { kind: "tool"; name: string };
export function allow<C extends { toolPolicy?: { preapproved: Grant[] } }>(config: C, tools: readonly string[]): C {
  const now = config.toolPolicy?.preapproved ?? [], fresh = tools.filter(tool => !now.some(grant => grant.kind === "mcp" && grant.server === "paseo" && grant.tool === tool)).map(tool => ({ kind: "mcp" as const, server: "paseo", tool }));
  return { ...config, toolPolicy: { ...config.toolPolicy, preapproved: [...now, ...fresh] } };
}
