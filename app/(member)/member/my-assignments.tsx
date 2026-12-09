"use client";

import {
  formatShiftTimeRange,
  getAssignmentDisplayStatus,
  isVisibleMemberAssignment,
} from "@/app/(member)/member/my-schedule/assignment-display";
import {
  AssignmentStatusBadge,
  invalidateMemberShiftQueries,
  memberShiftPrefix,
} from "@/app/(member)/member/member-ui";
import {
  WorkReportFormDialog,
  type WorkReportDialogState,
} from "@/app/(member)/member/reports/work-report-form-dialog";
import { requestJson } from "@/app/dashboard/schedules/schedules-api";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Skeleton } from "@/components/ui/skeleton";
import type { PaginatedData } from "@/lib/dataTypes";
import type {
  GlovoPassReveal,
  MemberAssignment,
} from "@/schema/assignmentSchema";
import type {
  EligibleAssignment,
  MemberWorkReport,
} from "@/schema/workReportSchema";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";

const reportsPrefix = "/api/work-reports";
const eligibleUrl = `${reportsPrefix}/mine/eligible`;

function EmptyState() {
  return (
    <div className="rounded-lg border border-dashed bg-muted/30 px-3 py-8 text-center">
      <p className="text-sm font-medium">No assignments yet</p>
      <p className="mt-1 text-sm text-muted-foreground">
        Request a shift from All Schedule and it will show up here.
      </p>
    </div>
  );
}

