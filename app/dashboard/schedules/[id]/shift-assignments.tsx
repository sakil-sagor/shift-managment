"use client";

import { requestJson } from "@/app/dashboard/schedules/schedules-api";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import type { PaginatedData } from "@/lib/dataTypes";
import { cn } from "@/lib/utils";
import { formatWeekdayDate } from "@/lib/madrid-time";
import type {
  AdminAssignment,
  AssignmentSummaryShift,
} from "@/schema/assignmentSchema";
import type { Member } from "@/schema/memberSchema";
import type { ProxyWorker } from "@/schema/proxyWorkerSchema";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useEffect, useState } from "react";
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

function statusBadge(status: AdminAssignment["status"]) {
  if (status === "approved") {
    return <Badge variant="success">Approved</Badge>;
  }

  if (status === "requested") {
    return <Badge variant="secondary">Requested</Badge>;
  }

  if (status === "rejected") {
    return <Badge variant="destructive">Rejected</Badge>;
  }

  return <Badge variant="outline">Cancelled</Badge>;
}

function shiftHeading(shift: AssignmentSummaryShift): string {
  const span =
    shift.endDate === shift.date
      ? `${shift.startTime}–${shift.endTime}`
      : `${shift.startTime}–${shift.endTime} next day`;

  return `${formatWeekdayDate(shift.date)} · ${span}`;
}

function eurosToCents(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
    return null;
  }
  const [whole, fraction = ""] = trimmed.split(".");
  const cents = Number(whole) * 100 + Number((fraction + "00").slice(0, 2));
  return Number.isInteger(cents) && cents > 0 ? cents : null;
}

function formatRate(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) {
    return "No hourly rate";
  }
  return `€${(cents / 100).toFixed(2)}/hr`;
}

