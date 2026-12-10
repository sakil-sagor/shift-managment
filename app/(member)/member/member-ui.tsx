"use client";

import { formatShiftTimeRange } from "@/app/(member)/member/my-schedule/assignment-display";
import { requestJson } from "@/app/dashboard/schedules/schedules-api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { PaginatedData } from "@/lib/dataTypes";
import { formatCalendarDate, formatWeekdayDate } from "@/lib/madrid-time";
import {
  countedHoursFromRange,
  formatCountedHours,
} from "@/lib/work-hours";
import type {
  MemberWeekDetail,
  MemberWeekSummary,
  ShiftAvailability,
} from "@/schema/assignmentSchema";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";

export const memberShiftPrefix = "/api/member-shifts";

export function invalidateMemberShiftQueries(
  queryClient: ReturnType<typeof useQueryClient>,
) {
  return queryClient.invalidateQueries({
    predicate: (query) => {
      const key = query.queryKey[0];
      return typeof key === "string" && key.startsWith(memberShiftPrefix);
    },
  });
}

export function AvailabilityBadge({
  availability,
}: {
  availability: ShiftAvailability;
}) {
  if (availability === "approved") {
    return <Badge variant="success">Approved</Badge>;
  }

  if (availability === "requested") {
    return <Badge variant="secondary">Requested</Badge>;
  }

  if (availability === "filled") {
    return <Badge variant="outline">Filled</Badge>;
  }

  if (availability === "blocked") {
    return <Badge variant="outline">Overlaps your shift</Badge>;
  }

  if (availability === "unavailable") {
    return <Badge variant="outline">Unavailable</Badge>;
  }

  return <Badge>Available</Badge>;
}

export function AssignmentStatusBadge({
  status,
}: {
  status: "requested" | "approved" | "rejected" | "cancelled" | "completed";
}) {
  if (status === "completed") {
    return <Badge variant="outline">Completed</Badge>;
  }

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

function EmptyState({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="rounded-lg border border-dashed bg-muted/30 px-3 py-8 text-center">
      <p className="text-sm font-medium">{title}</p>
      <p className="mt-1 text-sm text-muted-foreground">{description}</p>
    </div>
  );
}

function ListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="grid gap-2">
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="rounded-lg border bg-card p-3">
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-5 w-16" />
          </div>
          <Skeleton className="mt-2 h-3.5 w-24" />
        </div>
      ))}
    </div>
  );
}

export function MemberWeeks() {
  const url = `${memberShiftPrefix}/weeks?page=1&limit=20&status=published`;
  const query = useQuery<PaginatedData<MemberWeekSummary>>({
    queryKey: [url],
    queryFn: () => requestJson<PaginatedData<MemberWeekSummary>>(url),
  });

  if (query.isPending) {
    return <ListSkeleton />;
  }

  if (query.isError) {
    return (
      <div className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm text-destructive">
        {query.error.message}
      </div>
    );
  }

  if (query.data.data.length === 0) {
    return (
      <EmptyState
        title="No published weeks"
        description="When a schedule is published, it will appear here for shift requests."
      />
    );
  }

  return (
    <div className="grid gap-2">
      {query.data.data.map((week) => (
        <Link
          key={week.id}
          href={`/member/weeks/${week.id}`}
          className="rounded-lg border bg-card p-3 transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <div className="flex min-w-0 items-center justify-between gap-2">
            <p className="min-w-0 truncate text-sm font-medium">
              {formatCalendarDate(week.weekStart)} –{" "}
              {formatCalendarDate(week.weekEnd)}
            </p>
            <Badge variant="success" className="shrink-0">
              Published
            </Badge>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {week.scheduledShiftCount} scheduled{" "}
            {week.scheduledShiftCount === 1 ? "shift" : "shifts"}
          </p>
        </Link>
      ))}
    </div>
  );
}

export function MemberWeek({ id }: { id: string }) {
  const queryClient = useQueryClient();
  const url = `${memberShiftPrefix}/weeks/${id}`;
  const query = useQuery<MemberWeekDetail>({
    queryKey: [url],
    queryFn: () => requestJson<MemberWeekDetail>(url),
  });
  const requestShift = useMutation({
    mutationFn: (shiftId: string) =>
      requestJson(`${memberShiftPrefix}/shifts/${shiftId}/requests`, {
        method: "POST",
      }),
    retry: 0,
    onSuccess: async () => {
      toast.success("Shift requested");
      await invalidateMemberShiftQueries(queryClient);
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });

  if (query.isPending) {
    return (
      <div className="mx-auto w-full max-w-6xl space-y-4">
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-7 w-56" />
        <ListSkeleton rows={4} />
      </div>
    );
  }

  if (query.isError) {
    return (
      <div className="mx-auto w-full max-w-6xl">
        <div className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm text-destructive">
          {query.error.message}
        </div>
      </div>
    );
  }

  const week = query.data;
  const canRequest = week.profileStatus === "active";

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5">
      <header className="space-y-3 border-b pb-4">
        <Button variant="outline" size="sm" asChild>
          <Link href="/member/my-schedule">
            <ArrowLeft className="size-4" aria-hidden />
            All Schedule
          </Link>
        </Button>
        <div className="space-y-1.5">
          <div className="flex min-w-0 items-center justify-between gap-2">
            <h1 className="min-w-0 text-xl font-semibold tracking-tight sm:text-2xl">
              {formatCalendarDate(week.weekStart)} –{" "}
              {formatCalendarDate(week.weekEnd)}
            </h1>
            <Badge
              variant={week.status === "published" ? "success" : "outline"}
              className="shrink-0"
            >
              {week.status === "published" ? "Published" : "Closed"}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground sm:text-sm">
            {week.scheduledShiftCount} scheduled{" "}
            {week.scheduledShiftCount === 1 ? "shift" : "shifts"} · Times use
            Europe/Madrid.
          </p>
        </div>
      </header>

      {week.shifts.length === 0 ? (
        <EmptyState
          title="No scheduled shifts"
          description="This week has no scheduled shifts to request."
        />
      ) : (
        <div className="grid gap-2">
          {week.shifts.map((shift) => {
            const showRequest =
              canRequest && shift.availability === "available";

            return (
              <article
                key={shift.id}
                className="rounded-lg border bg-card p-3"
              >
                <div className="flex min-w-0 items-center justify-between gap-2">
                  <p className="min-w-0 truncate text-sm font-medium">
                    {formatWeekdayDate(shift.date)}
                  </p>
                  <AvailabilityBadge availability={shift.availability} />
                </div>
                <p className="mt-1 text-sm font-medium tabular-nums">
                  {formatShiftTimeRange(
                    shift.startTime,
                    shift.endTime,
                    shift.date,
                    shift.endDate,
                  )}{" "}
                  <span className="font-normal text-muted-foreground">
                    ·{" "}
                    {formatCountedHours(
                      countedHoursFromRange(
                        new Date(shift.startsAt),
                        new Date(shift.endsAt),
                      ),
                    )}{" "}
                    h
                  </span>
                </p>
                <p className="mt-0.5 text-xs break-words text-muted-foreground">
                  {shift.glovoAccountLabel}
                </p>

                {showRequest ? (
                  <Button
                    className="mt-2.5 w-full sm:w-auto"
                    size="sm"
                    isLoading={requestShift.isPending}
                    onClick={() => requestShift.mutate(shift.id)}
                  >
                    Request shift
                  </Button>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
