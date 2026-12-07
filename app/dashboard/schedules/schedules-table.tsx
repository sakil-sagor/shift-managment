"use client";

import { ScheduleStatusBadge } from "@/app/dashboard/schedules/schedule-status";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { formatDateTime } from "@/lib/date-format";
import type { PaginatedData } from "@/lib/dataTypes";
import { formatCalendarDate } from "@/lib/madrid-time";
import {
  createScheduleFormSchema,
  type CreateScheduleInput,
  type ScheduleStatus,
  type ScheduleSummary,
} from "@/schema/scheduleSchema";
import { yupResolver } from "@hookform/resolvers/yup";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef, PaginationState } from "@tanstack/react-table";
import { Eye, MoreVertical, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { requestJson, schedulesQueryPrefix } from "./schedules-api";

const selectClassName =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50";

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

export const SchedulesTable = () => {
  const router = useRouter();
  const [createOpen, setCreateOpen] = useState(false);
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 1,
    pageSize: 10,
  });
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [status, setStatus] = useState<ScheduleStatus | "">("");
  const queryClient = useQueryClient();

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPagination((current) => ({ ...current, pageIndex: 1 }));
    }, 600);

    return () => clearTimeout(timer);
  }, [search]);

  const url = `${schedulesQueryPrefix}?page=${pagination.pageIndex}&limit=${pagination.pageSize}${
    debouncedSearch ? `&search=${encodeURIComponent(debouncedSearch)}` : ""
  }${status ? `&status=${status}` : ""}`;

  const { isPending, isError, error, data } = useQuery<
    PaginatedData<ScheduleSummary>
  >({
    queryKey: [url],
    queryFn: () => requestJson<PaginatedData<ScheduleSummary>>(url),
  });

  const tableData: PaginatedData<ScheduleSummary> = data ?? {
    data: [],
    meta: {
      page: pagination.pageIndex,
      limit: pagination.pageSize,
      total: 0,
    },
  };

  const createForm = useForm<CreateScheduleInput>({
    resolver: yupResolver(createScheduleFormSchema),
    defaultValues: { weekStart: "" },
  });

  const createMutation = useMutation({
    mutationFn: (values: CreateScheduleInput) =>
      requestJson<ScheduleSummary>(schedulesQueryPrefix, {
        method: "POST",
        body: JSON.stringify(values),
      }),
    retry: 0,
    onSuccess: async (schedule) => {
      toast.success("Schedule created");
      setCreateOpen(false);
      createForm.reset({ weekStart: "" });
      await invalidateScheduleQueries(queryClient);
      router.push(`/dashboard/schedules/${schedule.id}`);
    },
    onError: (mutationError: Error) => {
      toast.error(mutationError.message);
    },
  });

  const columns: ColumnDef<ScheduleSummary>[] = [
    {
      header: "Week start",
      accessorKey: "weekStart",
      cell: ({ row }) => formatCalendarDate(row.original.weekStart),
    },
    {
      header: "Week end",
      accessorKey: "weekEnd",
      cell: ({ row }) => formatCalendarDate(row.original.weekEnd),
    },
    {
      header: "Status",
      accessorKey: "status",
      cell: ({ row }) => <ScheduleStatusBadge status={row.original.status} />,
    },
    {
      header: "Shifts",
      accessorKey: "shiftCount",
    },
    {
      header: "Accounts",
      accessorKey: "accountCount",
    },
    {
      header: "Created",
      accessorKey: "createdAt",
      cell: ({ row }) => formatDateTime(row.original.createdAt),
    },
    {
      id: "actions",
      header: "",
      cell: ({ row }) => (
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="Schedule actions">
              <MoreVertical />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-40">
            <DropdownMenuItem asChild>
              <Link href={`/dashboard/schedules/${row.original.id}`}>
                <Eye />
                View
              </Link>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];

  return (
    <>
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-medium">Schedules</h1>
          <p className="text-sm text-muted-foreground">
            Draft, publish, and close weekly shift schedules. Weeks start on Monday, Europe/Madrid.
          </p>
        </div>
        <Button type="button" onClick={() => setCreateOpen(true)}>
          <Plus />
          New schedule
        </Button>
      </div>

      <div className="rounded-xl border bg-card p-4 sm:p-6">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row">
          <Input
            type="date"
            aria-label="Search by week start"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="max-w-md"
          />
          <select
            aria-label="Filter by status"
            className={`${selectClassName} sm:max-w-48`}
            value={status}
            onChange={(event) => {
              const value = event.target.value;
              setStatus(
                value === "draft" || value === "published" || value === "closed"
                  ? value
                  : "",
              );
              setPagination((current) => ({ ...current, pageIndex: 1 }));
            }}
          >
            <option value="">All statuses</option>
            <option value="draft">Draft</option>
            <option value="published">Published</option>
            <option value="closed">Closed</option>
          </select>
        </div>

        {isError ? (
          <p className="mb-4 rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {error instanceof Error ? error.message : "Could not load schedules"}
          </p>
        ) : null}

        <DataTable
          data={tableData}
          columns={columns}
          isPending={isPending}
          pagination={pagination}
          onPaginationChange={setPagination}
        />
      </div>

      <Modal
        title="New weekly schedule"
        isOpen={createOpen}
        isPending={createMutation.isPending}
        onClose={() => {
          setCreateOpen(false);
          createForm.reset({ weekStart: "" });
        }}
      >
        <Form {...createForm}>
          <form
            onSubmit={createForm.handleSubmit((values) => {
              createMutation.mutate(values);
            })}
          >
            <FormFieldset disabled={createMutation.isPending}>
              <FormField
                control={createForm.control}
                name="weekStart"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Week starting Monday</FormLabel>
                    <FormControl>
                      <Input type="date" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <div className="flex justify-end gap-3 py-5">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setCreateOpen(false);
                    createForm.reset({ weekStart: "" });
                  }}
                >
                  Cancel
                </Button>
                <Button type="submit" isLoading={createMutation.isPending}>
                  Create draft
                </Button>
              </div>
            </FormFieldset>
          </form>
        </Form>
      </Modal>
    </>
  );
};
