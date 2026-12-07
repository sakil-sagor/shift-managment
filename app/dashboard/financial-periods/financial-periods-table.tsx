"use client";

import { AccountFilter, financeRequest, notifyError, useClientReady } from "@/app/dashboard/finance/finance-ui";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { Input } from "@/components/ui/input";
import { PaginatedData } from "@/lib/dataTypes";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef, PaginationState } from "@tanstack/react-table";
import Link from "next/link";
import { useState } from "react";

type PeriodRow = {
  id: string;
  glovoAccountLabel: string;
  startDate: string;
  endDate: string;
  status: string;
  distributionMethod: string;
  remainingPoolCents: number | null;
};

export const FinancialPeriodsTable = () => {
  const [accountId, setAccountId] = useState("");
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 1, pageSize: 10 });
  const [form, setForm] = useState({
    glovoAccountId: "",
    startDate: "2026-11-30",
    endDate: "2026-12-06",
    distributionMethod: "equal",
  });
  const ready = useClientReady();
  const queryClient = useQueryClient();
  const queryKey = `/api/financial-periods?page=${pagination.pageIndex}&limit=${pagination.pageSize}&glovoAccountId=${accountId}`;
  const periods = useQuery({
    queryKey: [queryKey],
    queryFn: () => financeRequest<PaginatedData<PeriodRow>>(queryKey),
    enabled: ready,
  });
  const columns: ColumnDef<PeriodRow>[] = [
    { accessorKey: "glovoAccountLabel", header: "Account" },
    { accessorKey: "startDate", header: "Start" },
    { accessorKey: "endDate", header: "End" },
    { accessorKey: "distributionMethod", header: "Method" },
    { accessorKey: "status", header: "Status" },
    {
      id: "open",
      header: "",
      cell: ({ row }) => (
        <Link className="underline" href={`/dashboard/financial-periods/${row.original.id}`}>
          Open
        </Link>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Financial periods</h1>
        <p className="mt-1 text-sm text-muted-foreground">Dates are Madrid calendar dates. Periods for one account cannot overlap.</p>
      </div>
      <form
        className="grid gap-3 rounded-lg border bg-background p-4 md:grid-cols-2 xl:grid-cols-5"
        onSubmit={(event) => {
          event.preventDefault();
          void financeRequest("/api/financial-periods", { method: "POST", body: JSON.stringify(form) })
            .then(() => queryClient.invalidateQueries({ predicate: (query) => String(query.queryKey[0]).startsWith("/api/financial-periods") }))
            .catch(notifyError);
        }}
      >
        <label className="text-sm">
          Account id
          <Input value={form.glovoAccountId} onChange={(event) => setForm({ ...form, glovoAccountId: event.target.value })} required />
        </label>
        <label className="text-sm">
          Start
          <Input type="date" value={form.startDate} onChange={(event) => setForm({ ...form, startDate: event.target.value })} required />
        </label>
        <label className="text-sm">
          End
          <Input type="date" value={form.endDate} onChange={(event) => setForm({ ...form, endDate: event.target.value })} required />
        </label>
        <label className="text-sm">
          Distribution
          <select
            className="mt-1 h-10 w-full rounded-md border bg-background px-3"
            value={form.distributionMethod}
            onChange={(event) => setForm({ ...form, distributionMethod: event.target.value })}
          >
            <option value="equal">Equal</option>
            <option value="hours">Hours</option>
            <option value="custom">Custom</option>
          </select>
        </label>
        <div className="flex items-end">
          <Button type="submit">Create period</Button>
        </div>
      </form>
      <AccountFilter value={accountId} onChange={setAccountId} />
      <DataTable
        columns={columns}
        data={periods.data ?? { data: [], meta: { page: 1, limit: 10, total: 0 } }}
        isPending={periods.isPending}
        pagination={pagination}
        onPaginationChange={setPagination}
      />
    </div>
  );
};
