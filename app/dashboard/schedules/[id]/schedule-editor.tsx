"use client";

import { ShiftStaffingSheet } from "./shift-assignments";
import { ScheduleStatusBadge } from "@/app/dashboard/schedules/schedule-status";
import {
  activeAccountsQueryKey,
  fetchActiveAccounts,
  requestJson,
  schedulesQueryPrefix,
} from "@/app/dashboard/schedules/schedules-api";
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
import {
  Form,
  FormControl,
  FormField,
  FormFieldset,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTime } from "@/lib/date-format";
import {
  dateOnlyToUtcDate,
  formatCalendarDate,
  formatWeekdayDate,
  weekDates,
} from "@/lib/madrid-time";
import { cn } from "@/lib/utils";
import type { AssignmentSummaryShift } from "@/schema/assignmentSchema";
import type { GlovoAccount } from "@/schema/glovoAccountSchema";
import {
  shiftFormSchema,
  type ScheduleDetail,
  type ScheduleShift,
  type ShiftFormValues,
} from "@/schema/scheduleSchema";
import { yupResolver } from "@hookform/resolvers/yup";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  CalendarDays,
  Pencil,
  Plus,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

const selectClassName =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50";

const emptyShiftForm: ShiftFormValues = {
  glovoAccountId: "",
  date: "",
  startTime: "",
  endTime: "",
  status: "scheduled",
};

type ShiftDialog =
  | { mode: "create"; date: string }
  | { mode: "edit"; shift: ScheduleShift };

function invalidateScheduleQueries(
  queryClient: ReturnType<typeof useQueryClient>,
) {
  return queryClient.invalidateQueries({
    predicate: (query) => {
      const key = query.queryKey[0];
      return typeof key === "string" && key.startsWith(schedulesQueryPrefix);
    },
  });
}

