"use client";

import { requestJson } from "@/app/dashboard/schedules/schedules-api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatCalendarDate } from "@/lib/madrid-time";
import {
  workReportFormSchema,
  type PerformanceSummary,
  type WorkReportFormValues,
  type WorkReportStatusName,
} from "@/schema/workReportSchema";
import { yupResolver } from "@hookform/resolvers/yup";
import { useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";

export const workReportsPrefix = "/api/work-reports";

export function invalidateWorkReportQueries(queryClient: ReturnType<typeof useQueryClient>) {
  return queryClient.invalidateQueries({
    predicate: (query) => {
      const key = query.queryKey[0];
      return typeof key === "string" && key.startsWith(workReportsPrefix);
    },
  });
}

export function formatEuros(cents: number | null): string {
  if (cents === null) {
    return "Not reported";
  }

  return new Intl.NumberFormat("es-ES", {
    style: "currency",
    currency: "EUR",
  }).format(cents / 100);
}

export function eurosToCents(value: string): number | null {
  const trimmed = value.trim();

  if (!trimmed) {
    return null;
  }

  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
    throw new Error("Enter euros with up to two decimal places.");
  }

  const [whole, fraction = ""] = trimmed.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

export function centsToEuros(value: number | null): string {
  if (value === null) {
    return "";
  }

  return (value / 100).toFixed(2);
}

export function ReportStatusBadge({ status }: { status: WorkReportStatusName }) {
  if (status === "accepted") {
    return <Badge variant="success">Accepted</Badge>;
  }

  if (status === "rejected") {
    return <Badge variant="destructive">Rejected</Badge>;
  }

  if (status === "draft") {
    return <Badge variant="outline">Draft</Badge>;
  }

  return <Badge variant="secondary">Submitted</Badge>;
}

export function PerformanceCards({ summary }: { summary: PerformanceSummary }) {
  const figures: Array<[string, string]> = [
    ["Accepted minutes", String(summary.totalMinutes)],
    ["Hours", summary.totalHours.toFixed(2)],
    ["Completed orders", String(summary.completedOrders)],
    ["Cancelled orders", String(summary.cancelledOrders)],
    ["Gross earnings", formatEuros(summary.grossEarningsCents)],
    ["Missing gross", String(summary.reportsMissingGross)],
    [
      "Orders per hour",
      summary.averageOrdersPerHour === null ? "—" : summary.averageOrdersPerHour.toFixed(2),
    ],
    [
      "Cancellation rate",
      summary.cancellationRate === null
        ? "—"
        : `${(summary.cancellationRate * 100).toFixed(1)}%`,
    ],
  ];

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {figures.map(([label, value]) => (
        <div key={label} className="rounded-lg border p-3">
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="mt-1 font-medium">{value}</p>
        </div>
      ))}
    </div>
  );
}

export const selectClassName =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm";

type ReportFormProps = {
  date: string;
  defaultValues: WorkReportFormValues;
  gross: string;
  tips: string;
  expenses: string;
  onGross: (value: string) => void;
  onTips: (value: string) => void;
  onExpenses: (value: string) => void;
  pending: boolean;
  submitLabel: string;
  onSubmit: (values: WorkReportFormValues) => void;
};

export function ReportMeasureForm({
  date,
  defaultValues,
  gross,
  tips,
  expenses,
  onGross,
  onTips,
  onExpenses,
  pending,
  submitLabel,
  onSubmit,
}: ReportFormProps) {
  const form = useForm<WorkReportFormValues>({
    resolver: yupResolver(workReportFormSchema),
    defaultValues,
  });

  return (
    <Form {...form}>
      <form className="space-y-4" onSubmit={form.handleSubmit(onSubmit)}>
        <p className="text-sm">
          Shift date: <span className="font-medium">{formatCalendarDate(date)}</span>
        </p>
        <p className="text-sm text-muted-foreground">
          Actual times stay on this date. 00:00 belongs to the next day, so the end must be later
          than the start.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="startTime"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Actual start</FormLabel>
                <FormControl>
                  <Input type="time" step={60} {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="endTime"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Actual end</FormLabel>
                <FormControl>
                  <Input type="time" step={60} {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <FormField
            control={form.control}
            name="minutesWorked"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Minutes worked</FormLabel>
                <FormControl>
                  <Input
                    type="number"
                    min={1}
                    step={1}
                    value={field.value}
                    onChange={(event) => field.onChange(event.target.valueAsNumber)}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="completedOrders"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Completed</FormLabel>
                <FormControl>
                  <Input
                    type="number"
                    min={0}
                    step={1}
                    value={field.value}
                    onChange={(event) => field.onChange(event.target.valueAsNumber)}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="cancelledOrders"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Cancelled</FormLabel>
                <FormControl>
                  <Input
                    type="number"
                    min={0}
                    step={1}
                    value={field.value}
                    onChange={(event) => field.onChange(event.target.valueAsNumber)}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor={`${date}-gross`}>Gross (EUR)</Label>
            <Input id={`${date}-gross`} value={gross} onChange={(event) => onGross(event.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${date}-tips`}>Tips (EUR)</Label>
            <Input id={`${date}-tips`} value={tips} onChange={(event) => onTips(event.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${date}-expenses`}>Expenses (EUR)</Label>
            <Input
              id={`${date}-expenses`}
              value={expenses}
              onChange={(event) => onExpenses(event.target.value)}
            />
          </div>
        </div>
        <FormField
          control={form.control}
          name="notes"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Notes</FormLabel>
              <FormControl>
                <Textarea value={field.value ?? ""} onChange={(event) => field.onChange(event.target.value)} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <Button type="submit" isLoading={pending}>
          {submitLabel}
        </Button>
      </form>
    </Form>
  );
}

export async function readReport<T>(url: string, init?: RequestInit): Promise<T> {
  return requestJson<T>(url, init);
}
