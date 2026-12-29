export const orderAttribute = "data-ez-order";

// 마지막 이동 때 요소의 양옆에 있던 ID를 뒤에서 앞으로 적는다.
// 같은 요소를 다시 옮겨도, 그 뒤에 옮긴 다른 요소는 자기 기록으로 자리를 찾는다.
type Order = [turn: number, below: string[], above: string[], negative: boolean];
export function readOrder(value: string | null | undefined): Order | undefined {
  if (!value) return;
  try {
    const order = JSON.parse(value);
    const ids = (list: unknown): list is string[] => Array.isArray(list) && list.every(id => typeof id === "string" && id.length > 0 && id.length <= 80);
    if (Array.isArray(order) && order.length === 4 && Number.isSafeInteger(order[0]) && order[0] > 0 &&
        ids(order[1]) && ids(order[2]) && typeof order[3] === "boolean") return order as Order;
  } catch { /* 사용자가 직접 적은 속성을 읽지 못하면 CSS 순서로 그린다. */ }
}

// PNG의 브라우저에서도 같은 함수를 실행한다. 필요한 값은 모두 인자로 받는다.
export function stackOrder(root: Element, attribute: string, decode: typeof readOrder, overrides = new WeakMap<Element, string>()) {
  const elements = Array.from(root.querySelectorAll<HTMLElement | SVGElement>(":scope > [data-el]"));
  for (const el of elements) {
    const override = overrides.get(el);
    if (!override) continue;
    const style = el.getAttribute("style") ?? "", at = style.lastIndexOf(override);
    // CSSOM으로 인라인 스타일 전체를 다시 직렬화하면 편집 전 값이 달라질 수 있다.
    if (at >= 0) el.setAttribute("style", style.slice(0, at) + style.slice(at + override.length));
    overrides.delete(el);
  }
  const authored = elements.map((el, index) => {
    const z = Number(getComputedStyle(el).zIndex) || 0;
    return { el, index, baseZ: z, z, order: decode(el.getAttribute(attribute)), id: el.dataset.el! };
  }).sort((a, b) => a.z - b.z || a.index - b.index);
  const edited = authored.filter(one => one.order).sort((a, b) => a.order![0] - b.order![0] || a.index - b.index);
  if (!edited.length) return { layers: authored, turn: 0 };
  const layers = authored.filter(one => !one.order);
  for (const one of edited) {
    const [, below, above, negative] = one.order!;
    const positions = new Map(layers.map((layer, i) => [layer.id, i]));
    const previous = below.findLast(id => positions.has(id)), next = above.find(id => positions.has(id));
    let at = previous !== undefined ? positions.get(previous)! + 1 : next !== undefined ? positions.get(next)! : negative ? 0 : layers.length;
    const boundary = layers.findLastIndex(layer => layer.z < 0) + 1;
    at = negative ? Math.min(at, boundary) : Math.max(at, boundary);
    const neighbor = layers[at - 1] ?? layers[at];
    one.z = negative ? Math.min(-1, neighbor?.z ?? -1) : Math.max(0, neighbor?.z ?? 0);
    layers.splice(at, 0, one);
  }
  // 음수 층은 쪽 배경 아래인 CSS 규칙을 유지한다. 같은 층에서는 HTML 순서를 쓴다.
  const boundary = layers.findLastIndex(one => one.z < 0) + 1;
  for (const [group, negative] of [[layers.slice(0, boundary), true], [layers.slice(boundary), false]] as const) {
    const limit = negative ? -1 : 2147483647;
    let z = negative ? -2147483648 : 0;
    group.forEach((one, i) => {
      if (i && group[i - 1]!.index > one.index) z++;
      z = Math.max(z, Math.min(one.z, limit - (group.length - 1 - i)));
      if (z !== one.baseZ) {
        const override = ";/*ez-slide-order*/z-index:" + z + " !important;";
        overrides.set(one.el, override);
        one.el.setAttribute("style", (one.el.getAttribute("style") ?? "") + override);
      }
      one.z = z;
    });
  }
  return { layers, turn: edited.at(-1)!.order![0] };
}
