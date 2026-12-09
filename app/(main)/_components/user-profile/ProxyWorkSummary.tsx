"use client";

import { requestJson } from "@/app/dashboard/users/people-api";
import { formatEuros } from "@/app/dashboard/work-reports/work-reports-ui";
import {
  DateRangeFilter,
  isDashboardRange,
  rangeForPreset,
  type DashboardPreset,
} from "@/components/date-range-filter";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCountedHours } from "@/lib/work-hours";
import type { ProxyWorkSummaryResponse } from "@/schema/userSchema";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

const PAGE_SIZE = 20;
const initialRange = rangeForPreset("week");

function formatAvg(value: number | null): string {
  if (value === null || !Number.isFinite(value)) {
    return "—";
  }

  return value.toFixed(2);
}

function SummaryStat({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-lg border bg-card p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums">{value}</p>
    </div>
  );
}

export function ProxyWorkSummary() {
  const [preset, setPreset] = useState<DashboardPreset>("week");
  const [from, setFrom] = useState(initialRange.from);
  const [to, setTo] = useState(initialRange.to);
  const [page, setPage] = useState(1);

  const enabled = isDashboardRange(from, to);
  const url = enabled
    ? `/api/users/me/work-summary?from=${from}&to=${to}&page=${page}&limit=${PAGE_SIZE}`
    : null;

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: [url],
    queryFn: () => requestJson<ProxyWorkSummaryResponse>(url!),
    enabled: Boolean(url),
  });

  const totalPages = data
    ? Math.max(1, Math.ceil(data.meta.total / data.meta.limit))
    : 1;

  return (
    <div className="container mx-auto max-w-5xl space-y-6 px-4 py-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Work summary</h1>
        <p className="text-sm text-muted-foreground">
          Your completed shifts, income, and payment status.
        </p>
      </div>

      <DateRangeFilter
        preset={preset}
        from={from}
        to={to}
        onPreset={(nextPreset, nextFrom, nextTo) => {
          setPreset(nextPreset);
          setFrom(nextFrom);
          setTo(nextTo);
          setPage(1);
        }}
        onFrom={(value) => {
          setPreset("custom");
          setFrom(value);
          setPage(1);
        }}
        onTo={(value) => {
          setPreset("custom");
          setTo(value);
          setPage(1);
        }}
      />

      {!enabled ? (
        <p className="text-sm text-muted-foreground">
          Choose a valid date range to load your summary.
        </p>
      ) : null}

      {enabled && data ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <SummaryStat
            label="Total income"
            value={formatEuros(data.totals.totalIncomeCents)}
          />
          <SummaryStat
            label="Total orders"
            value={String(data.totals.totalOrders)}
          />
          <SummaryStat
            label="Avg orders / hour"
            value={formatAvg(data.totals.averageOrdersPerHour)}
          />
          <SummaryStat
            label="Paid / unpaid"
            value={`${data.totals.paidCount} / ${data.totals.unpaidCount}`}
          />
        </div>
      ) : null}

      {isLoading && !data ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-20 w-full rounded-lg" />
          ))}
        </div>
      ) : null}

      {isError ? (
        <Card>
          <CardContent className="flex flex-col items-start gap-3 p-6">
            <p className="text-sm text-destructive">
              {error instanceof Error
                ? error.message
                : "Failed to load work summary"}
            </p>
            <Button type="button" variant="outline" onClick={() => refetch()}>
              Try again
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {enabled && data && !isLoading ? (
        data.data.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No completed shifts in this range.
          </p>
        ) : (
          <>
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="border-b bg-muted/40">
                  <tr>
                    <th className="px-3 py-2 font-medium">Date</th>
                    <th className="px-3 py-2 font-medium">Hours</th>
                    <th className="px-3 py-2 font-medium">Income</th>
                    <th className="px-3 py-2 font-medium">Orders</th>
                    <th className="px-3 py-2 font-medium">Avg</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.data.map((row) => (
                    <tr key={row.id} className="border-b last:border-0">
                      <td className="px-3 py-2 tabular-nums">{row.date}</td>
                      <td className="px-3 py-2 tabular-nums">
                        {formatCountedHours(row.hours)}
                      </td>
                      <td className="px-3 py-2 tabular-nums">
                        {row.incomeCents === null
                          ? "—"
                          : formatEuros(row.incomeCents)}
                      </td>
                      <td className="px-3 py-2 tabular-nums">
                        {row.completedOrders === null
                          ? "—"
                          : row.completedOrders}
                      </td>
                      <td className="px-3 py-2 tabular-nums">
                        {formatAvg(row.averageOrdersPerHour)}
                      </td>
                      <td className="px-3 py-2">
                        {row.paymentStatus === "paid" ? (
                          <Badge variant="success">Paid</Badge>
                        ) : (
                          <Badge variant="secondary">Unpaid</Badge>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {totalPages > 1 ? (
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground">
                  Page {page} of {totalPages}
                </p>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => setPage((current) => Math.max(1, current - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={page >= totalPages}
                    onClick={() =>
                      setPage((current) => Math.min(totalPages, current + 1))
                    }
                  >
                    Next
                  </Button>
                </div>
              </div>
            ) : null}
          </>
        )
      ) : null}
    </div>
  );
}
