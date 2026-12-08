"use client";

import {
  formatShiftTimeRange,
  getAssignmentDisplayStatus,
} from "@/app/(member)/member/my-schedule/assignment-display";
import {
  AssignmentStatusBadge,
  invalidateMemberShiftQueries,
  memberShiftPrefix,
} from "@/app/(member)/member/member-ui";
import { requestJson } from "@/app/dashboard/schedules/schedules-api";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { PaginatedData } from "@/lib/dataTypes";
import type { MemberAssignment } from "@/schema/assignmentSchema";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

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
  const url = `${memberShiftPrefix}/assignments?page=1&limit=50`;
  const query = useQuery<PaginatedData<MemberAssignment>>({
    queryKey: [url],
    queryFn: () => requestJson<PaginatedData<MemberAssignment>>(url),
  });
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

  if (query.data.data.length === 0) {
    return <EmptyState />;
  }

  return (
    <div className="grid gap-2">
      {query.data.data.map((assignment) => {
        const displayStatus = getAssignmentDisplayStatus(assignment);
        const noteLabel =
          assignment.status === "rejected"
            ? "Rejection reason"
            : assignment.status === "cancelled"
              ? "Cancellation note"
              : "Note";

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
                  {noteLabel}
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
          </article>
        );
      })}
    </div>
  );
}
