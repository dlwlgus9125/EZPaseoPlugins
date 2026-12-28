// 프로필의 아이콘과 색. 이름은 설정에 저장된 그대로이고, 색은 앱이 프로필에 쓰는 것과 같다.
import { usePaseo } from "@getpaseo/plugin/client";
import { useEffect, useState } from "react";
import { PixelRatio, Platform } from "react-native";
import type { Profile } from "../shared/flow";
import { font } from "../shared/lines";
import type { Badge } from "../shared/shape";
import type { Theme } from "./kit/parts";
import { isDarkSurface } from "./kit/style";

if (Platform.OS !== "web") font.hangul = 0.94 * Math.max(1, PixelRatio.getFontScale());

const icons: Record<string, string> = {
  code: "Code", terminal: "Terminal", bug: "Bug", wrench: "Wrench", hammer: "Hammer", flask: "FlaskConical", testTube: "TestTube", microscope: "Microscope", search: "Search", eye: "Eye", palette: "Palette", feather: "Feather", pencil: "Pencil", fileText: "FileText", book: "BookOpen",
  rocket: "Rocket", package: "Package", boxes: "Boxes", server: "Server", database: "Database", cpu: "Cpu", cloud: "Cloud", globe: "Globe", gitBranch: "GitBranch", layers: "Layers", compass: "Compass", brain: "Brain", sparkles: "Sparkles", shield: "Shield", user: "UserRound",
};
/** 밝은 화면, 어두운 화면 */
const colors: Record<string, readonly [string, string]> = {
  violet: ["#6d49b5", "#a392d5"], sky: ["#3d6985", "#6aa6ce"], emerald: ["#3e6e5d", "#6cae96"], orange: ["#845838", "#cc8f64"], pink: ["#974168", "#d87da3"], indigo: ["#5251c2", "#9299d5"], teal: ["#3e6d6c", "#6cacab"], red: ["#9c4243", "#d88381"], amber: ["#716239", "#b29d64"], blue: ["#39649e", "#7ba1d5"],
};
/** 이름으로만 적힌 담당이나 지워진 프로필은 아이콘이 없다. */
export const iconOf = (badge: Badge) => badge.icon ? icons[badge.icon] ?? "Star" : undefined;
export const colorOf = (badge: Badge, c: Theme["colors"]) => colors[badge.color ?? ""]?.[isDarkSurface(c.surface0) ? 1 : 0] ?? c.foregroundMuted;

/** 설정의 프로필. 읽지 못하면 이름만 보인다. */
export function useProfiles(): readonly Profile[] {
  const paseo = usePaseo(), [profiles, setProfiles] = useState<readonly Profile[]>([]);
  useEffect(() => { let alive = true; paseo.config.get().then(({ config }) => { if (alive) setProfiles((config?.agentProfiles ?? []) as Profile[]); }, error => console.warn("프로필", error)); return () => { alive = false; }; }, [paseo]);
  return profiles;
}
