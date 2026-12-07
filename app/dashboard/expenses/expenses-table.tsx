"use client";

import { AccountFilter, financeRequest, formatEuros, notifyError, useClientReady } from "@/app/dashboard/finance/finance-ui";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { Input } from "@/components/ui/input";
import { PaginatedData } from "@/lib/dataTypes";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef, PaginationState } from "@tanstack/react-table";
import { useState } from "react";

type ExpenseRow = {
  id: string;
  glovoAccountLabel: string | null;
  category: string;
  description: string;
  amountCents: number;
  fundKind: string | null;
  incurredAt: string;
};

export const ExpensesTable = () => {
  const [accountId, setAccountId] = useState("");
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 1, pageSize: 10 });
  const [form, setForm] = useState({
    glovoAccountId: "",
    category: "",
    description: "",
    amountCents: "",
    incurredOn: "2026-12-01",
    fundAccountId: "",
  });
  const ready = useClientReady();
  const queryClient = useQueryClient();
  const queryKey = `/api/expenses?page=${pagination.pageIndex}&limit=${pagination.pageSize}&glovoAccountId=${accountId}`;
  const expenses = useQuery({
    queryKey: [queryKey],
    queryFn: () => financeRequest<PaginatedData<ExpenseRow>>(queryKey),
    enabled: ready,
  });

  async function refresh() {
    await queryClient.invalidateQueries({ predicate: (query) => String(query.queryKey[0]).startsWith("/api/expenses") });
  }

  const columns: ColumnDef<ExpenseRow>[] = [
    { accessorKey: "glovoAccountLabel", header: "Account" },
    { accessorKey: "category", header: "Category" },
    { accessorKey: "description", header: "Description" },
    { accessorKey: "amountCents", header: "Amount", cell: ({ row }) => formatEuros(row.original.amountCents) },
    { accessorKey: "fundKind", header: "Fund" },
    { accessorKey: "incurredAt", header: "Date", cell: ({ row }) => row.original.incurredAt.slice(0, 10) },
    {
      id: "reverse",
      header: "",
      cell: ({ row }) =>
        row.original.fundKind ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              void financeRequest(`/api/expenses/${row.original.id}/reverse`, { method: "POST" }).then(refresh).catch(notifyError);
            }}
          >
            Reverse
          </Button>
        ) : null,
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Expenses</h1>
        <p className="mt-1 text-sm text-muted-foreground">Expenses do not change accepted report earnings. A fund impact is a ledger debit.</p>
      </div>
      <form
        className="grid gap-3 rounded-lg border bg-background p-4 md:grid-cols-2 xl:grid-cols-3"
        onSubmit={(event) => {
          event.preventDefault();
          void financeRequest("/api/expenses", {
            method: "POST",
            body: JSON.stringify({
              ...form,
              amountCents: Number(form.amountCents),
              fundAccountId: form.fundAccountId || null,
            }),
          })
            .then(refresh)
            .catch(notifyError);
        }}
      >
        <label className="text-sm">
          Account id
          <Input value={form.glovoAccountId} onChange={(event) => setForm({ ...form, glovoAccountId: event.target.value })} required />
        </label>
        <label className="text-sm">
          Category
          <Input value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} required />
        </label>
        <label className="text-sm">
          Description
          <Input value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} required />
        </label>
        <label className="text-sm">
          Cents
          <Input value={form.amountCents} onChange={(event) => setForm({ ...form, amountCents: event.target.value })} required />
        </label>
        <label className="text-sm">
          Date
          <Input type="date" value={form.incurredOn} onChange={(event) => setForm({ ...form, incurredOn: event.target.value })} required />
        </label>
        <label className="text-sm">
          Fund id, optional
          <Input value={form.fundAccountId} onChange={(event) => setForm({ ...form, fundAccountId: event.target.value })} />
        </label>
        <div className="flex items-end">
          <Button type="submit">Record expense</Button>
        </div>
      </form>
      <AccountFilter value={accountId} onChange={setAccountId} />
      <DataTable
        columns={columns}
        data={expenses.data ?? { data: [], meta: { page: 1, limit: 10, total: 0 } }}
        isPending={expenses.isPending}
        pagination={pagination}
        onPaginationChange={setPagination}
      />
    </div>
  );
};
