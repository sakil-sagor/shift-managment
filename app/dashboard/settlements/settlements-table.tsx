"use client";

import { financeRequest, formatEuros, notifyError, useClientReady } from "@/app/dashboard/finance/finance-ui";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { Input } from "@/components/ui/input";
import { PaginatedData } from "@/lib/dataTypes";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef, PaginationState } from "@tanstack/react-table";
import { useState } from "react";

type SettlementRow = {
  id: string;
  memberName: string;
  amountCents: number;
  status: string;
  method: string;
  createdAt: string;
};

export const SettlementsTable = () => {
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 1, pageSize: 10 });
  const [form, setForm] = useState({ walletId: "", amountCents: "", method: "cash", notes: "" });
  const ready = useClientReady();
  const queryClient = useQueryClient();
  const queryKey = `/api/settlements?page=${pagination.pageIndex}&limit=${pagination.pageSize}`;
  const settlements = useQuery({
    queryKey: [queryKey],
    queryFn: () => financeRequest<PaginatedData<SettlementRow>>(queryKey),
    enabled: ready,
  });

  async function refresh() {
    await queryClient.invalidateQueries({ predicate: (query) => String(query.queryKey[0]).startsWith("/api/settlements") });
  }

  const columns: ColumnDef<SettlementRow>[] = [
    { accessorKey: "memberName", header: "Member" },
    { accessorKey: "amountCents", header: "Amount", cell: ({ row }) => formatEuros(row.original.amountCents) },
    { accessorKey: "method", header: "Method" },
    { accessorKey: "status", header: "Status" },
    {
      id: "actions",
      header: "",
      cell: ({ row }) => (
        <div className="flex gap-2">
          {row.original.status === "pending" ? (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                void financeRequest(`/api/settlements/${row.original.id}/post`, { method: "POST" }).then(refresh).catch(notifyError);
              }}
            >
              Post
            </Button>
          ) : null}
          {row.original.status !== "voided" ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                void financeRequest(`/api/settlements/${row.original.id}/void`, { method: "POST" }).then(refresh).catch(notifyError);
              }}
            >
              Void
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Settlements</h1>
        <p className="mt-1 text-sm text-muted-foreground">A posted settlement debits the wallet. Completed rows are voided with a reversal, not edited.</p>
      </div>
      <form
        className="grid gap-3 rounded-lg border bg-background p-4 md:grid-cols-4"
        onSubmit={(event) => {
          event.preventDefault();
          void financeRequest("/api/settlements", {
            method: "POST",
            body: JSON.stringify({ ...form, amountCents: Number(form.amountCents), notes: form.notes || null }),
          })
            .then(refresh)
            .catch(notifyError);
        }}
      >
        <label className="text-sm">
          Wallet id
          <Input value={form.walletId} onChange={(event) => setForm({ ...form, walletId: event.target.value })} required />
        </label>
        <label className="text-sm">
          Cents
          <Input value={form.amountCents} onChange={(event) => setForm({ ...form, amountCents: event.target.value })} required />
        </label>
        <label className="text-sm">
          Method
          <select
            className="mt-1 h-10 w-full rounded-md border bg-background px-3"
            value={form.method}
            onChange={(event) => setForm({ ...form, method: event.target.value })}
          >
            <option value="cash">Cash</option>
            <option value="bank">Bank</option>
            <option value="transfer">Transfer</option>
            <option value="other">Other</option>
          </select>
        </label>
        <div className="flex items-end">
          <Button type="submit">Record settlement</Button>
        </div>
      </form>
      <DataTable
        columns={columns}
        data={settlements.data ?? { data: [], meta: { page: 1, limit: 10, total: 0 } }}
        isPending={settlements.isPending}
        pagination={pagination}
        onPaginationChange={setPagination}
      />
    </div>
  );
};
