"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { isValidDateOnly, madridMonthRange, madridToday, madridWeekRange } from "@/lib/madrid-time";

export type DashboardPreset = "today" | "week" | "month" | "custom";

export function rangeForPreset(preset: Exclude<DashboardPreset, "custom">, today = madridToday()): {
  from: string;
  to: string;
} {
  if (preset === "week") {
    return madridWeekRange(today);
  }

  if (preset === "month") {
    return madridMonthRange(today);
  }

  return { from: today, to: today };
}

export function isDashboardRange(from: string, to: string): boolean {
  return isValidDateOnly(from) && isValidDateOnly(to) && from <= to;
}

export function DateRangeFilter({
  preset,
  from,
  to,
  onPreset,
  onFrom,
  onTo,
}: {
  preset: DashboardPreset;
  from: string;
  to: string;
  onPreset: (preset: DashboardPreset, from: string, to: string) => void;
  onFrom: (value: string) => void;
  onTo: (value: string) => void;
}) {
  const presets: Array<{ id: DashboardPreset; label: string }> = [
    { id: "today", label: "Today" },
    { id: "week", label: "This week" },
    { id: "month", label: "This month" },
    { id: "custom", label: "Custom" },
  ];

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-4 gap-1.5 sm:flex sm:flex-wrap sm:gap-2">
        {presets.map((item) => (
          <Button
            key={item.id}
            type="button"
            size="sm"
            variant={preset === item.id ? "default" : "outline"}
            className="min-w-0 px-1.5 text-[11px] sm:px-3 sm:text-sm"
            onClick={() => {
              if (item.id === "custom") {
                onPreset("custom", from, to);
                return;
              }

              const next = rangeForPreset(item.id);
              onPreset(item.id, next.from, next.to);
            }}
          >
            {item.label}
          </Button>
        ))}
      </div>
      {preset === "custom" ? (
        <div className="grid grid-cols-2 gap-2 sm:gap-3">
          <label className="min-w-0 space-y-1 text-sm">
            <span className="text-muted-foreground">From</span>
            <Input type="date" value={from} onChange={(event) => onFrom(event.target.value)} />
          </label>
          <label className="min-w-0 space-y-1 text-sm">
            <span className="text-muted-foreground">To</span>
            <Input type="date" value={to} onChange={(event) => onTo(event.target.value)} />
          </label>
        </div>
      ) : null}
      <p className="text-sm text-muted-foreground">
        {from || "…"} to {to || "…"}
      </p>
    </div>
  );
}
