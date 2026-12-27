// DOM을 만지는 것은 여기에만 둔다.
/** 마우스로 눌러 온 초점인가. 이때는 그림을 옮기지 않는다. 옮기면 누른 노드가 손끝에서 달아난다. */
export const byPointer = (event: unknown) => !!(event as { target?: { matches?(query: string): boolean } })?.target?.matches?.(":focus:not(:focus-visible)");
