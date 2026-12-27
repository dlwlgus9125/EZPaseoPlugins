// 비서 링의 고정 팔레트. 승인 시안 docs/ux/mockups/fluid-ring의 색을 옮겼다.
// 색을 직접 적는 곳은 이 파일 하나다. 링 밖의 색은 theme.colors를 쓴다.

/** 링의 색 무리. 평소는 청록, 점검 필요는 주황, 막힘은 빨강, 허브 꺼짐·연결 중·조회 전용은 회색이다. */
export type RingTone = "calm" | "warn" | "danger" | "off";
export interface RingPalette {
  /** 평소의 가운데 그림. */
  accent: string;
  /** 점검 필요와 작은 링의 확인 필요. 긴급 태그와 같은 무리다. */
  warning: string;
  /** 막힘만(빨강, 결정 24). */
  danger: string;
  /** 허브 꺼짐·연결 중·조회 전용의 회색. */
  muted: string;
  /** 가운데 글자. */
  text: string;
  textMuted: string;
  /** 물결 띠. mid 바탕색, hot 겹쳐 밝아진 자리, deep 가운데 바닥. 확인할 것의 구간은 warn을 쓴다. */
  fluid: Readonly<Record< RingTone, { mid: string; hot: string; deep: string } >>;
  /** 겹친 물결 선의 색 셋. 확인할 것의 방울은 warn의 a를 쓴다. */
  wave: Readonly<Record< RingTone, { a: string; b: string; c: string } >>;
}

export const RING_PALETTE: Readonly<Record< "dark" | "light", RingPalette >> = {
  dark: {
    accent: "#7FF3EA", warning: "#F2B24C", danger: "#FF7D6E", muted: "#8EA9B8", text: "#DCEFF7", textMuted: "#8EA9B8",
    fluid: {
      calm: { mid: "#1F9EA3", hot: "#9EFFF5", deep: "#00333B" },
      warn: { mid: "#FAA838", hot: "#FFE69E", deep: "#3B2608" },
      danger: { mid: "#E65445", hot: "#FFBDAD", deep: "#400D0D" },
      off: { mid: "#617580", hot: "#B3C7D1", deep: "#171F21" },
    },
    wave: {
      calm: { a: "#7FF3EA", b: "#1E9EA3", c: "#2F7FD0" },
      warn: { a: "#F9A938", b: "#A86A14", c: "#A86A14" },
      danger: { a: "#EE6A5C", b: "#8E2F28", c: "#8E2F28" },
      off: { a: "#9FB2BC", b: "#5C707B", c: "#5C707B" },
    },
  },
  light: {
    accent: "#04606C", warning: "#8A5A00", danger: "#B53A2E", muted: "#4B6273", text: "#0B1F2E", textMuted: "#4B6273",
    fluid: {
      calm: { mid: "#057585", hot: "#00455C", deep: "#8CD6DB" },
      warn: { mid: "#C26E00", hot: "#8A4A00", deep: "#F5DDA8" },
      danger: { mid: "#C23D30", hot: "#8C1F1A", deep: "#ED9E94" },
      off: { mid: "#73858F", hot: "#4D5E6B", deep: "#D6DEE3" },
    },
    wave: {
      calm: { a: "#04606C", b: "#2C9AA3", c: "#2B6FB8" },
      warn: { a: "#B96C00", b: "#DDA24A", c: "#DDA24A" },
      danger: { a: "#B53A2E", b: "#DE8F86", c: "#DE8F86" },
      off: { a: "#5B6E79", b: "#A3B1BA", c: "#A3B1BA" },
    },
  },
};
