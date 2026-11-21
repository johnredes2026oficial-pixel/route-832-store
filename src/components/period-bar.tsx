import { formatDateBR } from "@/lib/commerce/money";
import { resolveRange, usePeriod, type Preset } from "@/lib/period";
import { control } from "./kit";

const options: { id: Preset; label: string }[] = [
  { id: "day", label: "Hoje" },
  { id: "week", label: "Semana" },
  { id: "month", label: "Mês" },
  { id: "custom", label: "Período" },
];

export function useRange() {
  const period = usePeriod();
  return { ...period, range: resolveRange(period.preset, period.from, period.to) };
}

export function PeriodBar() {
  const { preset, from, to, setPreset, setCustom, range } = useRange();
  return (
    <div className="mb-4">
      <div className="flex flex-wrap gap-2">
        {options.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setPreset(item.id)}
            className={`min-h-11 rounded-full px-4 text-sm ${preset === item.id ? "bg-amber text-ink" : "border border-line text-paper"}`}
          >
            {item.label}
          </button>
        ))}
      </div>
      {preset === "custom" ? (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <input className={control} type="date" value={from} onChange={(e) => setCustom(e.target.value, to)} />
          <input className={control} type="date" value={to} onChange={(e) => setCustom(from, e.target.value)} />
        </div>
      ) : null}
      <p className="mt-2 text-xs text-metal">
        {formatDateBR(range.from)} — {formatDateBR(range.to)}
      </p>
    </div>
  );
}
