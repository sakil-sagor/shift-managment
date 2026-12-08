"use client";

import { requestJson } from "@/app/dashboard/schedules/schedules-api";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";
import { formatCalendarDate } from "@/lib/madrid-time";
import { formatCountedHours } from "@/lib/work-hours";
import {
  memberWorkReportFormSchema,
  type EligibleAssignment,
  type MemberWorkReport,
  type MemberWorkReportFormValues,
} from "@/schema/workReportSchema";
import { yupResolver } from "@hookform/resolvers/yup";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

const reportsPrefix = "/api/work-reports";

export type WorkReportDialogState =
  | { mode: "create"; assignment: EligibleAssignment }
  | { mode: "edit"; report: MemberWorkReport; countedHours: number }
  | null;

function eurosToCents(value: string): number | null {
  const trimmed = value.trim();

  if (!trimmed) {
    return null;
  }

  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
    throw new Error("Enter euros with up to two decimal places.");
  }

  const [whole, fraction = ""] = trimmed.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

function centsToEuros(value: number | null): string {
  if (value === null) {
    return "";
  }

  return (value / 100).toFixed(2);
}

const emptyForm: MemberWorkReportFormValues = {
  completedOrders: 0,
  cancelledOrders: 0,
  grossEarningsCents: null,
  notes: null,
};

type WorkReportFormDialogProps = {
  dialog: WorkReportDialogState;
  onClose: () => void;
  onSaved?: () => void | Promise<void>;
};

export function WorkReportFormDialog({
  dialog,
  onClose,
  onSaved,
}: WorkReportFormDialogProps) {
  const queryClient = useQueryClient();
  const [gross, setGross] = useState("");
  const form = useForm<MemberWorkReportFormValues>({
    resolver: yupResolver(memberWorkReportFormSchema),
    defaultValues: emptyForm,
  });

  useEffect(() => {
    if (!dialog) {
      return;
    }

    if (dialog.mode === "create") {
      setGross("");
      form.reset({ ...emptyForm });
      return;
    }

    setGross(centsToEuros(dialog.report.grossEarningsCents));
    form.reset({
      completedOrders: dialog.report.completedOrders,
      cancelledOrders: dialog.report.cancelledOrders,
      grossEarningsCents: dialog.report.grossEarningsCents,
      notes: dialog.report.notes,
    });
  }, [dialog, form]);

  const save = useMutation({
    mutationFn: async (values: MemberWorkReportFormValues) => {
      if (!dialog) {
        throw new Error("Choose a shift first.");
      }

      const body = {
        completedOrders: values.completedOrders,
        cancelledOrders: values.cancelledOrders,
        notes: values.notes,
        grossEarningsCents: eurosToCents(gross),
      };

      if (dialog.mode === "create") {
        return requestJson(`${reportsPrefix}/mine`, {
          method: "POST",
          body: JSON.stringify({
            ...body,
            shiftAssignmentId: dialog.assignment.shiftAssignmentId,
          }),
        });
      }

      return requestJson(`${reportsPrefix}/mine/${dialog.report.id}`, {
        method: "PUT",
        body: JSON.stringify(body),
      });
    },
    onSuccess: async () => {
      toast.success(
        dialog?.mode === "edit" ? "Report updated" : "Report submitted",
      );
      onClose();
      await queryClient.invalidateQueries({
        predicate: (query) => {
          const key = query.queryKey[0];
          return (
            typeof key === "string" &&
            (key.startsWith(reportsPrefix) ||
              key.startsWith("/api/member-shifts"))
          );
        },
      });
      await onSaved?.();
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });

  const shiftDate =
    dialog?.mode === "create"
      ? dialog.assignment.date
      : dialog?.mode === "edit"
        ? dialog.report.date
        : "";
  const startTime =
    dialog?.mode === "create"
      ? dialog.assignment.startTime
      : dialog?.mode === "edit"
        ? dialog.report.scheduledStartTime
        : "";
  const endTime =
    dialog?.mode === "create"
      ? dialog.assignment.endTime
      : dialog?.mode === "edit"
        ? dialog.report.scheduledEndTime
        : "";
  const countedHours =
    dialog?.mode === "create"
      ? dialog.assignment.countedHours
      : dialog?.mode === "edit"
        ? dialog.countedHours
        : 0;

  return (
    <Modal
      title={dialog?.mode === "edit" ? "Edit report" : "Submit report"}
      isOpen={dialog !== null}
      isPending={save.isPending}
      onClose={onClose}
    >
      <Form {...form}>
        <form
          className="space-y-3"
          onSubmit={form.handleSubmit((values) => {
            save.mutate(values);
          })}
        >
          <div className="space-y-1 rounded-lg border bg-muted/30 p-3 text-sm">
            <p>
              <span className="text-muted-foreground">Shift date</span>
              <span className="mt-0.5 block font-medium">
                {shiftDate ? formatCalendarDate(shiftDate) : "—"}
              </span>
            </p>
            <p>
              <span className="text-muted-foreground">Scheduled time</span>
              <span className="mt-0.5 block font-medium tabular-nums">
                {startTime}–{endTime}
              </span>
            </p>
            <p>
              <span className="text-muted-foreground">Working hours</span>
              <span className="mt-0.5 block font-medium tabular-nums">
                {formatCountedHours(countedHours)} h
              </span>
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <FormField
              control={form.control}
              name="completedOrders"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Completed orders</FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      min={0}
                      step={1}
                      value={field.value}
                      onChange={(event) =>
                        field.onChange(event.target.valueAsNumber)
                      }
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="cancelledOrders"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Cancelled orders</FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      min={0}
                      step={1}
                      value={field.value}
                      onChange={(event) =>
                        field.onChange(event.target.valueAsNumber)
                      }
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="gross-euros">Gross income (€)</Label>
            <Input
              id="gross-euros"
              value={gross}
              onChange={(event) => setGross(event.target.value)}
              inputMode="decimal"
              placeholder="Optional"
            />
          </div>

          <FormField
            control={form.control}
            name="notes"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Notes</FormLabel>
                <FormControl>
                  <Textarea
                    value={field.value ?? ""}
                    onChange={(event) => field.onChange(event.target.value)}
                    placeholder="Optional — anything unusual about this shift"
                    rows={3}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <Button
            type="submit"
            className="w-full sm:w-auto"
            isLoading={save.isPending}
          >
            {dialog?.mode === "edit" ? "Save report" : "Submit report"}
          </Button>
        </form>
      </Form>
    </Modal>
  );
}
