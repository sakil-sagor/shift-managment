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
import { Modal } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";
import type { PaginatedData } from "@/lib/dataTypes";
import { formatCalendarDate } from "@/lib/madrid-time";
import {
  workReportFormSchema,
  type EligibleAssignment,
  type MemberWorkReport,
  type MemberWorkReportDetail,
  type PerformanceSummary,
  type WorkReportFormValues,
  type WorkReportStatusName,
} from "@/schema/workReportSchema";
import { yupResolver } from "@hookform/resolvers/yup";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

const reportsPrefix = "/api/work-reports";

function invalidateWorkReportQueries(queryClient: ReturnType<typeof useQueryClient>) {
  return queryClient.invalidateQueries({
    predicate: (query) => {
      const key = query.queryKey[0];
      return typeof key === "string" && key.startsWith(reportsPrefix);
    },
  });
}

function formatEuros(cents: number | null): string {
  if (cents === null) {
    return "Not reported";
  }

  return new Intl.NumberFormat("es-ES", {
    style: "currency",
    currency: "EUR",
  }).format(cents / 100);
}

function eurosToCents(value: string): number | null {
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

function centsToEuros(value: number | null): string {
  if (value === null) {
    return "";
  }

  return (value / 100).toFixed(2);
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
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {figures.map(([label, value]) => (
        <div key={label} className="rounded-lg border p-3">
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="mt-1 text-lg font-medium">{value}</p>
        </div>
      ))}
    </div>
  );
}

type DialogState =
  | { mode: "create"; assignment: EligibleAssignment }
  | { mode: "edit"; report: MemberWorkReport }
  | null;

const emptyForm: WorkReportFormValues = {
  startTime: "",
  endTime: "",
  minutesWorked: 1,
  completedOrders: 0,
  cancelledOrders: 0,
  grossEarningsCents: null,
  tipsCents: null,
  reportedExpensesCents: null,
  notes: null,
};

