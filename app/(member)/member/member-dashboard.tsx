"use client";

import { AssignmentStatusBadge } from "@/app/(member)/member/member-ui";
import { requestJson } from "@/app/dashboard/schedules/schedules-api";
import { DateRangeFilter, isDashboardRange, rangeForPreset } from "@/components/date-range-filter";
import { Badge } from "@/components/ui/badge";
import type { DashboardShiftCard, MemberDashboard } from "@/schema/dashboardSchema";
import type { WorkReportStatusName } from "@/schema/workReportSchema";
import type { PerformanceSummary } from "@/schema/workReportSchema";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";

const initialRange = rangeForPreset("today");

function euros(cents: number): string {
  return `€${(cents / 100).toFixed(2)}`;
}

function ReportStatusBadge({ status }: { status: WorkReportStatusName }) {
  if (status === "accepted") {
    return <Badge variant="success">Accepted</Badge>;
  }

  if (status === "rejected") {
    return <Badge variant="destructive">Rejected</Badge>;
  }

  return <Badge variant="secondary">Submitted</Badge>;
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="min-w-0 rounded-lg border bg-card p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 break-words text-lg font-medium">{value}</p>
      {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function rate(summary: PerformanceSummary): string {
  if (summary.averageOrdersPerHour === null) {
    return "—";
  }

  return summary.averageOrdersPerHour.toFixed(2);
}

function ShiftList({
  rows,
  empty,
}: {
  rows: DashboardShiftCard[];
  empty: string;
}) {
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">{empty}</p>;
  }

  return (
    <div className="grid gap-2">
      {rows.map((row) => (
        <article key={row.id} className="rounded-lg border bg-card p-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="font-medium">
                {row.date} {row.startTime}–{row.endTime}
                {row.endDate !== row.date ? " next day" : ""}
              </p>
              <p className="text-sm text-muted-foreground break-words">{row.glovoAccountLabel}</p>
            </div>
            <AssignmentStatusBadge status={row.status} />
          </div>
        </article>
      ))}
    </div>
  );
}

export function MemberDashboard() {
  const [preset, setPreset] = useState<"today" | "week" | "month" | "custom">("today");
  const [from, setFrom] = useState(initialRange.from);
  const [to, setTo] = useState(initialRange.to);
  const enabled = isDashboardRange(from, to);
  const url = `/api/dashboard/member?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
  const query = useQuery<MemberDashboard>({
    queryKey: [url],
    queryFn: () => requestJson<MemberDashboard>(url),
    staleTime: 30_000,
    enabled,
  });

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <h1 className="text-2xl font-medium">Your dashboard</h1>
        <DateRangeFilter
          preset={preset}
          from={from}
          to={to}
          onPreset={(nextPreset, nextFrom, nextTo) => {
            setPreset(nextPreset);
            setFrom(nextFrom);
            setTo(nextTo);
          }}
          onFrom={(value) => {
            setPreset("custom");
            setFrom(value);
          }}
          onTo={(value) => {
            setPreset("custom");
            setTo(value);
          }}
        />
        <p className="text-sm text-muted-foreground">
          Completed shifts, accepted performance, and reports use these dates. Your wallet balance
          is the current ledger balance.
        </p>
      </div>

      {!enabled ? (
        <p className="text-sm text-destructive">Enter a start date on or before the end date.</p>
      ) : null}
      {query.isLoading && enabled ? (
        <p className="text-sm text-muted-foreground">Loading your dashboard…</p>
      ) : null}
      {query.isError ? <p className="text-sm text-destructive">{query.error.message}</p> : null}
      {query.data ? <MemberSections data={query.data} /> : null}
    </div>
  );
}

function MemberSections({ data }: { data: MemberDashboard }) {
  const { overview, wallet } = data;
  const pendingSettlements = wallet.settlements.filter((row) => row.status === "pending");
  const postedSettlements = wallet.settlements.filter((row) => row.status === "posted");

  return (
    <>
      <section className="space-y-3">
        <h2 className="text-lg font-medium">Personal overview</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Upcoming approved shifts" value={String(overview.upcomingApprovedCount)} />
          <Stat label="Pending requests" value={String(overview.pendingRequestCount)} hint="Current" />
          <Stat
            label="Completed shifts"
            value={String(overview.completedShiftCount)}
            hint="Approved shifts that have ended"
          />
          <Stat
            label="Accepted hours"
            value={overview.performance.totalHours.toFixed(2)}
            hint="Accepted reports only"
          />
          <Stat label="Accepted orders" value={String(overview.performance.completedOrders)} />
          <Stat
            label="Accepted work-report income"
            value={euros(overview.performance.grossEarningsCents)}
            hint="Not a posted payout"
          />
          <Stat label="Orders per hour" value={rate(overview.performance)} />
          <Stat
            label="Cancellation rate"
            value={
              overview.performance.cancellationRate === null
                ? "—"
                : `${(overview.performance.cancellationRate * 100).toFixed(1)}%`
            }
          />
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 className="text-lg font-medium">Upcoming shifts</h2>
          <Link href="/member/assignments" className="text-sm underline">
            My assignments
          </Link>
        </div>
        <p className="text-sm text-muted-foreground">Times use Europe/Madrid.</p>
        <ShiftList rows={data.upcomingShifts} empty="No upcoming approved shifts." />
        {data.pendingRequests.length > 0 ? (
          <div className="space-y-2">
            <h3 className="text-sm font-medium">Pending requests</h3>
            <ShiftList rows={data.pendingRequests} empty="No pending requests." />
          </div>
        ) : null}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-lg font-medium">Work history</h2>
            <p className="text-sm text-muted-foreground">
              Recent reports in this range. Hours and orders above count accepted reports only.
            </p>
          </div>
          <Link href="/member/reports" className="text-sm underline">
            All reports
          </Link>
        </div>
        {data.recentReports.length === 0 ? (
          <p className="text-sm text-muted-foreground">No reports in this range.</p>
        ) : (
          <div className="grid gap-2">
            {data.recentReports.map((report) => (
              <article key={report.id} className="rounded-lg border bg-card p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {report.date} {report.actualStartTime}–{report.actualEndTime}
                    </p>
                    <p className="text-sm text-muted-foreground break-words">{report.glovoAccountLabel}</p>
                  </div>
                  <ReportStatusBadge status={report.status} />
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {report.minutesWorked} min · {report.completedOrders} orders
                  {report.grossEarningsCents === null ? "" : ` · ${euros(report.grossEarningsCents)}`}
                </p>
                {report.reviewNote ? (
                  <p className="mt-2 text-sm">Review note: {report.reviewNote}</p>
                ) : null}
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">Wallet and settlements</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Stat label="Wallet balance" value={euros(wallet.cachedBalanceCents)} hint="Current ledger balance" />
          <Stat label="Pending settlements" value={String(pendingSettlements.length)} hint="In the latest 50" />
          <Stat label="Posted settlements" value={String(postedSettlements.length)} hint="In the latest 50" />
        </div>
        {wallet.settlements.length === 0 ? (
          <p className="text-sm text-muted-foreground">No settlements yet.</p>
        ) : (
          <div className="grid gap-2">
            <p className="text-sm text-muted-foreground">Latest 50 settlements. The balance is not the sum of these rows.</p>
            {wallet.settlements.map((row) => (
              <article key={row.id} className="rounded-lg border bg-card p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-medium">{euros(row.amountCents)}</p>
                    <p className="text-sm text-muted-foreground">{row.method}</p>
                  </div>
                  <Badge variant={row.status === "posted" ? "success" : "secondary"}>{row.status}</Badge>
                </div>
                {row.notes ? <p className="mt-2 text-sm">{row.notes}</p> : null}
              </article>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