const ScheduleEditor = ({ id }: { id: string }) => {
  const router = useRouter();
  const queryClient = useQueryClient();
  const dayRefs = useRef<Record<string, HTMLElement | null>>({});
  const [focusedDay, setFocusedDay] = useState<string | null>(null);
  const [shiftDialog, setShiftDialog] = useState<ShiftDialog | null>(null);
  const [deleteShift, setDeleteShift] = useState<ScheduleShift | null>(null);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [unassignedOnly, setUnassignedOnly] = useState(false);
  const [staffingShiftId, setStaffingShiftId] = useState<string | null>(null);

  const scheduleQuery = useQuery<ScheduleDetail>({
    queryKey: [`${schedulesQueryPrefix}/${id}`],
    queryFn: () => requestJson<ScheduleDetail>(`${schedulesQueryPrefix}/${id}`),
  });

  const accountsQuery = useQuery<GlovoAccount[]>({
    queryKey: [activeAccountsQueryKey],
    queryFn: fetchActiveAccounts,
    enabled:
      scheduleQuery.data?.status === "draft" ||
      scheduleQuery.data?.status === "published",
  });

  const summaryUrl = `/api/schedules/${id}/assignment-summary`;
  const summaryQuery = useQuery<{ data: AssignmentSummaryShift[] }>({
    queryKey: [summaryUrl],
    queryFn: () => requestJson<{ data: AssignmentSummaryShift[] }>(summaryUrl),
    enabled:
      scheduleQuery.data?.status === "published" ||
      scheduleQuery.data?.status === "closed",
  });

  const shiftForm = useForm<ShiftFormValues>({
    resolver: yupResolver(shiftFormSchema),
    defaultValues: emptyShiftForm,
  });

  useEffect(() => {
    if (!shiftDialog) {
      return;
    }

    if (shiftDialog.mode === "create") {
      shiftForm.reset({ ...emptyShiftForm, date: shiftDialog.date });
      return;
    }

    shiftForm.reset({
      glovoAccountId: shiftDialog.shift.glovoAccountId,
      date: shiftDialog.shift.date,
      startTime: shiftDialog.shift.startTime,
      endTime: shiftDialog.shift.endTime,
      status: shiftDialog.shift.status,
    });
  }, [shiftDialog, shiftForm]);

  const saveShift = useMutation({
    mutationFn: (values: ShiftFormValues) => {
      if (!shiftDialog) {
        throw new Error("Choose a shift to save");
      }

      if (shiftDialog.mode === "create") {
        return requestJson<ScheduleShift>(`${schedulesQueryPrefix}/${id}/shifts`, {
          method: "POST",
          body: JSON.stringify({
            glovoAccountId: values.glovoAccountId,
            date: values.date,
            startTime: values.startTime,
            endTime: values.endTime,
          }),
        });
      }

      return requestJson<ScheduleShift>(
        `${schedulesQueryPrefix}/${id}/shifts/${shiftDialog.shift.id}`,
        {
          method: "PUT",
          body: JSON.stringify(values),
        },
      );
    },
    retry: 0,
    onSuccess: async () => {
      toast.success(shiftDialog?.mode === "edit" ? "Shift updated" : "Shift added");
      setShiftDialog(null);
      shiftForm.reset(emptyShiftForm);
      await invalidateScheduleQueries(queryClient);
    },
    onError: (mutationError: Error) => {
      toast.error(mutationError.message);
    },
  });

  const removeShift = useMutation({
    mutationFn: (shiftId: string) =>
      requestJson<ScheduleShift>(
        `${schedulesQueryPrefix}/${id}/shifts/${shiftId}`,
        { method: "DELETE" },
      ),
    retry: 0,
    onSuccess: async () => {
      toast.success("Shift deleted");
      setDeleteShift(null);
      await invalidateScheduleQueries(queryClient);
    },
    onError: (mutationError: Error) => {
      toast.error(mutationError.message);
    },
  });

  const publishSchedule = useMutation({
    mutationFn: () =>
      requestJson<ScheduleDetail>(`${schedulesQueryPrefix}/${id}/publish`, {
        method: "PATCH",
      }),
    retry: 0,
    onSuccess: async () => {
      toast.success("Schedule published");
      setConfirmPublish(false);
      await invalidateScheduleQueries(queryClient);
    },
    onError: (mutationError: Error) => {
      toast.error(mutationError.message);
    },
  });

  const closeSchedule = useMutation({
    mutationFn: () =>
      requestJson<ScheduleDetail>(`${schedulesQueryPrefix}/${id}/close`, {
        method: "PATCH",
      }),
    retry: 0,
    onSuccess: async () => {
      toast.success("Schedule closed");
      setConfirmClose(false);
      await invalidateScheduleQueries(queryClient);
    },
    onError: (mutationError: Error) => {
      toast.error(mutationError.message);
    },
  });

  const deleteSchedule = useMutation({
    mutationFn: () =>
      requestJson<{ id: string; deleted: true }>(`${schedulesQueryPrefix}/${id}`, {
        method: "DELETE",
      }),
    retry: 0,
    onSuccess: async () => {
      toast.success("Schedule deleted");
      setConfirmDelete(false);
      await invalidateScheduleQueries(queryClient);
      router.push("/dashboard/schedules");
    },
    onError: (mutationError: Error) => {
      toast.error(mutationError.message);
    },
  });

  const schedule = scheduleQuery.data;
  const editable =
    schedule?.status === "draft" || schedule?.status === "published";
  const staffingEnabled =
    schedule?.status === "published" || schedule?.status === "closed";
  const busy =
    saveShift.isPending ||
    removeShift.isPending ||
    publishSchedule.isPending ||
    closeSchedule.isPending ||
    deleteSchedule.isPending;
  const dates = schedule ? weekDates(schedule.weekStart) : [];
  const accountOptions = accountOptionsFor(accountsQuery.data ?? [], shiftDialog);

  const staffingByShiftId = useMemo(() => {
    const map = new Map<string, AssignmentSummaryShift>();
    for (const row of summaryQuery.data?.data ?? []) {
      map.set(row.id, row);
    }
    return map;
  }, [summaryQuery.data]);

  const staffingShift = useMemo((): AssignmentSummaryShift | null => {
    if (!staffingShiftId || !schedule) {
      return null;
    }

    const fromSummary = staffingByShiftId.get(staffingShiftId);
    if (fromSummary) {
      return fromSummary;
    }

    const fromSchedule = schedule.shifts.find(
      (shift) => shift.id === staffingShiftId,
    );
    if (!fromSchedule) {
      return null;
    }

    return {
      id: fromSchedule.id,
      glovoAccountLabel: fromSchedule.glovoAccountLabel,
      startsAt: fromSchedule.startsAt,
      endsAt: fromSchedule.endsAt,
      date: fromSchedule.date,
      endDate: fromSchedule.endDate,
      startTime: fromSchedule.startTime,
      endTime: fromSchedule.endTime,
      approved: null,
      requestedCount: 0,
    };
  }, [staffingShiftId, schedule, staffingByShiftId]);

  const staffingStats = useMemo(() => {
    const rows = summaryQuery.data?.data ?? [];
    const unassigned = rows.filter((row) => row.approved === null).length;
    const requested = rows.reduce((sum, row) => sum + row.requestedCount, 0);
    return { total: rows.length, unassigned, requested };
  }, [summaryQuery.data]);

  const scheduledShiftCount =
    schedule?.shifts.filter((shift) => shift.status === "scheduled").length ?? 0;
  const inactiveAccountShifts =
    schedule?.shifts.filter(
      (shift) =>
        shift.status === "scheduled" && shift.glovoAccountStatus === "inactive",
    ).length ?? 0;

  useEffect(() => {
    if (!schedule || focusedDay) {
      return;
    }

    setFocusedDay(schedule.weekStart);
  }, [schedule, focusedDay]);

  function scrollToDay(date: string) {
    setFocusedDay(date);
    dayRefs.current[date]?.scrollIntoView({
      behavior: "smooth",
      inline: "center",
      block: "nearest",
    });
  }

  function openStaffing(shift: ScheduleShift) {
    if (!staffingEnabled) {
      return;
    }

    setStaffingShiftId(shift.id);
  }

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <Button
          variant="outline"
          onClick={() => router.push("/dashboard/schedules")}
        >
          <ArrowLeft />
          <span>Schedules</span>
        </Button>
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">Week schedule</p>
          <p className="truncate text-sm font-medium">
            {schedule
              ? `${formatCalendarDate(schedule.weekStart)} – ${formatCalendarDate(schedule.weekEnd)}`
              : "Loading…"}
          </p>
        </div>
      </div>

      {scheduleQuery.isPending ? (
        <EditorSkeleton />
      ) : scheduleQuery.isError ? (
        <div className="rounded-xl border bg-card p-4 sm:p-6">
          <p className="rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {scheduleQuery.error instanceof Error
              ? scheduleQuery.error.message
              : "Could not load schedule"}
          </p>
        </div>
      ) : schedule ? (
        <div className="space-y-5">
          <header className="rounded-xl border bg-card p-4 sm:p-6">
            <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-3">
                  <h1 className="text-2xl font-medium tracking-tight">
                    {formatCalendarDate(schedule.weekStart)} –{" "}
                    {formatCalendarDate(schedule.weekEnd)}
                  </h1>
                  <ScheduleStatusBadge status={schedule.status} />
                </div>
                <p className="max-w-2xl text-sm text-muted-foreground">
                  Europe/Madrid calendar week. Edit shifts while draft or
                  published. Publish to open staffing, then click a shift to
                  assign riders. Closed weeks are read-only.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Badge variant="secondary">
                    <CalendarDays className="size-3.5" />
                    {schedule.shiftCount}{" "}
                    {schedule.shiftCount === 1 ? "shift" : "shifts"}
                  </Badge>
                  <Badge variant="secondary">
                    {schedule.accountCount}{" "}
                    {schedule.accountCount === 1 ? "account" : "accounts"}
                  </Badge>
                  {staffingEnabled ? (
                    <>
                      <Badge variant="outline">
                        <Users className="size-3.5" />
                        {staffingStats.unassigned} unassigned
                      </Badge>
                      {staffingStats.requested > 0 ? (
                        <Badge variant="secondary">
                          {staffingStats.requested} open{" "}
                          {staffingStats.requested === 1 ? "request" : "requests"}
                        </Badge>
                      ) : null}
                    </>
                  ) : null}
                </div>
                <p className="text-xs text-muted-foreground">
                  Created {formatDateTime(schedule.createdAt)}
                  {schedule.publishedAt
                    ? ` · Published ${formatDateTime(schedule.publishedAt)}`
                    : ""}
                  {schedule.closedAt
                    ? ` · Closed ${formatDateTime(schedule.closedAt)}`
                    : ""}
                </p>
                {schedule.status === "draft" ? (
                  <ul className="space-y-1 text-sm text-muted-foreground">
                    <li>
                      {scheduledShiftCount > 0
                        ? `${scheduledShiftCount} scheduled ${scheduledShiftCount === 1 ? "shift" : "shifts"} ready to review`
                        : "Add at least one scheduled shift before publishing"}
                    </li>
                    <li>
                      {inactiveAccountShifts === 0
                        ? "All scheduled shifts use active Glovo accounts"
                        : `${inactiveAccountShifts} scheduled ${inactiveAccountShifts === 1 ? "shift uses" : "shifts use"} an inactive account`}
                    </li>
                  </ul>
                ) : null}
                {schedule.status === "published" ? (
                  <p className="text-sm text-muted-foreground">
                    This week is published. You can still edit shifts and use
                    the week board to staff each one.
                  </p>
                ) : null}
                {schedule.status === "closed" ? (
                  <p className="text-sm text-muted-foreground">
                    This schedule is closed and read-only. You can still open
                    shifts to review assignment history.
                  </p>
                ) : null}
              </div>

              <div className="flex flex-wrap gap-3 xl:justify-end">
                {schedule.status === "draft" ? (
                  <>
                    <Button
                      type="button"
                      variant="destructive"
                      disabled={busy}
                      onClick={() => setConfirmDelete(true)}
                    >
                      Delete schedule
                    </Button>
                    <Button
                      type="button"
                      disabled={busy || scheduledShiftCount === 0}
                      onClick={() => setConfirmPublish(true)}
                    >
                      Publish week
                    </Button>
                  </>
                ) : null}
                {schedule.status === "published" ? (
                  <Button
                    type="button"
                    variant="destructive"
                    disabled={busy}
                    onClick={() => setConfirmClose(true)}
                  >
                    Close week
                  </Button>
                ) : null}
              </div>
            </div>
          </header>

          {accountsQuery.isError && editable ? (
            <p className="rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              {accountsQuery.error instanceof Error
                ? accountsQuery.error.message
                : "Could not load Glovo accounts"}
            </p>
          ) : null}

          {summaryQuery.isError && staffingEnabled ? (
            <p className="rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              {summaryQuery.error.message}
            </p>
          ) : null}

          <section className="rounded-xl border bg-card">
            <div className="flex flex-col gap-3 border-b p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div>
                <h2 className="text-lg font-medium">Week board</h2>
                <p className="text-sm text-muted-foreground">
                  {editable && staffingEnabled
                    ? "Add and edit shifts per day, or select a shift to open staffing. Times use Europe/Madrid."
                    : editable
                      ? "Add and edit shifts per day. Times use Europe/Madrid."
                      : "Select a shift to review assignment history."}
                </p>
              </div>
              {staffingEnabled ? (
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-4 rounded border"
                    checked={unassignedOnly}
                    onChange={(event) =>
                      setUnassignedOnly(event.target.checked)
                    }
                  />
                  Unassigned only
                </label>
              ) : null}
            </div>

            <div className="border-b px-4 py-3 sm:px-6">
              <div className="flex gap-2 overflow-x-auto pb-1">
                {dates.map((date) => {
                  const count = schedule.shifts.filter(
                    (shift) => shift.date === date,
                  ).length;
                  const selected = focusedDay === date;

                  return (
                    <button
                      key={date}
                      type="button"
                      onClick={() => scrollToDay(date)}
                      className={cn(
                        "shrink-0 rounded-lg border px-3 py-2 text-left transition-colors",
                        selected
                          ? "border-foreground bg-foreground text-background"
                          : "bg-background hover:bg-muted/60",
                      )}
                    >
                      <p className="text-xs font-medium">
                        {weekdayChipLabel(date)}
                      </p>
                      <p className="text-xs opacity-80">
                        {count} {count === 1 ? "shift" : "shifts"}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="overflow-x-auto p-4 sm:p-6">
              <div className="grid min-w-[64rem] grid-cols-7 gap-3">
                {dates.map((date) => {
                  const dayShifts = schedule.shifts.filter((shift) => {
                    if (shift.date !== date) {
                      return false;
                    }

                    if (!unassignedOnly || !staffingEnabled) {
                      return true;
                    }

                    const staffing = staffingByShiftId.get(shift.id);
                    return staffing ? staffing.approved === null : true;
                  });

                  return (
                    <section
                      key={date}
                      ref={(node) => {
                        dayRefs.current[date] = node;
                      }}
                      className={cn(
                        "flex min-h-72 flex-col rounded-xl border bg-background/80 p-3",
                        focusedDay === date ? "ring-2 ring-foreground/15" : "",
                      )}
                    >
                      <div className="mb-3 space-y-0.5">
                        <h3 className="text-sm font-medium">
                          {formatWeekdayDate(date)}
                        </h3>
                        <p className="text-xs text-muted-foreground">
                          {dayShifts.length} visible
                        </p>
                      </div>

                      <div className="flex flex-1 flex-col gap-2">
                        {dayShifts.length === 0 ? (
                          <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed px-2 py-6 text-center text-xs text-muted-foreground">
                            No shifts
                          </div>
                        ) : (
                          dayShifts.map((shift) => {
                            const staffing = staffingByShiftId.get(shift.id);
                            const selected = staffingShiftId === shift.id;

                            return (
                              <article
                                key={shift.id}
                                className={cn(
                                  "rounded-lg border p-2.5 text-sm transition-colors",
                                  selected
                                    ? "border-foreground bg-muted/40"
                                    : "bg-card",
                                  staffingEnabled
                                    ? "cursor-pointer hover:border-foreground/40"
                                    : "",
                                )}
                                onClick={() => openStaffing(shift)}
                                onKeyDown={(event) => {
                                  if (
                                    staffingEnabled &&
                                    (event.key === "Enter" ||
                                      event.key === " ")
                                  ) {
                                    event.preventDefault();
                                    openStaffing(shift);
                                  }
                                }}
                                role={staffingEnabled ? "button" : undefined}
                                tabIndex={staffingEnabled ? 0 : undefined}
                              >
                                <div className="flex items-start justify-between gap-1">
                                  <p className="font-medium leading-tight">
                                    {shiftTimeLabel(shift)}
                                  </p>
                                  {editable ? (
                                    <div
                                      className="flex shrink-0"
                                      onClick={(event) =>
                                        event.stopPropagation()
                                      }
                                    >
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon-sm"
                                        aria-label="Edit shift"
                                        disabled={busy}
                                        onClick={() =>
                                          setShiftDialog({
                                            mode: "edit",
                                            shift,
                                          })
                                        }
                                      >
                                        <Pencil />
                                      </Button>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon-sm"
                                        aria-label="Delete shift"
                                        disabled={busy}
                                        onClick={() => setDeleteShift(shift)}
                                      >
                                        <Trash2 />
                                      </Button>
                                    </div>
                                  ) : null}
                                </div>
                                <p className="mt-1 break-words text-xs text-muted-foreground">
                                  {shift.glovoAccountLabel}
                                </p>
                                <div className="mt-2 flex flex-wrap gap-1">
                                  {shift.status === "cancelled" ? (
                                    <Badge variant="outline">Cancelled</Badge>
                                  ) : null}
                                  {shift.glovoAccountStatus === "inactive" ? (
                                    <Badge variant="secondary">
                                      Inactive account
                                    </Badge>
                                  ) : null}
                                  {staffingEnabled && staffing ? (
                                    staffing.approved ? (
                                      <Badge variant="success">
                                        {staffing.approved.assigneeKind ===
                                        "member"
                                          ? staffing.approved.memberName
                                          : staffing.approved.proxyDisplayName}
                                      </Badge>
                                    ) : (
                                      <Badge variant="outline">
                                        Unassigned
                                      </Badge>
                                    )
                                  ) : null}
                                  {staffing && staffing.requestedCount > 0 ? (
                                    <Badge variant="secondary">
                                      {staffing.requestedCount} req
                                    </Badge>
                                  ) : null}
                                </div>
                              </article>
                            );
                          })
                        )}
                      </div>

                      {editable ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="mt-3"
                          disabled={busy || accountsQuery.isPending}
                          onClick={() =>
                            setShiftDialog({ mode: "create", date })
                          }
                        >
                          <Plus />
                          Add shift
                        </Button>
                      ) : null}
                    </section>
                  );
                })}
              </div>
            </div>
          </section>
        </div>
      ) : null}

      <Drawer
        direction="right"
        open={shiftDialog !== null}
        onOpenChange={(open) => {
          if (!open && !saveShift.isPending) {
            setShiftDialog(null);
            shiftForm.reset(emptyShiftForm);
          }
        }}
        dismissible={!saveShift.isPending}
      >
        <DrawerContent
          side="right"
          className="h-full w-full max-w-full sm:max-w-lg"
          aria-describedby={undefined}
        >
          <DrawerHeader className="h-auto min-h-16 gap-2 py-4">
            <div className="min-w-0 flex-1 space-y-1">
              <DrawerTitle>
                {shiftDialog?.mode === "edit" ? "Edit shift" : "Add shift"}
              </DrawerTitle>
              <DrawerDescription>
                Europe/Madrid times. Start and end must fall on the same date.
              </DrawerDescription>
            </div>
            <DrawerClose
              className={cn(
                buttonVariants({ variant: "secondary", size: "icon" }),
              )}
              disabled={saveShift.isPending}
            >
              <X />
            </DrawerClose>
          </DrawerHeader>
          <ScrollArea className="min-h-0 flex-1">
            <div className="px-6 py-5">
              <Form {...shiftForm}>
                <form
                  onSubmit={shiftForm.handleSubmit((values) => {
                    saveShift.mutate(values);
                  })}
                >
                  <FormFieldset disabled={saveShift.isPending}>
                    <FormField
                      control={shiftForm.control}
                      name="glovoAccountId"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Glovo account</FormLabel>
                          <FormControl>
                            <select {...field} className={selectClassName}>
                              <option value="">Select an account</option>
                              {accountOptions.map((account) => (
                                <option key={account.id} value={account.id}>
                                  {account.label}
                                  {account.status === "inactive"
                                    ? " (inactive)"
                                    : ""}
                                </option>
                              ))}
                            </select>
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={shiftForm.control}
                      name="date"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Day</FormLabel>
                          <FormControl>
                            <select {...field} className={selectClassName}>
                              {dates.map((date) => (
                                <option key={date} value={date}>
                                  {formatWeekdayDate(date)}
                                </option>
                              ))}
                            </select>
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <div className="grid gap-3 sm:grid-cols-2">
                      <FormField
                        control={shiftForm.control}
                        name="startTime"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Start</FormLabel>
                            <FormControl>
                              <Input type="time" step={60} {...field} />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={shiftForm.control}
                        name="endTime"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>End</FormLabel>
                            <FormControl>
                              <Input type="time" step={60} {...field} />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>
                    <p className="text-sm text-muted-foreground">
                      00:00 belongs to the next day, so it is not a valid end
                      time. 23:00–23:59 stays on the shown date.
                    </p>
                    {shiftDialog?.mode === "edit" ? (
                      <FormField
                        control={shiftForm.control}
                        name="status"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Status</FormLabel>
                            <FormControl>
                              <select {...field} className={selectClassName}>
                                <option value="scheduled">Scheduled</option>
                                <option value="cancelled">Cancelled</option>
                              </select>
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    ) : null}
                    <div className="flex justify-end gap-3 py-5">
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => {
                          setShiftDialog(null);
                          shiftForm.reset(emptyShiftForm);
                        }}
                      >
                        Cancel
                      </Button>
                      <Button type="submit" isLoading={saveShift.isPending}>
                        Save shift
                      </Button>
                    </div>
                  </FormFieldset>
                </form>
              </Form>
            </div>
          </ScrollArea>
        </DrawerContent>
      </Drawer>

      {schedule?.status === "published" || schedule?.status === "closed" ? (
        <ShiftStaffingSheet
          open={staffingShiftId !== null}
          onOpenChange={(open) => {
            if (!open) {
              setStaffingShiftId(null);
            }
          }}
          weekStatus={schedule.status}
          shift={staffingShift}
        />
      ) : null}

      <Modal
        title="Delete shift"
        isOpen={deleteShift !== null}
        isPending={removeShift.isPending}
        onClose={() => setDeleteShift(null)}
      >
        <p className="mb-5 text-sm text-muted-foreground">
          Delete the {deleteShift ? shiftTimeLabel(deleteShift) : ""} shift
          {deleteShift ? ` on ${deleteShift.glovoAccountLabel}` : ""}? This
          cannot be undone.
        </p>
        <div className="flex justify-end gap-3 py-5">
          <Button
            type="button"
            variant="secondary"
            onClick={() => setDeleteShift(null)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            isLoading={removeShift.isPending}
            onClick={() => {
              if (!deleteShift) {
                return;
              }

              removeShift.mutate(deleteShift.id);
            }}
          >
            Delete
          </Button>
        </div>
      </Modal>

      <Modal
        title="Publish schedule"
        isOpen={confirmPublish}
        isPending={publishSchedule.isPending}
        onClose={() => setConfirmPublish(false)}
      >
        <p className="mb-5 text-sm text-muted-foreground">
          Publish this week to open staffing? You can still edit shifts after
          publishing. Every shift must use an active Glovo account, and at least
          one shift must be scheduled.
        </p>
        <div className="flex justify-end gap-3 py-5">
          <Button
            type="button"
            variant="secondary"
            onClick={() => setConfirmPublish(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            isLoading={publishSchedule.isPending}
            onClick={() => publishSchedule.mutate()}
          >
            Publish
          </Button>
        </div>
      </Modal>

      <Modal
        title="Close schedule"
        isOpen={confirmClose}
        isPending={closeSchedule.isPending}
        onClose={() => setConfirmClose(false)}
      >
        <p className="mb-5 text-sm text-muted-foreground">
          Close this published week? Closed schedules are read-only and cannot
          be edited. Reject or cancel any open shift requests first. Approved
          assignments stay in place.
        </p>
        <div className="flex justify-end gap-3 py-5">
          <Button
            type="button"
            variant="secondary"
            onClick={() => setConfirmClose(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            isLoading={closeSchedule.isPending}
            onClick={() => closeSchedule.mutate()}
          >
            Close week
          </Button>
        </div>
      </Modal>

      <Modal
        title="Delete schedule"
        isOpen={confirmDelete}
        isPending={deleteSchedule.isPending}
        onClose={() => setConfirmDelete(false)}
      >
        <p className="mb-5 text-sm text-muted-foreground">
          Delete this draft schedule and all of its shifts? This cannot be
          undone. Published and closed schedules cannot be deleted.
        </p>
        <div className="flex justify-end gap-3 py-5">
          <Button
            type="button"
            variant="secondary"
            onClick={() => setConfirmDelete(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            isLoading={deleteSchedule.isPending}
            onClick={() => deleteSchedule.mutate()}
          >
            Delete schedule
          </Button>
        </div>
      </Modal>
    </>
  );
};

function accountOptionsFor(
  accounts: GlovoAccount[],
  dialog: ShiftDialog | null,
): GlovoAccount[] {
  if (dialog?.mode !== "edit") {
    return accounts;
  }

  const current = dialog.shift;

  if (accounts.some((account) => account.id === current.glovoAccountId)) {
    return accounts;
  }

  return [
    {
      id: current.glovoAccountId,
      label: current.glovoAccountLabel,
      externalCourierId: null,
      loginUsername: null,
      status: current.glovoAccountStatus,
      notes: null,
      credentialUpdatedAt: null,
      createdAt: current.createdAt,
      updatedAt: current.updatedAt,
    },
    ...accounts,
  ];
}

function shiftTimeLabel(shift: ScheduleShift): string {
  if (shift.endDate === shift.date) {
    return `${shift.startTime}–${shift.endTime}`;
  }

  return `${shift.startTime}–${shift.endTime} next day`;
}

function weekdayChipLabel(value: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(dateOnlyToUtcDate(value));
}

function EditorSkeleton() {
  return (
    <div className="space-y-5">
      <div className="rounded-xl border bg-card p-6 space-y-4">
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-4 w-full max-w-xl" />
        <div className="flex gap-2">
          <Skeleton className="h-6 w-24" />
          <Skeleton className="h-6 w-24" />
        </div>
      </div>
      <div className="rounded-xl border bg-card p-6">
        <div className="grid min-w-[64rem] grid-cols-7 gap-3">
          {Array.from({ length: 7 }, (_, index) => (
            <Skeleton key={index} className="h-72 w-full" />
          ))}
        </div>
      </div>
    </div>
  );
}

export default ScheduleEditor;
