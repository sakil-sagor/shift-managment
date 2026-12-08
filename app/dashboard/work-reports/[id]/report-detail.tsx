"use client";

import {
  PerformanceCards,
  ReportMeasureForm,
  ReportStatusBadge,
  centsToEuros,
  eurosToCents,
  formatEuros,
  invalidateWorkReportQueries,
  readReport,
  workReportsPrefix,
} from "@/app/dashboard/work-reports/work-reports-ui";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatCalendarDate } from "@/lib/madrid-time";
import type {
  AdminWorkReportDetail,
  PerformanceSummary,
  WorkReportFormValues,
} from "@/schema/workReportSchema";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

function formatHours(minutesWorked: number): string {
  const hours = minutesWorked / 60;
  return Number.isInteger(hours) ? String(hours) : hours.toFixed(2);
}

export function ReportDetail({ id }: { id: string }) {
  const queryClient = useQueryClient();
  const [reason, setReason] = useState("");
  const [gross, setGross] = useState<string | null>(null);
  const [tips, setTips] = useState<string | null>(null);
  const [expenses, setExpenses] = useState<string | null>(null);
  const detailUrl = `${workReportsPrefix}/${id}`;
  const detail = useQuery<AdminWorkReportDetail>({
    queryKey: [detailUrl],
    queryFn: () => readReport(detailUrl),
  });
  const performance = useQuery<PerformanceSummary>({
    queryKey: [`${workReportsPrefix}/performance`],
    queryFn: () => readReport(`${workReportsPrefix}/performance`),
  });
  const report = detail.data;
  const grossValue = gross ?? (report ? centsToEuros(report.grossEarningsCents) : "");
  const tipsValue = tips ?? (report ? centsToEuros(report.tipsCents) : "");
  const expensesValue = expenses ?? (report ? centsToEuros(report.reportedExpensesCents) : "");

  const accept = useMutation({
    mutationFn: () =>
      readReport(`${workReportsPrefix}/${id}/accept`, { method: "PATCH" }),
    onSuccess: async () => {
      toast.success("Report accepted");
      await invalidateWorkReportQueries(queryClient);
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const reject = useMutation({
    mutationFn: () =>
      readReport(`${workReportsPrefix}/${id}/reject`, {
        method: "PATCH",
        body: JSON.stringify({ reviewNote: reason }),
      }),
    onSuccess: async () => {
      toast.success("Report rejected");
      setReason("");
      await invalidateWorkReportQueries(queryClient);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  function measureBody(values: WorkReportFormValues) {
    return {
      startTime: values.startTime,
      endTime: values.endTime,
      minutesWorked: values.minutesWorked,
      completedOrders: values.completedOrders,
      cancelledOrders: values.cancelledOrders,
      notes: values.notes,
      grossEarningsCents: eurosToCents(grossValue),
      tipsCents: eurosToCents(tipsValue),
      reportedExpensesCents: eurosToCents(expensesValue),
    };
  }

  const updateProxy = useMutation({
    mutationFn: (values: WorkReportFormValues) =>
      readReport(`${workReportsPrefix}/${id}`, {
        method: "PUT",
        body: JSON.stringify(measureBody(values)),
      }),
    onSuccess: async () => {
      toast.success(
        report?.status === "draft" ? "Draft saved" : "Proxy report updated",
      );
      setGross(null);
      setTips(null);
      setExpenses(null);
      await invalidateWorkReportQueries(queryClient);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const submitProxy = useMutation({
    mutationFn: (values: WorkReportFormValues) =>
      readReport(`${workReportsPrefix}/${id}/submit`, {
        method: "PATCH",
        body: JSON.stringify(measureBody(values)),
      }),
    onSuccess: async () => {
      toast.success("Proxy report submitted");
      setGross(null);
      setTips(null);
      setExpenses(null);
      await invalidateWorkReportQueries(queryClient);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (detail.isError) {
    return <p className="text-sm text-destructive">This report could not be loaded.</p>;
  }

  if (!report) {
    return <p className="text-sm text-muted-foreground">Loading report…</p>;
  }

  const assignee =
    report.assigneeKind === "proxy" ? report.proxyDisplayName : report.memberName;
  const isDraft = report.status === "draft";
  const canReview = report.status === "submitted";
  const canEditProxy =
    report.assigneeKind === "proxy" && report.status !== "accepted";
  const formPending = updateProxy.isPending || submitProxy.isPending;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <Button variant="ghost" className="px-0" asChild>
            <Link href="/dashboard/work-reports">Back to reports</Link>
          </Button>
          <h1 className="text-2xl font-medium">{assignee ?? "Work report"}</h1>
          <p className="text-sm text-muted-foreground">
            {formatCalendarDate(report.date)} · scheduled {report.scheduledStartTime}–
            {report.scheduledEndTime} · {report.glovoAccountLabel}
          </p>
        </div>
        <ReportStatusBadge status={report.status} />
      </div>

      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <dt className="text-xs text-muted-foreground">Actual time</dt>
          <dd>
            {report.actualStartTime}–{report.actualEndTime}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Hours</dt>
          <dd>{formatHours(report.minutesWorked)}</dd>
        </div>
        {report.assigneeKind === "proxy" ? (
          <div>
            <dt className="text-xs text-muted-foreground">Hourly rate</dt>
            <dd>
              {report.hourlyRateCents === null
                ? "Not set"
                : formatEuros(report.hourlyRateCents)}
            </dd>
          </div>
        ) : null}
        <div>
          <dt className="text-xs text-muted-foreground">Orders</dt>
          <dd>
            {report.completedOrders} completed, {report.cancelledOrders} cancelled
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Gross</dt>
          <dd>{formatEuros(report.grossEarningsCents)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Tips</dt>
          <dd>{formatEuros(report.tipsCents)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Expenses</dt>
          <dd>{formatEuros(report.reportedExpensesCents)}</dd>
        </div>
      </dl>
      {report.notes ? <p className="text-sm">Notes: {report.notes}</p> : null}
      {report.reviewNote ? (
        <p className="text-sm text-destructive">Rejection reason: {report.reviewNote}</p>
      ) : null}

      {canReview ? (
        <div className="space-y-3 rounded-lg border p-4">
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => accept.mutate()} isLoading={accept.isPending}>
              Accept
            </Button>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="reject-reason">Rejection reason</Label>
            <Textarea
              id="reject-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={500}
            />
            <Button
              variant="destructive"
              onClick={() => reject.mutate()}
              isLoading={reject.isPending}
              disabled={reason.trim().length === 0}
            >
              Reject
            </Button>
          </div>
        </div>
      ) : null}

      {canEditProxy ? (
        <section className="space-y-3 rounded-lg border p-4">
          <h2 className="font-medium">
            {isDraft ? "Complete proxy report" : "Edit proxy report"}
          </h2>
          {isDraft ? (
            <p className="text-sm text-muted-foreground">
              Hours and rate come from the scheduled shift and assignment. Submit after
              the shift ends.
            </p>
          ) : null}
          <ReportMeasureForm
            key={`${report.id}-${report.status}-${report.submittedAt ?? "draft"}-${report.minutesWorked}`}
            date={report.date}
            defaultValues={{
              startTime: report.actualStartTime,
              endTime: report.actualEndTime,
              minutesWorked: report.minutesWorked,
              completedOrders: report.completedOrders,
              cancelledOrders: report.cancelledOrders,
              notes: report.notes,
              grossEarningsCents: report.grossEarningsCents,
              tipsCents: report.tipsCents,
              reportedExpensesCents: report.reportedExpensesCents,
            }}
            gross={grossValue}
            tips={tipsValue}
            expenses={expensesValue}
            onGross={setGross}
            onTips={setTips}
            onExpenses={setExpenses}
            pending={formPending}
            submitLabel={
              isDraft
                ? "Submit proxy report"
                : report.status === "rejected"
                  ? "Resubmit proxy report"
                  : "Save proxy report"
            }
            onSubmit={(values) => {
              if (isDraft) {
                submitProxy.mutate(values);
                return;
              }
              updateProxy.mutate(values);
            }}
          />
        </section>
      ) : null}

      <section className="space-y-2">
        <h2 className="font-medium">Revision history</h2>
        <ul className="space-y-2">
          {report.revisions.map((revision) => (
            <li key={revision.id} className="rounded-lg border p-3 text-sm">
              <p>
                #{revision.revisionNumber} <ReportStatusBadge status={revision.status} />{" "}
                {revision.actualStartTime}–{revision.actualEndTime} ·{" "}
                {formatHours(revision.minutesWorked)} hr
              </p>
              {revision.reviewNote ? (
                <p className="text-muted-foreground">Reason: {revision.reviewNote}</p>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      {performance.data ? (
        <section className="space-y-3">
          <h2 className="font-medium">Accepted performance</h2>
          <PerformanceCards summary={performance.data} />
        </section>
      ) : null}
    </div>
  );
}