export function ShiftStaffingSheet({
  open,
  onOpenChange,
  weekStatus,
  shift,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  weekStatus: "published" | "closed";
  shift: AssignmentSummaryShift | null;
}) {
  const queryClient = useQueryClient();
  const [memberProfileId, setMemberProfileId] = useState("");
  const [proxyWorkerId, setProxyWorkerId] = useState("");
  const [hourlyRateEuros, setHourlyRateEuros] = useState("");
  const [note, setNote] = useState("");
  const writable = weekStatus === "published";
  const shiftId = shift?.id ?? null;

  useEffect(() => {
    if (!open) {
      setMemberProfileId("");
      setProxyWorkerId("");
      setHourlyRateEuros("");
      setNote("");
    }
  }, [open, shiftId]);

  const detailUrl = shiftId
    ? `/api/assignments?shiftId=${shiftId}&page=1&limit=100`
    : null;
  const detailQuery = useQuery<PaginatedData<AdminAssignment>>({
    queryKey: [detailUrl ?? "/api/assignments"],
    queryFn: () => requestJson<PaginatedData<AdminAssignment>>(detailUrl ?? ""),
    enabled: open && detailUrl !== null,
  });
  const membersQuery = useQuery<PaginatedData<Member>>({
    queryKey: ["/api/members?page=1&limit=100"],
    queryFn: () =>
      requestJson<PaginatedData<Member>>("/api/members?page=1&limit=100"),
    enabled: open && writable,
  });
  const proxiesQuery = useQuery<PaginatedData<ProxyWorker>>({
    queryKey: ["/api/proxy-workers?status=active&page=1&limit=100"],
    queryFn: () =>
      requestJson<PaginatedData<ProxyWorker>>(
        "/api/proxy-workers?status=active&page=1&limit=100",
      ),
    enabled: open && writable,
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
      setHourlyRateEuros("");
      await invalidateStaffing(queryClient);
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });

  const activeMembers = (membersQuery.data?.data ?? []).filter(
    (member) => member.status === "active",
  );
  const activeProxies = proxiesQuery.data?.data ?? [];
  const history = detailQuery.data?.data ?? [];

  function assigneeBody() {
    if (memberProfileId) {
      return {
        memberProfileId,
        decisionNote: note.trim() || null,
      };
    }

    const hourlyRateCents = eurosToCents(hourlyRateEuros);
    if (hourlyRateCents === null) {
      toast.error("Enter a valid hourly rate in euros, for example 10.00.");
      return null;
    }

    return {
      proxyWorkerId,
      hourlyRateCents,
      decisionNote: note.trim() || null,
    };
  }

  function submitAssign(url: string, method: string) {
    const body = assigneeBody();
    if (!body) {
      return;
    }
    run.mutate({ url, method, body });
  }

  return (
    <Drawer
      direction="right"
      open={open}
      onOpenChange={onOpenChange}
      dismissible={!run.isPending}
    >
      <DrawerContent
        side="right"
        className="h-full w-full max-w-full sm:max-w-lg"
        aria-describedby={undefined}
      >
        <DrawerHeader className="h-auto min-h-16 gap-2 py-4">
          <div className="min-w-0 flex-1 space-y-1">
            <DrawerTitle className="truncate text-base sm:text-lg">
              {shift ? shiftHeading(shift) : "Staffing"}
            </DrawerTitle>
            <DrawerDescription className="truncate">
              {shift?.glovoAccountLabel ?? "Shift staffing"}
            </DrawerDescription>
          </div>
          <DrawerClose
            className={cn(buttonVariants({ variant: "secondary", size: "icon" }))}
            disabled={run.isPending}
          >
            <X />
          </DrawerClose>
        </DrawerHeader>

        {!shift ? null : (
          <ScrollArea className="min-h-0 flex-1">
            <div className="space-y-5 px-6 py-5">
              <div className="flex flex-wrap gap-2">
                {shift.approved ? (
                  <Badge variant="success">
                    Assigned ·{" "}
                    {shift.approved.assigneeKind === "member"
                      ? shift.approved.memberName
                      : `${shift.approved.proxyDisplayName} · ${formatRate(shift.approved.hourlyRateCents)}`}
                  </Badge>
                ) : (
                  <Badge variant="outline">Unassigned</Badge>
                )}
                {shift.requestedCount > 0 ? (
                  <Badge variant="secondary">
                    {shift.requestedCount}{" "}
                    {shift.requestedCount === 1 ? "request" : "requests"}
                  </Badge>
                ) : null}
                {!writable ? (
                  <Badge variant="outline">Read-only</Badge>
                ) : null}
              </div>

              <section className="space-y-3">
                <h3 className="text-sm font-medium">Assignment history</h3>
                {detailQuery.isPending ? (
                  <p className="text-sm text-muted-foreground">
                    Loading shift history…
                  </p>
                ) : detailQuery.isError ? (
                  <p className="text-sm text-destructive">
                    {detailQuery.error.message}
                  </p>
                ) : history.length === 0 ? (
                  <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
                    No requests or assignments for this shift yet.
                  </p>
                ) : (
                  <div className="grid gap-2">
                    {history.map((row) => (
                      <div
                        key={row.id}
                        className="space-y-3 rounded-lg border bg-card p-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-medium">{assigneeLabel(row)}</p>
                            <p className="text-sm text-muted-foreground">
                              {row.assigneeKind === "member"
                                ? "Member"
                                : `Proxy worker · ${formatRate(row.hourlyRateCents)}`}
                              {row.memberStatus === "inactive"
                                ? " · inactive member"
                                : ""}
                              {row.proxyStatus === "inactive"
                                ? " · inactive proxy"
                                : ""}
                            </p>
                            {row.decisionNote ? (
                              <p className="mt-1 text-sm">{row.decisionNote}</p>
                            ) : null}
                          </div>
                          {statusBadge(row.status)}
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
                                      body: {
                                        decisionNote: note.trim() || null,
                                      },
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
                                      body: {
                                        decisionNote: note.trim() || null,
                                      },
                                    })
                                  }
                                >
                                  Reject
                                </Button>
                              </>
                            ) : null}
                            {row.status === "requested" ||
                            row.status === "approved" ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="destructive"
                                disabled={run.isPending}
                                onClick={() =>
                                  run.mutate({
                                    url: `/api/assignments/${row.id}/cancel`,
                                    method: "PATCH",
                                    body: {
                                      decisionNote: note.trim() || null,
                                    },
                                  })
                                }
                              >
                                Cancel
                              </Button>
                            ) : null}
                            {row.status === "approved" &&
                            row.assigneeKind === "proxy" &&
                            row.hourlyRateCents === null ? (
                              <Button
                                type="button"
                                size="sm"
                                disabled={
                                  run.isPending || !hourlyRateEuros.trim()
                                }
                                onClick={() => {
                                  const hourlyRateCents =
                                    eurosToCents(hourlyRateEuros);
                                  if (hourlyRateCents === null) {
                                    toast.error(
                                      "Enter a valid hourly rate in euros, for example 10.00.",
                                    );
                                    return;
                                  }
                                  run.mutate({
                                    url: `/api/assignments/${row.id}/proxy-rate`,
                                    method: "PATCH",
                                    body: { hourlyRateCents },
                                  });
                                }}
                              >
                                Save hourly rate
                              </Button>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {writable ? (
                <>
                  <Separator />
                  <section className="space-y-3">
                    <h3 className="text-sm font-medium">
                      {shift.approved ? "Reassign rider" : "Assign rider"}
                    </h3>
                    <p className="text-sm text-muted-foreground">
                      Choose one active member or one active proxy worker. The
                      optional note is stored with the decision.
                    </p>
                    <Input
                      value={note}
                      onChange={(event) => setNote(event.target.value)}
                      placeholder="Optional decision note"
                      maxLength={500}
                    />
                    <div className="grid gap-3">
                      <label className="space-y-1.5 text-sm">
                        <span className="font-medium">Member</span>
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
                          <option value="">Select active member</option>
                          {activeMembers.map((member) => (
                            <option key={member.id} value={member.id}>
                              {member.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="space-y-1.5 text-sm">
                        <span className="font-medium">Proxy worker</span>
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
                          <option value="">Select active proxy worker</option>
                          {activeProxies.map((worker) => (
                            <option key={worker.id} value={worker.id}>
                              {worker.displayName}
                            </option>
                          ))}
                        </select>
                      </label>
                      {proxyWorkerId ||
                      (shift.approved?.assigneeKind === "proxy" &&
                        shift.approved.hourlyRateCents === null) ? (
                        <label className="space-y-1.5 text-sm">
                          <span className="font-medium">Hourly rate (EUR)</span>
                          <Input
                            inputMode="decimal"
                            placeholder="10.00"
                            value={hourlyRateEuros}
                            onChange={(event) =>
                              setHourlyRateEuros(event.target.value)
                            }
                          />
                        </label>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {shift.approved ? (
                        <Button
                          type="button"
                          variant="outline"
                          disabled={
                            run.isPending ||
                            (!memberProfileId && !proxyWorkerId)
                          }
                          onClick={() =>
                            submitAssign(
                              `/api/assignments/${shift.approved?.assignmentId}/reassign`,
                              "POST",
                            )
                          }
                        >
                          Reassign
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          disabled={
                            run.isPending ||
                            (!memberProfileId && !proxyWorkerId)
                          }
                          onClick={() =>
                            submitAssign(
                              `/api/shifts/${shift.id}/assignments`,
                              "POST",
                            )
                          }
                        >
                          Assign
                        </Button>
                      )}
                    </div>
                  </section>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">
                  This week is closed. Assignment history is read-only.
                </p>
              )}
            </div>
          </ScrollArea>
        )}
      </DrawerContent>
    </Drawer>
  );
}