export function MyAssignments() {
  const queryClient = useQueryClient();
  const [reportDialog, setReportDialog] = useState<WorkReportDialogState>(null);
  const [glovoPass, setGlovoPass] = useState<GlovoPassReveal | null>(null);
  const url = `${memberShiftPrefix}/assignments?page=1&limit=50`;

  const query = useQuery<PaginatedData<MemberAssignment>>({
    queryKey: [url],
    queryFn: () => requestJson<PaginatedData<MemberAssignment>>(url),
  });
  const eligible = useQuery<PaginatedData<EligibleAssignment>>({
    queryKey: [eligibleUrl],
    queryFn: () => requestJson(eligibleUrl),
  });

  const eligibleById = useMemo(() => {
    const map = new Map<string, EligibleAssignment>();
    for (const row of eligible.data?.data ?? []) {
      map.set(row.shiftAssignmentId, row);
    }
    return map;
  }, [eligible.data]);

  const cancelRequest = useMutation({
    mutationFn: (id: string) =>
      requestJson(`${memberShiftPrefix}/assignments/${id}/cancel`, {
        method: "PATCH",
      }),
    retry: 0,
    onSuccess: async () => {
      toast.success("Request cancelled");
      await invalidateMemberShiftQueries(queryClient);
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });

  const revealPass = useMutation({
    mutationFn: (id: string) =>
      requestJson<GlovoPassReveal>(
        `${memberShiftPrefix}/assignments/${id}/glovo-pass`,
      ),
    retry: 0,
    onSuccess: (data) => {
      setGlovoPass(data);
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });

  if (query.isPending) {
    return (
      <div className="grid gap-2">
        {Array.from({ length: 3 }).map((_, index) => (
          <div key={index} className="rounded-lg border bg-card p-3">
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-5 w-16" />
            </div>
            <Skeleton className="mt-2 h-3.5 w-24" />
            <Skeleton className="mt-1.5 h-3 w-36" />
          </div>
        ))}
      </div>
    );
  }

  if (query.isError) {
    return (
      <div className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm text-destructive">
        {query.error.message}
      </div>
    );
  }

  const assignments = query.data.data.filter(isVisibleMemberAssignment);

  if (assignments.length === 0) {
    return <EmptyState />;
  }

  return (
    <>
      <div className="grid gap-2">
        {assignments.map((assignment) => {
          const displayStatus = getAssignmentDisplayStatus(assignment);
          const eligibleRow = eligibleById.get(assignment.id);
          const canSubmit = Boolean(eligibleRow);
          const reportDone =
            assignment.reportStatus === "submitted" ||
            assignment.reportStatus === "accepted";

          return (
            <article
              key={assignment.id}
              className="rounded-lg border bg-card p-3"
            >
              <div className="flex min-w-0 items-center justify-between gap-2">
                <p className="min-w-0 truncate text-sm font-medium">
                  {assignment.date}
                </p>
                <AssignmentStatusBadge status={displayStatus} />
              </div>
              <p className="mt-1 text-sm font-medium tabular-nums">
                {formatShiftTimeRange(
                  assignment.startTime,
                  assignment.endTime,
                  assignment.date,
                  assignment.endDate,
                )}
              </p>
              <p className="mt-0.5 text-xs break-words text-muted-foreground">
                {assignment.glovoAccountLabel}
              </p>

              {assignment.decisionNote ? (
                <div className="mt-2 rounded-md border bg-muted/40 px-2.5 py-1.5">
                  <p className="text-[11px] font-medium text-muted-foreground">
                    Note
                  </p>
                  <p className="mt-0.5 text-xs break-words">
                    {assignment.decisionNote}
                  </p>
                </div>
              ) : null}

              {assignment.status === "requested" ? (
                <Button
                  className="mt-2.5 w-full sm:w-auto"
                  size="sm"
                  variant="outline"
                  isLoading={cancelRequest.isPending}
                  onClick={() => cancelRequest.mutate(assignment.id)}
                >
                  Cancel request
                </Button>
              ) : null}

              {assignment.status === "approved" ? (
                <div className="mt-2.5 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                  <Button
                    size="sm"
                    variant="outline"
                    className="w-full sm:w-auto"
                    isLoading={
                      revealPass.isPending &&
                      revealPass.variables === assignment.id
                    }
                    onClick={() => revealPass.mutate(assignment.id)}
                  >
                    View Glovo ID/pass
                  </Button>
                  {canSubmit && eligibleRow ? (
                    <Button
                      size="sm"
                      className="w-full sm:w-auto"
                      onClick={() => {
                        void (async () => {
                          try {
                            if (
                              eligibleRow.reportStatus === "rejected" &&
                              eligibleRow.reportId
                            ) {
                              const report =
                                await requestJson<MemberWorkReport>(
                                  `${reportsPrefix}/mine/${eligibleRow.reportId}`,
                                );
                              setReportDialog({
                                mode: "edit",
                                report,
                                countedHours: eligibleRow.countedHours,
                              });
                              return;
                            }

                            setReportDialog({
                              mode: "create",
                              assignment: eligibleRow,
                            });
                          } catch (error) {
                            toast.error(
                              error instanceof Error
                                ? error.message
                                : "Could not open report form",
                            );
                          }
                        })();
                      }}
                    >
                      {eligibleRow.reportStatus === "rejected"
                        ? "Correct report"
                        : "Submit report"}
                    </Button>
                  ) : null}
                  {reportDone && !canSubmit ? (
                    <p className="text-xs text-muted-foreground sm:self-center">
                      Report {assignment.reportStatus}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </article>
          );
        })}
      </div>

      <WorkReportFormDialog
        dialog={reportDialog}
        onClose={() => setReportDialog(null)}
        onSaved={async () => {
          await invalidateMemberShiftQueries(queryClient);
          await queryClient.invalidateQueries({
            predicate: (query) => {
              const key = query.queryKey[0];
              return typeof key === "string" && key.startsWith(reportsPrefix);
            },
          });
        }}
      />

      <Modal
        title="Glovo credentials"
        isOpen={glovoPass !== null}
        isPending={false}
        onClose={() => setGlovoPass(null)}
      >
        {glovoPass ? (
          <div className="space-y-3">
            <div className="rounded-lg border bg-muted/30 p-3">
              <p className="text-xs text-muted-foreground">Glovo ID</p>
              <p className="mt-1 break-all font-medium">
                {glovoPass.loginUsername}
              </p>
            </div>
            <div className="rounded-lg border bg-muted/30 p-3">
              <p className="text-xs text-muted-foreground">Password</p>
              <p className="mt-1 break-all font-medium">{glovoPass.password}</p>
            </div>
            <p className="text-xs text-muted-foreground">
              Keep these credentials private. They are shown only for this
              approved shift.
            </p>
            <Button
              size="sm"
              variant="outline"
              className="w-full sm:w-auto"
              onClick={() => setGlovoPass(null)}
            >
              Close
            </Button>
          </div>
        ) : null}
      </Modal>
    </>
  );
}
