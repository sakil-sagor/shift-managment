"use client";

import {
  AssignmentStatusBadge,
  invalidateMemberShiftQueries,
  memberShiftPrefix,
} from "@/app/(member)/member/member-ui";
import { requestJson } from "@/app/dashboard/schedules/schedules-api";
import { Button } from "@/components/ui/button";
import type { PaginatedData } from "@/lib/dataTypes";
import type { MemberAssignment } from "@/schema/assignmentSchema";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

export function MyAssignments() {
  const queryClient = useQueryClient();
  const url = `${memberShiftPrefix}/assignments?page=1&limit=50`;
  const query = useQuery<PaginatedData<MemberAssignment>>({
    queryKey: [url],
    queryFn: () => requestJson<PaginatedData<MemberAssignment>>(url),
  });
  const cancelRequest = useMutation({
    mutationFn: (id: string) =>
      requestJson(`${memberShiftPrefix}/assignments/${id}/cancel`, { method: "PATCH" }),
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
    return <p className="text-sm text-muted-foreground">Loading assignments…</p>;
  }

  if (query.isError) {
    return <p className="text-sm text-destructive">{query.error.message}</p>;
  }

  if (query.data.data.length === 0) {
    return <p className="text-sm text-muted-foreground">You have no shift requests yet.</p>;
  }

  return (
    <div className="grid gap-3">
      {query.data.data.map((assignment) => (
        <article key={assignment.id} className="rounded-xl border bg-card p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between">
            <div className="min-w-0">
              <p className="font-medium">
                {assignment.date} {assignment.startTime}–{assignment.endTime}
              </p>
              <p className="text-sm break-words text-muted-foreground">
                {assignment.glovoAccountLabel}
              </p>
              {assignment.decisionNote ? (
                <p className="mt-2 text-sm">{assignment.decisionNote}</p>
              ) : null}
            </div>
            <AssignmentStatusBadge status={assignment.status} />
          </div>
          {assignment.status === "requested" ? (
            <Button
              className="mt-3 w-full sm:w-auto"
              variant="outline"
              isLoading={cancelRequest.isPending}
              onClick={() => cancelRequest.mutate(assignment.id)}
            >
              Cancel request
            </Button>
          ) : null}
        </article>
      ))}
    </div>
  );
}
