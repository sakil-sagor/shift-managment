"use client";

import { AccountFilter, financeRequest, formatEuros, notifyError, useClientReady } from "@/app/dashboard/finance/finance-ui";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { Input } from "@/components/ui/input";
import { PaginatedData } from "@/lib/dataTypes";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef, PaginationState } from "@tanstack/react-table";
import { useState } from "react";

type RuleRow = {
  id: string;
  glovoAccountLabel: string;
  version: number;
  name: string;
  rentalShareBps: number;
  reserveShareBps: number;
  maintenanceShareBps: number;
  remainingShareBps: number;
  effectiveFrom: string;
};

const columns: ColumnDef<RuleRow>[] = [
  { accessorKey: "glovoAccountLabel", header: "Account" },
  { accessorKey: "version", header: "Version" },
  { accessorKey: "name", header: "Name" },
  { accessorKey: "rentalShareBps", header: "Rental bps" },
  { accessorKey: "reserveShareBps", header: "Reserve bps" },
  { accessorKey: "maintenanceShareBps", header: "Maintenance bps" },
  { accessorKey: "remainingShareBps", header: "Remaining bps" },
  {
    accessorKey: "effectiveFrom",
    header: "Effective",
    cell: ({ row }) => row.original.effectiveFrom.slice(0, 10),
  },
];

function percent(centsExample: number, bps: number): string {
  return formatEuros(Math.floor((centsExample * bps) / 10000));
}

export const FinancialRulesTable = () => {
  const [accountId, setAccountId] = useState("");
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 1, pageSize: 10 });
  const [form, setForm] = useState({
    glovoAccountId: "",
    name: "",
    rentalShareBps: "2500",
    reserveShareBps: "700",
    maintenanceShareBps: "500",
    remainingShareBps: "6300",
    effectiveFrom: "2026-01-01",
  });
  const ready = useClientReady();
  const queryClient = useQueryClient();
  const queryKey = `/api/financial-rules?page=${pagination.pageIndex}&limit=${pagination.pageSize}&glovoAccountId=${accountId}`;
  const rules = useQuery({
    queryKey: [queryKey],
    queryFn: () => financeRequest<PaginatedData<RuleRow>>(queryKey),
    enabled: ready,
  });
  const shareTotal =
    Number(form.rentalShareBps) +
    Number(form.reserveShareBps) +
    Number(form.maintenanceShareBps) +
    Number(form.remainingShareBps);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Financial rules</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Rules are versioned. A new version applies to later reports and does not change a snapshot that was already stored.
          Shares are basis points and must total 10000. On a €100 report this example pays rental {percent(10000, Number(form.rentalShareBps) || 0)}.
        </p>
      </div>
      <form
        className="grid gap-3 rounded-lg border bg-background p-4 md:grid-cols-2 xl:grid-cols-4"
        onSubmit={(event) => {
          event.preventDefault();
          void financeRequest("/api/financial-rules", {
            method: "POST",
            body: JSON.stringify({
              ...form,
              rentalShareBps: Number(form.rentalShareBps),
              reserveShareBps: Number(form.reserveShareBps),
              maintenanceShareBps: Number(form.maintenanceShareBps),
              remainingShareBps: Number(form.remainingShareBps),
            }),
          })
            .then(() => queryClient.invalidateQueries({ predicate: (query) => String(query.queryKey[0]).startsWith("/api/financial-rules") }))
            .catch(notifyError);
        }}
      >
        <label className="text-sm">
          Account id
          <Input value={form.glovoAccountId} onChange={(event) => setForm({ ...form, glovoAccountId: event.target.value })} required />
        </label>
        <label className="text-sm">
          Name
          <Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required />
        </label>
        <label className="text-sm">
          Effective date
          <Input type="date" value={form.effectiveFrom} onChange={(event) => setForm({ ...form, effectiveFrom: event.target.value })} required />
        </label>
        {(["rentalShareBps", "reserveShareBps", "maintenanceShareBps", "remainingShareBps"] as const).map((field) => (
          <label key={field} className="text-sm">
            {field.replace("ShareBps", "")}
            <Input value={form[field]} onChange={(event) => setForm({ ...form, [field]: event.target.value })} required />
          </label>
        ))}
        <div className="flex items-end justify-between gap-3 md:col-span-2">
          <p className={shareTotal === 10000 ? "text-sm" : "text-sm text-destructive"}>Total {shareTotal} / 10000</p>
          <Button type="submit">Save new version</Button>
        </div>
      </form>
      <AccountFilter value={accountId} onChange={setAccountId} />
      <DataTable
        columns={columns}
        data={rules.data ?? { data: [], meta: { page: 1, limit: 10, total: 0 } }}
        isPending={rules.isPending}
        pagination={pagination}
        onPaginationChange={setPagination}
      />
    </div>
  );
};
