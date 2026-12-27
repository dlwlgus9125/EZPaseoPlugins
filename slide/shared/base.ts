// 화면과 PNG가 똑같이 쓰는 바탕. 둘 다 shadow DOM 안에 이 글, 그 벌의 theme, 쪽의 차례로 넣는다.
/** 플러그인이 싣는 글꼴의 이름. @font-face는 shadow DOM 안에서 듣지 않으므로 문서에 건다. */
export const FONT = "Pretendard";
export const baseCss = `:host{all:initial;display:block}
section[data-slide]{position:relative;overflow:hidden;box-sizing:border-box;margin:0;background:#fff;color:#111;font-family:${FONT},"Malgun Gothic","Noto Sans KR",sans-serif;font-size:16px;line-height:1.5;word-break:keep-all;overflow-wrap:break-word;-webkit-text-size-adjust:none;text-size-adjust:none}
section[data-slide] *{box-sizing:border-box}
section[data-slide]>[data-el]{position:absolute;margin:0}
img,svg{display:block;max-width:100%}`;
