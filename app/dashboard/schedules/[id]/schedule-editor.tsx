"use client";

import { ShiftAssignments } from "./shift-assignments";
import { ScheduleStatusBadge } from "@/app/dashboard/schedules/schedule-status";
import {
  activeAccountsQueryKey,
  fetchActiveAccounts,
  requestJson,
  schedulesQueryPrefix,
} from "@/app/dashboard/schedules/schedules-api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTime } from "@/lib/date-format";
import {
  formatCalendarDate,
  formatWeekdayDate,
  weekDates,
} from "@/lib/madrid-time";
import type { GlovoAccount } from "@/schema/glovoAccountSchema";
import {
  shiftFormSchema,
  type ScheduleDetail,
  type ScheduleShift,
  type ShiftFormValues,
} from "@/schema/scheduleSchema";
import { yupResolver } from "@hookform/resolvers/yup";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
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
  const [shiftDialog, setShiftDialog] = useState<ShiftDialog | null>(null);
  const [deleteShift, setDeleteShift] = useState<ScheduleShift | null>(null);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);

  const scheduleQuery = useQuery<ScheduleDetail>({
    queryKey: [`${schedulesQueryPrefix}/${id}`],
    queryFn: () => requestJson<ScheduleDetail>(`${schedulesQueryPrefix}/${id}`),
  });

  const accountsQuery = useQuery<GlovoAccount[]>({
    queryKey: [activeAccountsQueryKey],
    queryFn: fetchActiveAccounts,
    enabled: scheduleQuery.data?.status === "draft",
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

  const schedule = scheduleQuery.data;
  const editable = schedule?.status === "draft";
  const busy =
    saveShift.isPending ||
    removeShift.isPending ||
    publishSchedule.isPending ||
    closeSchedule.isPending;
  const dates = schedule ? weekDates(schedule.weekStart) : [];
  const accountOptions = accountOptionsFor(accountsQuery.data ?? [], shiftDialog);

  return (
    <>
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <Button variant="outline" onClick={() => router.push("/dashboard/schedules")}>
          <ArrowLeft />
          <span>Schedules</span>
        </Button>
      </div>

      <div className="rounded-xl border bg-card p-4 sm:p-6">
        {scheduleQuery.isPending ? (
          <EditorSkeleton />
        ) : scheduleQuery.isError ? (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {scheduleQuery.error instanceof Error
              ? scheduleQuery.error.message
              : "Could not load schedule"}
          </p>
        ) : schedule ? (
          <div className="space-y-6">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-3">
                  <h1 className="text-2xl font-medium">
                    {formatCalendarDate(schedule.weekStart)} –{" "}
                    {formatCalendarDate(schedule.weekEnd)}
                  </h1>
                  <ScheduleStatusBadge status={schedule.status} />
                </div>
                <p className="text-sm text-muted-foreground">
                  Europe/Madrid. {schedule.shiftCount}{" "}
                  {schedule.shiftCount === 1 ? "shift" : "shifts"} across{" "}
                  {schedule.accountCount}{" "}
                  {schedule.accountCount === 1 ? "Glovo account" : "Glovo accounts"}.
                  Created {formatDateTime(schedule.createdAt)}.
                </p>
                {schedule.status === "published" ? (
                  <p className="text-sm text-muted-foreground">
                    Published schedules cannot be edited.
                    {schedule.publishedAt
                      ? ` Published ${formatDateTime(schedule.publishedAt)}.`
                      : ""}
                  </p>
                ) : null}
                {schedule.status === "closed" ? (
                  <p className="text-sm text-muted-foreground">
                    This schedule is closed and read-only.
                    {schedule.closedAt
                      ? ` Closed ${formatDateTime(schedule.closedAt)}.`
                      : ""}
                  </p>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-3">
                {schedule.status === "draft" ? (
                  <Button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmPublish(true)}
                  >
                    Publish
                  </Button>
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

            {accountsQuery.isError && editable ? (
              <p className="rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                {accountsQuery.error instanceof Error
                  ? accountsQuery.error.message
                  : "Could not load Glovo accounts"}
              </p>
            ) : null}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-7">
              {dates.map((date) => {
                const dayShifts = schedule.shifts.filter((shift) => shift.date === date);

                return (
                  <section key={date} className="flex flex-col rounded-lg border p-3">
                    <h2 className="text-sm font-medium">{formatWeekdayDate(date)}</h2>
                    <div className="mt-3 flex flex-1 flex-col gap-2">
                      {dayShifts.length === 0 ? (
                        <p className="text-sm text-muted-foreground">No shifts</p>
                      ) : (
                        dayShifts.map((shift) => (
                          <article
                            key={shift.id}
                            className="rounded-md border bg-background p-2 text-sm"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="font-medium">{shiftTimeLabel(shift)}</p>
                              {editable ? (
                                <div className="flex shrink-0">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label="Edit shift"
                                    disabled={busy}
                                    onClick={() =>
                                      setShiftDialog({ mode: "edit", shift })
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
                            <p className="text-muted-foreground">
                              {shift.glovoAccountLabel}
                            </p>
                            <div className="mt-2 flex flex-wrap gap-1">
                              {shift.status === "cancelled" ? (
                                <Badge variant="outline">Cancelled</Badge>
                              ) : null}
                              {shift.glovoAccountStatus === "inactive" ? (
                                <Badge variant="secondary">Inactive account</Badge>
                              ) : null}
                            </div>
                          </article>
                        ))
                      )}
                    </div>
                    {editable ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="mt-3"
                        disabled={busy || accountsQuery.isPending}
                        onClick={() => setShiftDialog({ mode: "create", date })}
                      >
                        <Plus />
                        Add shift
                      </Button>
                    ) : null}
                  </section>
                );
              })}
            </div>

            {schedule.status !== "draft" ? (
              <ShiftAssignments scheduleId={schedule.id} weekStatus={schedule.status} />
            ) : null}
          </div>
        ) : null}
      </div>

      <Modal
        title={shiftDialog?.mode === "edit" ? "Edit shift" : "Add shift"}
        isOpen={shiftDialog !== null}
        isPending={saveShift.isPending}
        onClose={() => {
          setShiftDialog(null);
          shiftForm.reset(emptyShiftForm);
        }}
      >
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
                            {account.status === "inactive" ? " (inactive)" : ""}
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
                Times use Europe/Madrid. The shift must start and end on the same date. 00:00 belongs to the next day, so it is not a valid end time. 23:00–23:59 stays on the shown date.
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
      </Modal>

      <Modal
        title="Delete shift"
        isOpen={deleteShift !== null}
        isPending={removeShift.isPending}
        onClose={() => setDeleteShift(null)}
      >
        <p className="mb-5 text-sm text-muted-foreground">
          Delete the {deleteShift ? shiftTimeLabel(deleteShift) : ""} shift
          {deleteShift ? ` on ${deleteShift.glovoAccountLabel}` : ""}? This cannot be undone.
        </p>
        <div className="flex justify-end gap-3 py-5">
          <Button type="button" variant="secondary" onClick={() => setDeleteShift(null)}>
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
          Publish this week? Published schedules cannot be edited. Every shift must use an active Glovo account, and at least one shift must be scheduled.
        </p>
        <div className="flex justify-end gap-3 py-5">
          <Button type="button" variant="secondary" onClick={() => setConfirmPublish(false)}>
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
          Close this published week? Closed schedules are read-only and cannot be reopened. Reject or cancel any open shift requests first. Approved assignments stay in place.
        </p>
        <div className="flex justify-end gap-3 py-5">
          <Button type="button" variant="secondary" onClick={() => setConfirmClose(false)}>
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

function EditorSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-8 w-64" />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-40 w-full" />
        ))}
      </div>
    </div>
  );
}

export default ScheduleEditor;
