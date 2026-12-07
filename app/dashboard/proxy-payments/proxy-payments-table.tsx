"use client";

import { financeRequest, formatEuros, notifyError, useClientReady } from "@/app/dashboard/finance/finance-ui";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { Input } from "@/components/ui/input";
import { PaginatedData } from "@/lib/dataTypes";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef, PaginationState } from "@tanstack/react-table";
import { useState } from "react";

type PaymentRow = {
  id: string;
  proxyDisplayName: string;
  glovoAccountLabel: string;
  minutesWorked: number;
  hourlyRateCents: number;
  amountCents: number;
  status: string;
};

type Outstanding = {
  count: number;
  amountCents: number;
};

export const ProxyPaymentsTable = () => {
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 1, pageSize: 10 });
  const [rate, setRate] = useState({ proxyWorkerId: "", hourlyRateCents: "", effectiveFrom: "2026-01-01" });
  const [workReportId, setWorkReportId] = useState("");
  const ready = useClientReady();
  const queryClient = useQueryClient();
  const queryKey = `/api/proxy-payments?page=${pagination.pageIndex}&limit=${pagination.pageSize}`;
  const payments = useQuery({
    queryKey: [queryKey],
    queryFn: () => financeRequest<PaginatedData<PaymentRow>>(queryKey),
    enabled: ready,
  });
  const outstanding = useQuery({
    queryKey: ["/api/proxy-payments/outstanding"],
    queryFn: () => financeRequest<Outstanding>("/api/proxy-payments/outstanding"),
    enabled: ready,
  });

  async function refresh() {
    await queryClient.invalidateQueries({ predicate: (query) => String(query.queryKey[0]).startsWith("/api/proxy-payments") });
  }

  const columns: ColumnDef<PaymentRow>[] = [
    { accessorKey: "proxyDisplayName", header: "Proxy" },
    { accessorKey: "glovoAccountLabel", header: "Account" },
    { accessorKey: "minutesWorked", header: "Minutes" },
    { accessorKey: "hourlyRateCents", header: "Rate", cell: ({ row }) => formatEuros(row.original.hourlyRateCents) },
    { accessorKey: "amountCents", header: "Amount", cell: ({ row }) => formatEuros(row.original.amountCents) },
    { accessorKey: "status", header: "Status" },
    {
      id: "actions",
      header: "",
      cell: ({ row }) => (
        <div className="flex gap-2">
          {row.original.status === "pending" ? (
            <Button type="button" size="sm" onClick={() => void financeRequest(`/api/proxy-payments/${row.original.id}/pay`, { method: "POST" }).then(refresh).catch(notifyError)}>
              Mark paid
            </Button>
          ) : null}
          {row.original.status !== "voided" ? (
            <Button type="button" size="sm" variant="outline" onClick={() => void financeRequest(`/api/proxy-payments/${row.original.id}/void`, { method: "POST" }).then(refresh).catch(notifyError)}>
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
        <h1 className="text-2xl font-semibold">Proxy payments</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Outstanding {outstanding.data?.count ?? 0} payments, {formatEuros(outstanding.data?.amountCents ?? 0)}. Rates are historical and are not overwritten.
        </p>
      </div>
      <form
        className="grid gap-3 rounded-lg border bg-background p-4 md:grid-cols-4"
        onSubmit={(event) => {
          event.preventDefault();
          void financeRequest("/api/proxy-worker-rates", {
            method: "POST",
            body: JSON.stringify({ ...rate, hourlyRateCents: Number(rate.hourlyRateCents) }),
          }).catch(notifyError);
        }}
      >
        <label className="text-sm">
          Proxy worker id
          <Input value={rate.proxyWorkerId} onChange={(event) => setRate({ ...rate, proxyWorkerId: event.target.value })} required />
        </label>
        <label className="text-sm">
          Hourly cents
          <Input value={rate.hourlyRateCents} onChange={(event) => setRate({ ...rate, hourlyRateCents: event.target.value })} required />
        </label>
        <label className="text-sm">
          Effective date
          <Input type="date" value={rate.effectiveFrom} onChange={(event) => setRate({ ...rate, effectiveFrom: event.target.value })} required />
        </label>
        <div className="flex items-end">
          <Button type="submit">Add rate</Button>
        </div>
      </form>
      <form
        className="flex flex-col gap-3 rounded-lg border bg-background p-4 sm:flex-row sm:items-end"
        onSubmit={(event) => {
          event.preventDefault();
          void financeRequest("/api/proxy-payments", { method: "POST", body: JSON.stringify({ workReportId }) })
            .then(refresh)
            .catch(notifyError);
        }}
      >
        <label className="grow text-sm">
          Accepted proxy report id
          <Input value={workReportId} onChange={(event) => setWorkReportId(event.target.value)} required />
        </label>
        <Button type="submit">Calculate payment</Button>
      </form>
      <DataTable
        columns={columns}
        data={payments.data ?? { data: [], meta: { page: 1, limit: 10, total: 0 } }}
        isPending={payments.isPending}
        pagination={pagination}
        onPaginationChange={setPagination}
      />
    </div>
  );
};
