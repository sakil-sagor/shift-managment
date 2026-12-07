"use client";

import { requestJson } from "@/app/dashboard/schedules/schedules-api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PaginatedData } from "@/lib/dataTypes";
import type {
  AdminAssignment,
  AssignmentSummaryShift,
} from "@/schema/assignmentSchema";
import type { Member } from "@/schema/memberSchema";
import type { ProxyWorker } from "@/schema/proxyWorkerSchema";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

const selectClassName =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm";

function invalidateStaffing(
  queryClient: ReturnType<typeof useQueryClient>,
) {
  return queryClient.invalidateQueries({
    predicate: (query) => {
      const key = query.queryKey[0];
      return (
        typeof key === "string" &&
        (key.startsWith("/api/assignments") || key.startsWith("/api/schedules"))
      );
    },
  });
}

function assigneeLabel(row: AdminAssignment): string {
  if (row.assigneeKind === "member") {
    return row.memberName ?? "Member";
  }

  return row.proxyDisplayName ?? "Proxy worker";
}

export function ShiftAssignments({
  scheduleId,
  weekStatus,
}: {
  scheduleId: string;
  weekStatus: "published" | "closed";
}) {
  const queryClient = useQueryClient();
  const [unassignedOnly, setUnassignedOnly] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [memberProfileId, setMemberProfileId] = useState("");
  const [proxyWorkerId, setProxyWorkerId] = useState("");
  const [note, setNote] = useState("");
  const writable = weekStatus === "published";
  const summaryUrl = `/api/schedules/${scheduleId}/assignment-summary`;
  const summaryQuery = useQuery<{ data: AssignmentSummaryShift[] }>({
    queryKey: [summaryUrl],
    queryFn: () => requestJson<{ data: AssignmentSummaryShift[] }>(summaryUrl),
  });
  const detailUrl = selectedId
    ? `/api/assignments?shiftId=${selectedId}&page=1&limit=100`
    : null;
  const detailQuery = useQuery<PaginatedData<AdminAssignment>>({
    queryKey: [detailUrl ?? "/api/assignments"],
    queryFn: () => requestJson<PaginatedData<AdminAssignment>>(detailUrl ?? ""),
    enabled: detailUrl !== null,
  });
  const membersQuery = useQuery<PaginatedData<Member>>({
    queryKey: ["/api/members?page=1&limit=100"],
    queryFn: () => requestJson<PaginatedData<Member>>("/api/members?page=1&limit=100"),
    enabled: writable,
  });
  const proxiesQuery = useQuery<PaginatedData<ProxyWorker>>({
    queryKey: ["/api/proxy-workers?status=active&page=1&limit=100"],
    queryFn: () =>
      requestJson<PaginatedData<ProxyWorker>>(
        "/api/proxy-workers?status=active&page=1&limit=100",
      ),
    enabled: writable,
  });

  const run = useMutation({
    mutationFn: (action: { url: string; method: string; body?: unknown }) =>
      requestJson(action.url, {
        method: action.method,
        body: action.body === undefined ? undefined : JSON.stringify(action.body),
      }),
    retry: 0,
    onSuccess: async () => {
      toast.success("Assignment updated");
      setNote("");
      await invalidateStaffing(queryClient);
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });

  const shifts = (summaryQuery.data?.data ?? []).filter((shift) =>
    unassignedOnly ? shift.approved === null : true,
  );
  const selected = shifts.find((shift) => shift.id === selectedId) ?? null;
  const activeMembers = (membersQuery.data?.data ?? []).filter(
    (member) => member.status === "active",
  );
  const activeProxies = proxiesQuery.data?.data ?? [];

  function assigneeBody() {
    if (memberProfileId) {
      return {
        memberProfileId,
        decisionNote: note.trim() || null,
      };
    }

    return {
      proxyWorkerId,
      decisionNote: note.trim() || null,
    };
  }

  return (
    <section className="space-y-4 border-t pt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-medium">Assignments</h2>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={unassignedOnly}
            onChange={(event) => setUnassignedOnly(event.target.checked)}
          />
          Unassigned only
        </label>
      </div>
      {summaryQuery.isPending ? (
        <p className="text-sm text-muted-foreground">Loading assignments…</p>
      ) : summaryQuery.isError ? (
        <p className="text-sm text-destructive">{summaryQuery.error.message}</p>
      ) : shifts.length === 0 ? (
        <p className="text-sm text-muted-foreground">No scheduled shifts to assign.</p>
      ) : (
        <div className="grid gap-2">
          {shifts.map((shift) => (
            <button
              key={shift.id}
              type="button"
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-background p-3 text-left"
              onClick={() => setSelectedId(shift.id)}
            >
              <span>
                <span className="font-medium">
                  {shift.date} {shift.startTime}–{shift.endTime}
                </span>
                <span className="mt-1 block text-sm text-muted-foreground">
                  {shift.glovoAccountLabel}
                </span>
              </span>
              <span className="flex flex-wrap gap-2">
                {shift.approved ? (
                  <Badge variant="success">
                    {shift.approved.assigneeKind === "member"
                      ? shift.approved.memberName
                      : shift.approved.proxyDisplayName}
                  </Badge>
                ) : (
                  <Badge variant="outline">Unassigned</Badge>
                )}
                {shift.requestedCount > 0 ? (
                  <Badge variant="secondary">{shift.requestedCount} requests</Badge>
                ) : null}
              </span>
            </button>
          ))}
        </div>
      )}

      {selected ? (
        <div className="space-y-4 rounded-xl border p-4">
          <h3 className="font-medium">
            {selected.date} {selected.startTime}–{selected.endTime} · {selected.glovoAccountLabel}
          </h3>
          {detailQuery.isPending ? (
            <p className="text-sm text-muted-foreground">Loading shift history…</p>
          ) : detailQuery.isError ? (
            <p className="text-sm text-destructive">{detailQuery.error.message}</p>
          ) : (
            <div className="grid gap-2">
              {(detailQuery.data?.data ?? []).map((row) => (
                <div
                  key={row.id}
                  className="flex flex-col gap-2 rounded-md border p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="font-medium">{assigneeLabel(row)}</p>
                    <p className="text-sm text-muted-foreground">
                      {row.status}
                      {row.memberStatus === "inactive" ? " · inactive member" : ""}
                      {row.decisionNote ? ` · ${row.decisionNote}` : ""}
                    </p>
                  </div>
                  {writable ? (
                    <div className="flex flex-wrap gap-2">
                      {row.status === "requested" ? (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            disabled={
                              row.memberStatus === "inactive" ||
                              row.proxyStatus === "inactive" ||
                              run.isPending
                            }
                            onClick={() =>
                              run.mutate({
                                url: `/api/assignments/${row.id}/approve`,
                                method: "PATCH",
                                body: { decisionNote: note.trim() || null },
                              })
                            }
                          >
                            Approve
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={run.isPending}
                            onClick={() =>
                              run.mutate({
                                url: `/api/assignments/${row.id}/reject`,
                                method: "PATCH",
                                body: { decisionNote: note.trim() || null },
                              })
                            }
                          >
                            Reject
                          </Button>
                        </>
                      ) : null}
                      {row.status === "requested" || row.status === "approved" ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          disabled={run.isPending}
                          onClick={() =>
                            run.mutate({
                              url: `/api/assignments/${row.id}/cancel`,
                              method: "PATCH",
                              body: { decisionNote: note.trim() || null },
                            })
                          }
                        >
                          Cancel
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}

          {writable ? (
            <div className="grid gap-3 border-t pt-4">
              <Input
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Optional decision note"
                maxLength={500}
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <select
                  className={selectClassName}
                  value={memberProfileId}
                  onChange={(event) => {
                    setMemberProfileId(event.target.value);
                    if (event.target.value) {
                      setProxyWorkerId("");
                    }
                  }}
                >
                  <option value="">Active member</option>
                  {activeMembers.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name}
                    </option>
                  ))}
                </select>
                <select
                  className={selectClassName}
                  value={proxyWorkerId}
                  onChange={(event) => {
                    setProxyWorkerId(event.target.value);
                    if (event.target.value) {
                      setMemberProfileId("");
                    }
                  }}
                >
                  <option value="">Active proxy worker</option>
                  {activeProxies.map((worker) => (
                    <option key={worker.id} value={worker.id}>
                      {worker.displayName}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap gap-2">
                {selected.approved ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={run.isPending || (!memberProfileId && !proxyWorkerId)}
                    onClick={() =>
                      run.mutate({
                        url: `/api/assignments/${selected.approved?.assignmentId}/reassign`,
                        method: "POST",
                        body: assigneeBody(),
                      })
                    }
                  >
                    Reassign
                  </Button>
                ) : (
                  <Button
                    type="button"
                    disabled={run.isPending || (!memberProfileId && !proxyWorkerId)}
                    onClick={() =>
                      run.mutate({
                        url: `/api/shifts/${selected.id}/assignments`,
                        method: "POST",
                        body: assigneeBody(),
                      })
                    }
                  >
                    Assign
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              This week is closed. Assignment history is read-only.
            </p>
          )}
        </div>
      ) : null}
    </section>
  );
}
