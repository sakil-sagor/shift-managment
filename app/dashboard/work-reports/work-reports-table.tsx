"use client";

import {
  PerformanceCards,
  ReportMeasureForm,
  ReportStatusBadge,
  eurosToCents,
  invalidateWorkReportQueries,
  readReport,
  selectClassName,
  workReportsPrefix,
} from "@/app/dashboard/work-reports/work-reports-ui";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import type { PaginatedData } from "@/lib/dataTypes";
import { formatCalendarDate } from "@/lib/madrid-time";
import type { AdminAssignment } from "@/schema/assignmentSchema";
import type {
  AdminWorkReport,
  PerformanceSummary,
  WorkReportFormValues,
  WorkReportStatusName,
} from "@/schema/workReportSchema";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef, PaginationState } from "@tanstack/react-table";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

const emptyMeasures: WorkReportFormValues = {
  startTime: "09:00",
  endTime: "12:00",
  minutesWorked: 180,
  completedOrders: 0,
  cancelledOrders: 0,
  grossEarningsCents: null,
  tipsCents: null,
  reportedExpensesCents: null,
  notes: null,
};

export function WorkReportsTable() {
  const queryClient = useQueryClient();
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 1,
    pageSize: 10,
  });
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [status, setStatus] = useState<WorkReportStatusName | "">("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [proxyOpen, setProxyOpen] = useState(false);
  const [assignmentId, setAssignmentId] = useState("");
  const [gross, setGross] = useState("");
  const [tips, setTips] = useState("");
  const [expenses, setExpenses] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPagination((current) => ({ ...current, pageIndex: 1 }));
    }, 400);

    return () => clearTimeout(timer);
  }, [search]);

  const url = `${workReportsPrefix}?page=${pagination.pageIndex}&limit=${pagination.pageSize}${
    debouncedSearch ? `&search=${encodeURIComponent(debouncedSearch)}` : ""
  }${status ? `&status=${status}` : ""}${from ? `&from=${from}` : ""}${to ? `&to=${to}` : ""}`;
  const performanceUrl = `${workReportsPrefix}/performance${
    from || to ? `?${new URLSearchParams({ ...(from ? { from } : {}), ...(to ? { to } : {}) }).toString()}` : ""
  }`;

  const reports = useQuery<PaginatedData<AdminWorkReport>>({
    queryKey: [url],
    queryFn: () => readReport(url),
  });
  const performance = useQuery<PerformanceSummary>({
    queryKey: [performanceUrl],
    queryFn: () => readReport(performanceUrl),
  });
  const assignments = useQuery<PaginatedData<AdminAssignment>>({
    queryKey: ["/api/assignments?status=approved&limit=100"],
    queryFn: () => readReport("/api/assignments?status=approved&limit=100"),
    enabled: proxyOpen,
  });

  const proxyChoices = (assignments.data?.data ?? []).filter((row) => {
    return (
      row.assigneeKind === "proxy" &&
      row.endDate === row.date &&
      new Date(row.endsAt).getTime() < Date.now()
    );
  });
  const selected = proxyChoices.find((row) => row.id === assignmentId) ?? null;

  const createProxy = useMutation({
    mutationFn: (values: WorkReportFormValues) => {
      if (!selected) {
        throw new Error("Choose a proxy assignment.");
      }

      return readReport(`${workReportsPrefix}`, {
        method: "POST",
        body: JSON.stringify({
          shiftAssignmentId: selected.id,
          startTime: values.startTime,
          endTime: values.endTime,
          minutesWorked: values.minutesWorked,
          completedOrders: values.completedOrders,
          cancelledOrders: values.cancelledOrders,
          notes: values.notes,
          grossEarningsCents: eurosToCents(gross),
          tipsCents: eurosToCents(tips),
          reportedExpensesCents: eurosToCents(expenses),
        }),
      });
    },
    onSuccess: async () => {
      toast.success("Proxy report submitted");
      setProxyOpen(false);
      await invalidateWorkReportQueries(queryClient);
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });

  const columns = useMemo<ColumnDef<AdminWorkReport>[]>(
    () => [
      {
        accessorKey: "date",
        header: "Date",
        cell: ({ row }) => formatCalendarDate(row.original.date),
      },
      {
        id: "assignee",
        header: "Assignee",
        cell: ({ row }) =>
          row.original.assigneeKind === "proxy"
            ? row.original.proxyDisplayName
            : row.original.memberName,
      },
      {
        accessorKey: "glovoAccountLabel",
        header: "Account",
      },
      {
        id: "actual",
        header: "Actual",
        cell: ({ row }) => `${row.original.actualStartTime}–${row.original.actualEndTime}`,
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => <ReportStatusBadge status={row.original.status} />,
      },
      {
        id: "open",
        header: "",
        cell: ({ row }) => (
          <Button variant="outline" size="sm" asChild>
            <Link href={`/dashboard/work-reports/${row.original.id}`}>Open</Link>
          </Button>
        ),
      },
    ],
    [],
  );

  const tableData: PaginatedData<AdminWorkReport> = reports.data ?? {
    data: [],
    meta: { page: pagination.pageIndex, limit: pagination.pageSize, total: 0 },
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-medium">Work reports</h1>
          <p className="text-sm text-muted-foreground">
            Review member reports. Enter proxy reports yourself.
          </p>
        </div>
        <Button onClick={() => setProxyOpen(true)}>Proxy report</Button>
      </div>
      {performance.data ? <PerformanceCards summary={performance.data} /> : null}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search name"
        />
        <select
          className={selectClassName}
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as WorkReportStatusName | "");
            setPagination((current) => ({ ...current, pageIndex: 1 }));
          }}
        >
          <option value="">All statuses</option>
          <option value="submitted">Submitted</option>
          <option value="accepted">Accepted</option>
          <option value="rejected">Rejected</option>
        </select>
        <Input
          type="date"
          value={from}
          onChange={(event) => {
            setFrom(event.target.value);
            setPagination((current) => ({ ...current, pageIndex: 1 }));
          }}
        />
        <Input
          type="date"
          value={to}
          onChange={(event) => {
            setTo(event.target.value);
            setPagination((current) => ({ ...current, pageIndex: 1 }));
          }}
        />
      </div>
      {reports.isError ? (
        <p className="text-sm text-destructive">Reports could not be loaded.</p>
      ) : (
        <DataTable
          columns={columns}
          data={tableData}
          isPending={reports.isPending}
          pagination={pagination}
          onPaginationChange={setPagination}
        />
      )}
      <Modal
        title="Proxy report"
        isOpen={proxyOpen}
        isPending={createProxy.isPending}
        onClose={() => setProxyOpen(false)}
      >
        <div className="space-y-4">
          <label className="block space-y-1.5 text-sm">
            Proxy assignment
            <select
              className={selectClassName}
              value={assignmentId}
              onChange={(event) => setAssignmentId(event.target.value)}
            >
              <option value="">Choose an ended proxy shift</option>
              {proxyChoices.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.proxyDisplayName} · {row.date} {row.startTime}–{row.endTime}
                </option>
              ))}
            </select>
          </label>
          {selected ? (
            <ReportMeasureForm
              key={selected.id}
              date={selected.date}
              defaultValues={{
                ...emptyMeasures,
                startTime: selected.startTime,
                endTime: selected.endTime,
              }}
              gross={gross}
              tips={tips}
              expenses={expenses}
              onGross={setGross}
              onTips={setTips}
              onExpenses={setExpenses}
              pending={createProxy.isPending}
              submitLabel="Submit proxy report"
              onSubmit={(values) => createProxy.mutate(values)}
            />
          ) : (
            <p className="text-sm text-muted-foreground">
              Ended same-day proxy assignments appear here.
            </p>
          )}
        </div>
      </Modal>
    </div>
  );
}