export function MemberReports() {
  const queryClient = useQueryClient();
  const [dialog, setDialog] = useState<DialogState>(null);
  const [gross, setGross] = useState("");
  const [tips, setTips] = useState("");
  const [expenses, setExpenses] = useState("");
  const listUrl = `${reportsPrefix}/mine?page=1&limit=50`;
  const eligibleUrl = `${reportsPrefix}/mine/eligible`;
  const performanceUrl = `${reportsPrefix}/mine/performance`;
  const detailUrl = dialog?.mode === "edit" ? `${reportsPrefix}/mine/${dialog.report.id}` : null;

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
  const detail = useQuery<MemberWorkReportDetail>({
    queryKey: [detailUrl],
    queryFn: () => requestJson(detailUrl ?? ""),
    enabled: Boolean(detailUrl),
  });

  const form = useForm<WorkReportFormValues>({
    resolver: yupResolver(workReportFormSchema),
    defaultValues: emptyForm,
  });

  function openCreate(assignment: EligibleAssignment) {
    const existing = assignment.reportId
      ? reports.data?.data.find((report) => report.id === assignment.reportId)
      : undefined;

    if (existing) {
      openEdit(existing);
      return;
    }

    setGross("");
    setTips("");
    setExpenses("");
    form.reset({ ...emptyForm, startTime: assignment.startTime, endTime: assignment.endTime });
    setDialog({ mode: "create", assignment });
  }

  function openEdit(report: MemberWorkReport) {
    setGross(centsToEuros(report.grossEarningsCents));
    setTips(centsToEuros(report.tipsCents));
    setExpenses(centsToEuros(report.reportedExpensesCents));
    form.reset({
      startTime: report.actualStartTime,
      endTime: report.actualEndTime,
      minutesWorked: report.minutesWorked,
      completedOrders: report.completedOrders,
      cancelledOrders: report.cancelledOrders,
      notes: report.notes,
      grossEarningsCents: report.grossEarningsCents,
      tipsCents: report.tipsCents,
      reportedExpensesCents: report.reportedExpensesCents,
    });
    setDialog({ mode: "edit", report });
  }

  const save = useMutation({
    mutationFn: async (values: WorkReportFormValues) => {
      const body = {
        startTime: values.startTime,
        endTime: values.endTime,
        minutesWorked: values.minutesWorked,
        completedOrders: values.completedOrders,
        cancelledOrders: values.cancelledOrders,
        notes: values.notes,
        grossEarningsCents: eurosToCents(gross),
        tipsCents: eurosToCents(tips),
        reportedExpensesCents: eurosToCents(expenses),
      };

      if (!dialog) {
        throw new Error("Choose a shift first.");
      }

      if (dialog.mode === "create") {
        return requestJson(`${reportsPrefix}/mine`, {
          method: "POST",
          body: JSON.stringify({
            ...body,
            shiftAssignmentId: dialog.assignment.shiftAssignmentId,
          }),
        });
      }

      return requestJson(`${reportsPrefix}/mine/${dialog.report.id}`, {
        method: "PUT",
        body: JSON.stringify(body),
      });
    },
    onSuccess: async () => {
      toast.success(dialog?.mode === "edit" ? "Report updated" : "Report submitted");
      setDialog(null);
      await invalidateWorkReportQueries(queryClient);
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });

  const shiftDate =
    dialog?.mode === "create"
      ? dialog.assignment.date
      : dialog?.mode === "edit"
        ? dialog.report.date
        : "";

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <h2 className="text-lg font-medium">Performance</h2>
        <p className="text-sm text-muted-foreground">
          Only accepted reports are included. Tips and expenses stay on the report.
        </p>
        {performance.data ? <PerformanceSummaryCards summary={performance.data} /> : null}
        {performance.isError ? (
          <p className="text-sm text-destructive">Performance could not be loaded.</p>
        ) : null}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">Shifts ready to report</h2>
        {eligible.isError ? (
          <p className="text-sm text-destructive">Eligible shifts could not be loaded.</p>
        ) : null}
        <div className="grid gap-3">
          {(eligible.data?.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No ended shifts are waiting for a report.</p>
          ) : (
            eligible.data?.data.map((assignment) => (
              <div
                key={assignment.shiftAssignmentId}
                className="flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="font-medium">
                    {formatCalendarDate(assignment.date)} {assignment.startTime}–{assignment.endTime}
                  </p>
                  <p className="text-sm text-muted-foreground">{assignment.glovoAccountLabel}</p>
                </div>
                <Button onClick={() => openCreate(assignment)}>
                  {assignment.reportStatus === "rejected" ? "Correct report" : "Submit report"}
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
        <div className="grid gap-3">
          {(reports.data?.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">You have not submitted a report yet.</p>
          ) : (
            reports.data?.data.map((report) => (
              <article key={report.id} className="space-y-2 rounded-lg border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">
                    {formatCalendarDate(report.date)} {report.actualStartTime}–{report.actualEndTime}
                  </p>
                  {statusBadge(report.status)}
                </div>
                <p className="text-sm text-muted-foreground">
                  {report.glovoAccountLabel} · scheduled {report.scheduledStartTime}–
                  {report.scheduledEndTime} · {report.minutesWorked} min · {report.completedOrders}{" "}
                  completed · {report.cancelledOrders} cancelled · {formatEuros(report.grossEarningsCents)}
                </p>
                {report.status === "rejected" && report.reviewNote ? (
                  <p className="text-sm text-destructive">Rejected: {report.reviewNote}</p>
                ) : null}
                {report.status !== "accepted" ? (
                  <Button variant="outline" onClick={() => openEdit(report)}>
                    {report.status === "rejected" ? "Resubmit" : "Edit"}
                  </Button>
                ) : null}
              </article>
            ))
          )}
        </div>
      </section>

      <Modal
        title={dialog?.mode === "edit" ? "Edit report" : "Submit report"}
        isOpen={dialog !== null}
        isPending={save.isPending}
        onClose={() => setDialog(null)}
      >
        <Form {...form}>
          <form
            className="space-y-4"
            onSubmit={form.handleSubmit((values) => {
              save.mutate(values);
            })}
          >
            <p className="text-sm">
              Shift date: <span className="font-medium">{shiftDate ? formatCalendarDate(shiftDate) : ""}</span>
            </p>
            <p className="text-sm text-muted-foreground">
              Enter the actual start and end on this date. 00:00 belongs to the next day, so the end
              time must stay after the start. December 10, 18:00–23:59 is one shift. December 11,
              00:00–06:00 is another.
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
                <Label htmlFor="gross-euros">Gross earnings (EUR)</Label>
                <Input
                  id="gross-euros"
                  value={gross}
                  onChange={(event) => setGross(event.target.value)}
                  inputMode="decimal"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tips-euros">Tips (EUR)</Label>
                <Input
                  id="tips-euros"
                  value={tips}
                  onChange={(event) => setTips(event.target.value)}
                  inputMode="decimal"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="expense-euros">Expenses (EUR)</Label>
                <Input
                  id="expense-euros"
                  value={expenses}
                  onChange={(event) => setExpenses(event.target.value)}
                  inputMode="decimal"
                />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Leave a money field empty if it was not reported. Enter 0 when the amount was zero.
            </p>
            <FormField
              control={form.control}
              name="notes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Notes</FormLabel>
                  <FormControl>
                    <Textarea
                      value={field.value ?? ""}
                      onChange={(event) => field.onChange(event.target.value)}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            {detail.data && dialog?.mode === "edit" ? (
              <div className="space-y-2">
                <p className="text-sm font-medium">Revision history</p>
                <ul className="space-y-1 text-sm text-muted-foreground">
                  {detail.data.revisions.map((revision) => (
                    <li key={revision.id}>
                      #{revision.revisionNumber} {revision.status} {revision.actualStartTime}–
                      {revision.actualEndTime}
                      {revision.reviewNote ? ` · ${revision.reviewNote}` : ""}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <Button type="submit" isLoading={save.isPending}>
              {dialog?.mode === "edit" ? "Save report" : "Submit report"}
            </Button>
          </form>
        </Form>
      </Modal>
    </div>
  );
}
