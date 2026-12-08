"use client";

import {
  WorkReportFormDialog,
  type WorkReportDialogState,
} from "@/app/(member)/member/reports/work-report-form-dialog";
import { requestJson } from "@/app/dashboard/schedules/schedules-api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { PaginatedData } from "@/lib/dataTypes";
import { formatCalendarDate } from "@/lib/madrid-time";
import { formatCountedHours } from "@/lib/work-hours";
import type {
  EligibleAssignment,
  MemberWorkReport,
  PerformanceSummary,
  WorkReportStatusName,
} from "@/schema/workReportSchema";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

const reportsPrefix = "/api/work-reports";

function formatEuros(cents: number | null): string {
  if (cents === null) {
    return "Not reported";
  }

  return new Intl.NumberFormat("es-ES", {
    style: "currency",
    currency: "EUR",
  }).format(cents / 100);
}

function statusBadge(status: WorkReportStatusName) {
  if (status === "accepted") {
    return <Badge variant="success">Accepted</Badge>;
  }

  if (status === "rejected") {
    return <Badge variant="destructive">Rejected</Badge>;
  }

  return <Badge variant="secondary">Submitted</Badge>;
}

function PerformanceSummaryCards({ summary }: { summary: PerformanceSummary }) {
  const figures: Array<[string, string]> = [
    ["Hours", summary.totalHours.toFixed(2)],
    ["Completed orders", String(summary.completedOrders)],
    ["Cancelled orders", String(summary.cancelledOrders)],
    ["Gross earnings", formatEuros(summary.grossEarningsCents)],
    ["Missing gross", String(summary.reportsMissingGross)],
    [
      "Orders per hour",
      summary.averageOrdersPerHour === null
        ? "—"
        : summary.averageOrdersPerHour.toFixed(2),
    ],
    [
      "Cancellation rate",
      summary.cancellationRate === null
        ? "—"
        : `${(summary.cancellationRate * 100).toFixed(1)}%`,
    ],
  ];

  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {figures.map(([label, value]) => (
        <div key={label} className="rounded-lg border p-3">
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="mt-1 text-lg font-medium">{value}</p>
        </div>
      ))}
    </div>
  );
}

export function MemberReports() {
  const [dialog, setDialog] = useState<WorkReportDialogState>(null);
  const listUrl = `${reportsPrefix}/mine?page=1&limit=50`;
  const eligibleUrl = `${reportsPrefix}/mine/eligible`;
  const performanceUrl = `${reportsPrefix}/mine/performance`;

  const reports = useQuery<PaginatedData<MemberWorkReport>>({
    queryKey: [listUrl],
    queryFn: () => requestJson(listUrl),
  });
  const eligible = useQuery<PaginatedData<EligibleAssignment>>({
    queryKey: [eligibleUrl],
    queryFn: () => requestJson(eligibleUrl),
  });
  const performance = useQuery<PerformanceSummary>({
    queryKey: [performanceUrl],
    queryFn: () => requestJson(performanceUrl),
  });

  function openCreate(assignment: EligibleAssignment) {
    const existing = assignment.reportId
      ? reports.data?.data.find((report) => report.id === assignment.reportId)
      : undefined;

    if (existing) {
      openEdit(existing);
      return;
    }

    setDialog({ mode: "create", assignment });
  }

  function openEdit(report: MemberWorkReport) {
    setDialog({
      mode: "edit",
      report,
      countedHours: report.minutesWorked / 60,
    });
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <header className="space-y-1 border-b pb-5">
        <h1 className="text-2xl font-semibold tracking-tight">Reports</h1>
        <p className="text-sm text-muted-foreground">
          Submit shift results after your assigned shifts end.
        </p>
      </header>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">Performance</h2>
        <p className="text-sm text-muted-foreground">
          Only accepted reports are included.
        </p>
        {performance.data ? (
          <PerformanceSummaryCards summary={performance.data} />
        ) : null}
        {performance.isError ? (
          <p className="text-sm text-destructive">
            Performance could not be loaded.
          </p>
        ) : null}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">Shifts ready to report</h2>
        {eligible.isError ? (
          <p className="text-sm text-destructive">
            Eligible shifts could not be loaded.
          </p>
        ) : null}
        <div className="grid gap-2">
          {(eligible.data?.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No ended shifts are waiting for a report.
            </p>
          ) : (
            eligible.data?.data.map((assignment) => (
              <div
                key={assignment.shiftAssignmentId}
                className="flex flex-col gap-2 rounded-lg border bg-card p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium">
                    {formatCalendarDate(assignment.date)} {assignment.startTime}
                    –{assignment.endTime}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {assignment.glovoAccountLabel} ·{" "}
                    {formatCountedHours(assignment.countedHours)} h
                  </p>
                </div>
                <Button size="sm" onClick={() => openCreate(assignment)}>
                  {assignment.reportStatus === "rejected"
                    ? "Correct report"
                    : "Submit report"}
                </Button>
              </div>
            ))
          )}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">My reports</h2>
        {reports.isError ? (
          <p className="text-sm text-destructive">Reports could not be loaded.</p>
        ) : null}
        <div className="grid gap-2">
          {(reports.data?.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">
              You have not submitted a report yet.
            </p>
          ) : (
            reports.data?.data.map((report) => (
              <article
                key={report.id}
                className="space-y-2 rounded-lg border bg-card p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium">
                    {formatCalendarDate(report.date)}{" "}
                    {report.scheduledStartTime}–{report.scheduledEndTime}
                  </p>
                  {statusBadge(report.status)}
                </div>
                <p className="text-xs text-muted-foreground">
                  {report.glovoAccountLabel} ·{" "}
                  {formatCountedHours(report.minutesWorked / 60)} h ·{" "}
                  {report.completedOrders} completed · {report.cancelledOrders}{" "}
                  cancelled · {formatEuros(report.grossEarningsCents)}
                </p>
                {report.status === "rejected" && report.reviewNote ? (
                  <p className="text-sm text-destructive">
                    Rejected: {report.reviewNote}
                  </p>
                ) : null}
                {report.status !== "accepted" ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => openEdit(report)}
                  >
                    {report.status === "rejected" ? "Resubmit" : "Edit"}
                  </Button>
                ) : null}
              </article>
            ))
          )}
        </div>
      </section>

      <WorkReportFormDialog
        dialog={dialog}
        onClose={() => setDialog(null)}
      />
    </div>
  );
}
