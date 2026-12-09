"use client";

import { requestJson } from "@/app/dashboard/users/people-api";
import { formatEuros } from "@/app/dashboard/work-reports/work-reports-ui";
import {
  DateRangeFilter,
  isDashboardRange,
  rangeForPreset,
  type DashboardPreset,
} from "@/components/date-range-filter";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatCountedHours } from "@/lib/work-hours";
import type {
  UserMatrixResponse,
  UserMatrixRow,
  UserMatrixTab,
} from "@/schema/userSchema";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

const PAGE_SIZE = 10;
const initialRange = rangeForPreset("week");

function ReportStatusBadge({ status }: { status: string | null }) {
  if (!status) {
    return <Badge variant="outline">No report</Badge>;
  }

  if (status === "accepted") {
    return <Badge variant="success">Accepted</Badge>;
  }

  if (status === "rejected") {
    return <Badge variant="destructive">Rejected</Badge>;
  }

  if (status === "draft") {
    return <Badge variant="outline">Draft</Badge>;
  }

  return <Badge variant="secondary">Submitted</Badge>;
}

function AssignmentStatusBadge({ status }: { status: string }) {
  if (status === "approved") {
    return <Badge variant="success">Approved</Badge>;
  }

  if (status === "requested") {
    return <Badge variant="secondary">Requested</Badge>;
  }

  if (status === "rejected") {
    return <Badge variant="destructive">Rejected</Badge>;
  }

  return <Badge variant="outline" className="capitalize">
    {status}
  </Badge>;
}

function MatrixCard({ row }: { row: UserMatrixRow }) {
  const timeLabel =
    row.endDate !== row.date
      ? `${row.startTime}–${row.endTime} next day`
      : `${row.startTime}–${row.endTime}`;

  return (
    <article className="rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <p className="font-medium">{row.date}</p>
          <p className="text-sm text-muted-foreground">{timeLabel}</p>
          <p className="text-sm text-muted-foreground break-words">
            {row.glovoAccountLabel}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <AssignmentStatusBadge status={row.assignmentStatus} />
          <ReportStatusBadge status={row.reportStatus} />
        </div>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-muted-foreground">Hours</dt>
          <dd className="font-medium">{formatCountedHours(row.hours)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Income</dt>
          <dd className="font-medium">
            {row.incomeCents === null ? "—" : formatEuros(row.incomeCents)}
          </dd>
        </div>
      </dl>
    </article>
  );
}

function MatrixSkeleton() {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {Array.from({ length: 4 }, (_, index) => (
        <Skeleton key={index} className="h-36 rounded-lg" />
      ))}
    </div>
  );
}

export function UserMatrix({ id }: { id: string }) {
  const [preset, setPreset] = useState<DashboardPreset>("week");
  const [from, setFrom] = useState(initialRange.from);
  const [to, setTo] = useState(initialRange.to);
  const [tab, setTab] = useState<UserMatrixTab>("completed");
  const [page, setPage] = useState(1);

  const enabled = isDashboardRange(from, to);
  const url = enabled
    ? `/api/users/${id}/matrix?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&tab=${tab}&page=${page}&limit=${PAGE_SIZE}`
    : null;

  const query = useQuery<UserMatrixResponse>({
    queryKey: [url],
    queryFn: () => requestJson<UserMatrixResponse>(url!),
    enabled: Boolean(url),
    staleTime: 30_000,
  });

  const total = query.data?.meta.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasProfile =
    Boolean(query.data?.profile.memberProfileId) ||
    Boolean(query.data?.profile.proxyWorkerId);
  const showNoProfile =
    query.isSuccess &&
    !query.data.profile.memberProfileId &&
    !query.data.profile.proxyWorkerId;

  return (
    <section className="mt-5 space-y-4 rounded-xl border bg-card p-4 sm:p-5">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">Shift matrix</h2>
        <p className="text-sm text-muted-foreground">
          Completed and upcoming approved shifts for this user.
        </p>
      </div>

      <DateRangeFilter
        preset={preset}
        from={from}
        to={to}
        onPreset={(nextPreset, nextFrom, nextTo) => {
          setPreset(nextPreset);
          setFrom(nextFrom);
          setTo(nextTo);
          setPage(1);
        }}
        onFrom={(value) => {
          setPreset("custom");
          setFrom(value);
          setPage(1);
        }}
        onTo={(value) => {
          setPreset("custom");
          setTo(value);
          setPage(1);
        }}
      />

      {!enabled ? (
        <p className="text-sm text-destructive">
          Enter a start date on or before the end date.
        </p>
      ) : null}

      <Tabs
        value={tab}
        onValueChange={(value) => {
          setTab(value === "upcoming" ? "upcoming" : "completed");
          setPage(1);
        }}
        className="gap-4"
      >
        <TabsList className="grid h-11 w-full grid-cols-2 rounded-xl bg-muted/80 p-1">
          <TabsTrigger
            value="completed"
            className="h-9 rounded-lg px-2 text-sm data-[state=active]:bg-background data-[state=active]:shadow-sm"
          >
            Completed
          </TabsTrigger>
          <TabsTrigger
            value="upcoming"
            className="h-9 rounded-lg px-2 text-sm data-[state=active]:bg-background data-[state=active]:shadow-sm"
          >
            Upcoming
          </TabsTrigger>
        </TabsList>

        <TabsContent value={tab} className="mt-0 space-y-4 focus-visible:outline-none">
          {query.isLoading && enabled ? <MatrixSkeleton /> : null}
          {query.isError ? (
            <p className="text-sm text-destructive">{query.error.message}</p>
          ) : null}
          {showNoProfile ? (
            <p className="rounded-lg border border-dashed bg-muted/30 px-3 py-8 text-center text-sm text-muted-foreground">
              No shift profile linked
            </p>
          ) : null}
          {query.isSuccess && hasProfile && query.data.data.length === 0 ? (
            <p className="rounded-lg border border-dashed bg-muted/30 px-3 py-8 text-center text-sm text-muted-foreground">
              {tab === "upcoming"
                ? "No upcoming shifts in this range."
                : "No completed shifts in this range."}
            </p>
          ) : null}
          {query.isSuccess && hasProfile && query.data.data.length > 0 ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                {query.data.data.map((row) => (
                  <MatrixCard key={row.id} row={row} />
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground">
                  Page {page} of {totalPages} · {total} total
                </p>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={page <= 1 || query.isFetching}
                    onClick={() => setPage((current) => Math.max(1, current - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={page >= totalPages || query.isFetching}
                    onClick={() =>
                      setPage((current) => Math.min(totalPages, current + 1))
                    }
                  >
                    Next
                  </Button>
                </div>
              </div>
            </>
          ) : null}
        </TabsContent>
      </Tabs>
    </section>
  );
}
