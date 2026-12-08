"use client";

import {
  PerformanceCards,
  ReportStatusBadge,
  readReport,
  selectClassName,
  workReportsPrefix,
} from "@/app/dashboard/work-reports/work-reports-ui";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { Input } from "@/components/ui/input";
import type { PaginatedData } from "@/lib/dataTypes";
import { formatCalendarDate } from "@/lib/madrid-time";
import type {
  AdminWorkReport,
  PerformanceSummary,
  WorkReportStatusName,
} from "@/schema/workReportSchema";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef, PaginationState } from "@tanstack/react-table";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

function formatHours(minutesWorked: number): string {
  const hours = minutesWorked / 60;
  return Number.isInteger(hours) ? String(hours) : hours.toFixed(2);
}

function formatRate(cents: number | null): string {
  if (cents === null) {
    return "—";
  }
  return new Intl.NumberFormat("es-ES", {
    style: "currency",
    currency: "EUR",
  }).format(cents / 100);
}

export function WorkReportsTable() {
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 1,
    pageSize: 10,
  });
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [status, setStatus] = useState<WorkReportStatusName | "">("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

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
        id: "hours",
        header: "Hours",
        cell: ({ row }) => formatHours(row.original.minutesWorked),
      },
      {
        id: "rate",
        header: "Rate",
        cell: ({ row }) =>
          row.original.assigneeKind === "proxy"
            ? formatRate(row.original.hourlyRateCents)
            : "—",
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
      <div>
        <h1 className="text-2xl font-medium">Work reports</h1>
        <p className="text-sm text-muted-foreground">
          Review member reports and complete proxy drafts after the shift ends.
        </p>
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
          <option value="draft">Draft</option>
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
    </div>
  );
}
