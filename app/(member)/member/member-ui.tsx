"use client";

import { requestJson } from "@/app/dashboard/schedules/schedules-api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { signOut } from "@/lib/auth-client";
import type { MemberWeekDetail, MemberWeekSummary, ShiftAvailability } from "@/schema/assignmentSchema";
import type { PaginatedData } from "@/lib/dataTypes";
import { formatCalendarDate } from "@/lib/madrid-time";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LogOut } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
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

export function MemberHeader({ name }: { name: string }) {
  const router = useRouter();

  return (
    <header className="border-b bg-background">
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
        <div>
          <p className="text-sm text-muted-foreground">Rider shifts</p>
          <p className="font-medium">{name}</p>
        </div>
        <nav className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" asChild>
            <Link href="/member">Home</Link>
          </Button>
          <Button variant="ghost" asChild>
            <Link href="/member#weeks">Weeks</Link>
          </Button>
          <Button variant="ghost" asChild>
            <Link href="/member/assignments">My assignments</Link>
          </Button>
          <Button variant="ghost" asChild>
            <Link href="/member/reports">Reports</Link>
          </Button>
          <Button variant="ghost" asChild>
            <Link href="/profile">Profile</Link>
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              void signOut({
                fetchOptions: {
                  onSuccess: () => {
                    router.push("/auth/sign-in");
                    router.refresh();
                  },
                  onError: (context) => {
                    toast.error(context.error.message);
                  },
                },
              });
            }}
          >
            <LogOut />
            Sign out
          </Button>
        </nav>
      </div>
    </header>
  );
}

export function AvailabilityBadge({ availability }: { availability: ShiftAvailability }) {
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
  status: "requested" | "approved" | "rejected" | "cancelled";
}) {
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

export function MemberWeeks() {
  const url = `${memberShiftPrefix}/weeks?page=1&limit=20`;
  const query = useQuery<PaginatedData<MemberWeekSummary>>({
    queryKey: [url],
    queryFn: () => requestJson<PaginatedData<MemberWeekSummary>>(url),
  });

  if (query.isPending) {
    return <p className="text-sm text-muted-foreground">Loading weeks…</p>;
  }

  if (query.isError) {
    return <p className="text-sm text-destructive">{query.error.message}</p>;
  }

  if (query.data.data.length === 0) {
    return <p className="text-sm text-muted-foreground">No published weeks yet.</p>;
  }

  return (
    <div className="grid gap-3">
      {query.data.data.map((week) => (
        <Link
          key={week.id}
          href={`/member/weeks/${week.id}`}
          className="rounded-xl border bg-card p-4 transition-colors hover:bg-accent"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-medium">
              {formatCalendarDate(week.weekStart)} – {formatCalendarDate(week.weekEnd)}
            </p>
            <Badge variant={week.status === "published" ? "success" : "outline"}>
              {week.status === "published" ? "Published" : "Closed"}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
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
      requestJson(`${memberShiftPrefix}/shifts/${shiftId}/requests`, { method: "POST" }),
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
    return <p className="text-sm text-muted-foreground">Loading shifts…</p>;
  }

  if (query.isError) {
    return <p className="text-sm text-destructive">{query.error.message}</p>;
  }

  const week = query.data;

  return (
    <div className="space-y-4">
      <div>
        <Button variant="outline" asChild>
          <Link href="/member#weeks">All weeks</Link>
        </Button>
        <h1 className="mt-4 text-2xl font-medium">
          {formatCalendarDate(week.weekStart)} – {formatCalendarDate(week.weekEnd)}
        </h1>
        <p className="text-sm text-muted-foreground">Times use Europe/Madrid.</p>
      </div>
      {week.shifts.length === 0 ? (
        <p className="text-sm text-muted-foreground">No scheduled shifts this week.</p>
      ) : (
        <div className="grid gap-3">
          {week.shifts.map((shift) => (
            <article key={shift.id} className="rounded-xl border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-medium">
                    {shift.date} {shift.startTime}–{shift.endTime}
                    {shift.endDate !== shift.date ? " next day" : ""}
                  </p>
                  <p className="text-sm text-muted-foreground">{shift.glovoAccountLabel}</p>
                </div>
                <AvailabilityBadge availability={shift.availability} />
              </div>
              {week.profileStatus === "active" && shift.availability === "available" ? (
                <Button
                  className="mt-3"
                  isLoading={requestShift.isPending}
                  onClick={() => requestShift.mutate(shift.id)}
                >
                  Request shift
                </Button>
              ) : null}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
