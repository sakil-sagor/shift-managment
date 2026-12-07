"use client";

import { DateRangeFilter, isDashboardRange, rangeForPreset } from "@/components/date-range-filter";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useDashboard } from "@/hooks/useDashboard";
import { formatMadrid } from "@/lib/madrid-time";
import type { AdminDashboard as AdminDashboardData, FundBalance } from "@/schema/dashboardSchema";
import type { PerformanceSummary } from "@/schema/workReportSchema";
import Link from "next/link";
import { useState, type ReactNode } from "react";

const initialRange = rangeForPreset("today");

function euros(cents: number): string {
  return `€${(cents / 100).toFixed(2)}`;
}

function formatInstant(value: string): string {
  const wall = formatMadrid(new Date(value));
  return `${wall.date} ${wall.time}`;
}

function Stat({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="min-w-0 rounded-lg border bg-card p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 break-words text-lg font-medium">{value}</p>
      {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function FundStat({ label, fund }: { label: string; fund: FundBalance }) {
  if (!fund.available || fund.cachedBalanceCents === null) {
    return (
      <Stat
        label={label}
        value="Unavailable"
        hint="The Phase 8 fund migration is not applied."
      />
    );
  }

  return <Stat label={label} value={euros(fund.cachedBalanceCents)} hint="Current ledger balance" />;
}

function PerformanceStats({ summary }: { summary: PerformanceSummary }) {
  return (
    <>
      <Stat label="Accepted hours" value={summary.totalHours.toFixed(2)} hint="Accepted reports only" />
      <Stat label="Accepted orders" value={String(summary.completedOrders)} hint="Accepted reports only" />
      <Stat
        label="Accepted work-report income"
        value={euros(summary.grossEarningsCents)}
        hint="Not posted income"
      />
      <Stat
        label="Orders per hour"
        value={summary.averageOrdersPerHour === null ? "—" : summary.averageOrdersPerHour.toFixed(2)}
      />
      <Stat
        label="Cancellation rate"
        value={
          summary.cancellationRate === null ? "—" : `${(summary.cancellationRate * 100).toFixed(1)}%`
        }
      />
      <Stat label="Reports missing gross" value={String(summary.reportsMissingGross)} />
    </>
  );
}

function Section({
  title,
  description,
  href,
  linkLabel,
  children,
}: {
  title: string;
  description: string;
  href?: string;
  linkLabel?: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-lg font-medium">{title}</h2>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
        {href && linkLabel ? (
          <Link href={href} className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
            {linkLabel}
          </Link>
        ) : null}
      </div>
      {children}
    </section>
  );
}

export function AdminDashboard() {
  const [preset, setPreset] = useState<"today" | "week" | "month" | "custom">("today");
  const [from, setFrom] = useState(initialRange.from);
  const [to, setTo] = useState(initialRange.to);
  const enabled = isDashboardRange(from, to);
  const query = useDashboard(from, to, enabled);

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <h1 className="text-2xl font-medium">Operations</h1>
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
          Wallet, fund, settlement, and proxy figures are current balances. Shifts, reports,
          accepted performance, posted snapshots, and activity use the selected dates.
        </p>
      </div>

      {!enabled ? (
        <p className="text-sm text-destructive">Enter a start date on or before the end date.</p>
      ) : null}

      {query.isLoading && enabled ? (
        <p className="text-sm text-muted-foreground">Loading dashboard…</p>
      ) : null}

      {query.error ? <p className="text-sm text-destructive">{query.error.message}</p> : null}

      {query.data ? <AdminSections data={query.data} /> : null}
    </div>
  );
}

function AdminSections({ data }: { data: AdminDashboardData }) {
  const { operations, work, finance, activity } = data;

  return (
    <>
      <Section
        title="Operational overview"
        description="Scheduled shifts follow the selected dates. Currently assigned means a shift in progress now."
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Glovo accounts" value={String(operations.glovoAccountTotal)} />
          <Stat label="Active Glovo accounts" value={String(operations.glovoAccountActive)} />
          <Stat label="Members" value={String(operations.memberTotal)} />
          <Stat label="Active members" value={String(operations.memberActive)} />
          <Stat label="Scheduled shifts" value={String(operations.scheduledShifts)} hint="In the selected dates" />
          <Stat
            label="Currently assigned"
            value={String(operations.inProgressShifts)}
            hint="Approved and in progress now"
          />
          <Stat label="Pending shift requests" value={String(operations.pendingShiftRequests)} hint="Current queue" />
          <Stat label="Reports awaiting review" value={String(operations.reportsAwaitingReview)} />
          <Stat label="Accepted work reports" value={String(operations.acceptedReports)} />
        </div>
      </Section>

      <Section
        title="Work and riders"
        description="Performance uses accepted work reports only. Submitted reports are waiting for review."
        href="/dashboard/work-reports"
        linkLabel="Work reports"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <PerformanceStats summary={work.performance} />
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-2">
            <h3 className="text-sm font-medium">Member activity</h3>
            {work.memberActivity.length === 0 ? (
              <p className="text-sm text-muted-foreground">No accepted member activity in this range.</p>
            ) : (
              <div className="grid gap-2">
                {work.memberActivity.map((row) => (
                  <article key={row.memberProfileId} className="rounded-lg border bg-card p-3">
                    <p className="font-medium">{row.memberName}</p>
                    <p className="text-sm text-muted-foreground">
                      {(row.totalMinutes / 60).toFixed(2)} accepted hours · {row.completedOrders} orders
                    </p>
                  </article>
                ))}
              </div>
            )}
          </div>
          <div className="space-y-2">
            <h3 className="text-sm font-medium">Awaiting review</h3>
            {work.awaitingReview.length === 0 ? (
              <p className="text-sm text-muted-foreground">No submitted reports are waiting in this range.</p>
            ) : (
              <div className="grid gap-2">
                {work.awaitingReview.map((row) => (
                  <Link
                    key={row.id}
                    href={`/dashboard/work-reports/${row.id}`}
                    className="rounded-lg border bg-card p-3 transition-colors hover:bg-accent"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium break-words">{row.displayName}</p>
                        <p className="text-sm text-muted-foreground break-words">
                          {row.date} · {row.glovoAccountLabel}
                        </p>
                      </div>
                      <Badge variant="secondary">Submitted</Badge>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {row.minutesWorked} min · {row.completedOrders} orders
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      </Section>

      <Section
        title="Financial overview"
        description="Posted amounts come from reports already attached to a posted period. Calculated periods are not posted income."
        href="/dashboard/financial-periods"
        linkLabel="Financial periods"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat
            label="Posted gross income"
            value={euros(finance.posted.grossEarningsCents)}
            hint="Posted periods only"
          />
          <Stat
            label="Posted rental allocation"
            value={euros(finance.posted.rentalCents)}
            hint="Posted snapshot"
          />
          <Stat
            label="Posted remaining"
            value={euros(finance.posted.remainingCents)}
            hint="Shared profit on posted reports"
          />
          <Stat
            label="Calculated, not posted"
            value={String(finance.calculatedNotPostedCount)}
            hint="Count only. Not income."
          />
          <FundStat label="Reserve fund" fund={finance.reserve} />
          <FundStat label="Maintenance fund" fund={finance.maintenance} />
          <FundStat label="Rental fund" fund={finance.rental} />
          <FundStat label="Remaining fund" fund={finance.remaining} />
          <Stat
            label="Member wallet balances"
            value={euros(finance.walletBalanceCents)}
            hint="Current ledger total"
          />
          <Stat
            label="Pending settlements"
            value={`${finance.pendingSettlements.count} · ${euros(finance.pendingSettlements.amountCents)}`}
            hint="Current"
          />
          <Stat
            label="Completed settlements"
            value={`${finance.postedSettlements.count} · ${euros(finance.postedSettlements.amountCents)}`}
            hint="Posted settlements"
          />
          <Stat
            label="Outstanding proxy payments"
            value={`${finance.outstandingProxyPayments.count} · ${euros(finance.outstandingProxyPayments.amountCents)}`}
            hint="Current pending proxy pay"
          />
        </div>
      </Section>

      <Section
        title="Recent activity"
        description="Audit actions in the selected dates."
        href="/dashboard/audit-logs"
        linkLabel="Audit log"
      >
        {activity.length === 0 ? (
          <p className="text-sm text-muted-foreground">No activity in this range.</p>
        ) : (
          <div className="grid gap-2">
            {activity.map((row) => (
              <article key={row.id} className="rounded-lg border bg-card p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="min-w-0 font-medium break-words">{row.action}</p>
                  <p className="text-xs text-muted-foreground">{formatInstant(row.createdAt)}</p>
                </div>
                <p className="text-sm text-muted-foreground break-words">
                  {row.actorName ?? "System"}
                  {row.glovoAccountLabel ? ` · ${row.glovoAccountLabel}` : ""}
                </p>
              </article>
            ))}
          </div>
        )}
      </Section>
    </>
  );
}
