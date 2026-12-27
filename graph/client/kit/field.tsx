// 복사본. 원본은 plugins/kit/field.tsx. 고칠 때는 원본을 고치고 node plugins/sync.mjs
// 글 적는 칸. 적은 글을 글자마다 칸에 되돌려 쓰면(value) 휴대폰에서 한글이 조합되지 않고 "ㅇㅜㅇㅠ"로 들어간다.
// 그래서 칸에는 처음 글만 주고, 적은 것이 아닌 까닭(단추로 고른 날짜 등)으로 글이 바뀌었을 때만 칸을 새로 그린다.
import { useRef } from "react";
import type { TextInputProps } from "react-native";
import { TextInput } from "@getpaseo/plugin/client/ui";

export function Field({ value, onChangeText, ...rest }: Omit<TextInputProps, "value" | "defaultValue" | "onChangeText"> & { value: string; onChangeText(text: string): void }) {
  /** 화면이 마지막으로 받은 글과, 그 뒤에 적어 아직 돌아오지 않은 글들 */
  const typed = useRef([value]), first = useRef(value), round = useRef(0), at = typed.current.lastIndexOf(value);
  if (at < 0) { typed.current = [value]; first.current = value; round.current++; } else if (at > 0) typed.current = typed.current.slice(at);
  return <TextInput {...rest} key={round.current} defaultValue={first.current} onChangeText={text => { typed.current.push(text); onChangeText(text); }} />;
}
