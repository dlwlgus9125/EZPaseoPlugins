// 설정 화면: 아침 브리핑을 받는 시각 하나. 받지 않음도 여기서 고른다.
import { useCallback, useState } from "react";
import { useRpc, useSubscription, type PluginSurfaceProps } from "@getpaseo/plugin/client";
import { SettingsCard, SettingsSection, SettingsSelect } from "@getpaseo/plugin/client/ui";
import { daySubscription, settingRpc, type Day } from "../shared/rpc";
import { clockLabel } from "../shared/time";

const OFF = "off", halves = Array.from({ length: 48 }, (_, n) => `${String(n >> 1).padStart(2, "0")}:${n % 2 ? "30" : "00"}`), label = (time: string) => clockLabel(`2026-01-01T${time}:00Z`, 0);
export function DaySettings(_: PluginSurfaceProps) {
  const [day, setDay] = useState<Day | null>(null), [error, setError] = useState<string | null>(null), save = useRpc(settingRpc); useSubscription(daySubscription, {}, useCallback((next: Day) => setDay(next), []));
  const value = !day?.setting.enabled ? OFF : day.setting.time, times = halves.includes(value) || value === OFF ? halves : [...halves, value].sort();
  return <SettingsSection title="아침 브리핑"><SettingsCard>
    <SettingsSelect label="브리핑 시각" value={value} disabled={!day} error={error} options={[{ value: OFF, label: "받지 않음" }, ...times.map(time => ({ value: time, label: label(time) }))]}
      onValueChange={next => { setError(null); save(next === OFF ? { enabled: false } : { enabled: true, time: next }).then(out => setDay(out.day), () => setError("저장하지 못했습니다. 다시 골라 주세요.")); }} />
  </SettingsCard></SettingsSection>;
}
