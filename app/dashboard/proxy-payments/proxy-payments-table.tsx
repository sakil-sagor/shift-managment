"use client";

import { financeRequest, formatEuros, notifyError, useClientReady } from "@/app/dashboard/finance/finance-ui";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { PaginatedData } from "@/lib/dataTypes";
import { formatCalendarDate, formatMadrid } from "@/lib/madrid-time";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef, PaginationState } from "@tanstack/react-table";
import { useMemo, useState } from "react";
import { toast } from "sonner";

type PaymentFilters = {
  search: string;
  from: string;
  to: string;
};

type PaymentRow = {
  id: string;
  proxyDisplayName: string;
  glovoAccountLabel: string;
  workDate: string;
  minutesWorked: number;
  hourlyRateCents: number;
  amountCents: number;
  status: string;
};

type PaymentSummary = {
  totalPayableCents: number;
  totalPaidCents: number;
  remainingBalanceCents: number;
};

type PaymentEvent = {
  id: string;
  status: string;
  amountCents: number;
  note: string | null;
  actorName: string | null;
  createdAt: string;
};

const emptyFilters: PaymentFilters = { search: "", from: "", to: "" };

function buildFilterQuery(filters: PaymentFilters): string {
  const params = new URLSearchParams();
  if (filters.search.trim()) {
    params.set("search", filters.search.trim());
  }
  if (filters.from) {
    params.set("from", filters.from);
  }
  if (filters.to) {
    params.set("to", filters.to);
  }
  const value = params.toString();
  return value ? `&${value}` : "";
}

function workDateLabel(iso: string): string {
  return formatCalendarDate(formatMadrid(new Date(iso)).date);
}

function formatHours(minutesWorked: number): string {
  const hours = minutesWorked / 60;
  return Number.isInteger(hours) ? String(hours) : hours.toFixed(2);
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-lg border bg-card p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 break-words text-xl font-medium">{value}</p>
    </div>
  );
}

export const ProxyPaymentsTable = () => {
  const ready = useClientReady();
  const queryClient = useQueryClient();
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 1, pageSize: 10 });
  const [draft, setDraft] = useState<PaymentFilters>(emptyFilters);
  const [applied, setApplied] = useState<PaymentFilters>(emptyFilters);
  const [payTarget, setPayTarget] = useState<PaymentRow | null>(null);
  const [payPending, setPayPending] = useState(false);
  const [historyTarget, setHistoryTarget] = useState<PaymentRow | null>(null);
  const [voidPendingId, setVoidPendingId] = useState<string | null>(null);

  const filterQuery = useMemo(() => buildFilterQuery(applied), [applied]);
  const listUrl = `/api/proxy-payments?page=${pagination.pageIndex}&limit=${pagination.pageSize}${filterQuery}`;
  const summaryUrl = `/api/proxy-payments/summary?page=1&limit=1${filterQuery}`;

  const payments = useQuery({
    queryKey: [listUrl],
    queryFn: () => financeRequest<PaginatedData<PaymentRow>>(listUrl),
    enabled: ready,
  });

  const summary = useQuery({
    queryKey: [summaryUrl],
    queryFn: () => financeRequest<PaymentSummary>(summaryUrl),
    enabled: ready,
  });

  const history = useQuery({
    queryKey: [`/api/proxy-payments/${historyTarget?.id ?? ""}/events`],
    queryFn: () =>
      financeRequest<{ data: PaymentEvent[] }>(`/api/proxy-payments/${historyTarget?.id}/events`),
    enabled: ready && historyTarget !== null,
  });

  async function refresh() {
    await queryClient.invalidateQueries({
      predicate: (query) => String(query.queryKey[0]).startsWith("/api/proxy-payments"),
    });
  }

  function applySearch() {
    if (draft.from && draft.to && draft.from > draft.to) {
      toast.error("Date From must be on or before Date To.");
      return;
    }
    setApplied({ ...draft });
    setPagination((current) => ({ ...current, pageIndex: 1 }));
  }

  function clearSearch() {
    setDraft(emptyFilters);
    setApplied(emptyFilters);
    setPagination((current) => ({ ...current, pageIndex: 1 }));
  }

  async function confirmPay() {
    if (!payTarget) {
      return;
    }

    setPayPending(true);
    try {
      await financeRequest(`/api/proxy-payments/${payTarget.id}/pay`, { method: "POST" });
      toast.success("Payment marked as paid.");
      setPayTarget(null);
      await refresh();
    } catch (error) {
      notifyError(error);
    } finally {
      setPayPending(false);
    }
  }

  async function voidPayment(id: string) {
    setVoidPendingId(id);
    try {
      await financeRequest(`/api/proxy-payments/${id}/void`, { method: "POST" });
      toast.success("Payment voided.");
      await refresh();
    } catch (error) {
      notifyError(error);
    } finally {
      setVoidPendingId(null);
    }
  }

  const columns: ColumnDef<PaymentRow>[] = [
    { accessorKey: "proxyDisplayName", header: "Proxy" },
    {
      accessorKey: "workDate",
      header: "Work date",
      cell: ({ row }) => workDateLabel(row.original.workDate),
    },
    { accessorKey: "glovoAccountLabel", header: "Account" },
    {
      accessorKey: "minutesWorked",
      header: "Hours",
      cell: ({ row }) => formatHours(row.original.minutesWorked),
    },
    {
      accessorKey: "hourlyRateCents",
      header: "Rate",
      cell: ({ row }) => formatEuros(row.original.hourlyRateCents),
    },
    {
      accessorKey: "amountCents",
      header: "Amount",
      cell: ({ row }) => formatEuros(row.original.amountCents),
    },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) => <span className="capitalize">{row.original.status}</span>,
    },
    {
      id: "actions",
      header: "",
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-2">
          {row.original.status === "pending" ? (
            <Button type="button" size="sm" onClick={() => setPayTarget(row.original)}>
              Pay Now
            </Button>
          ) : null}
          <Button type="button" size="sm" variant="outline" onClick={() => setHistoryTarget(row.original)}>
            History
          </Button>
          {row.original.status !== "voided" ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={voidPendingId === row.original.id}
              onClick={() => void voidPayment(row.original.id)}
            >
              Void
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  const total = payments.data?.meta.total ?? 0;
  const showEmpty = ready && !payments.isPending && total === 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Proxy Payments</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Payments appear when a proxy work report is accepted. Pay pending rows or review history.
        </p>
      </div>

      <form
        className="grid gap-3 rounded-lg border bg-background p-4 sm:grid-cols-2 lg:grid-cols-5"
        onSubmit={(event) => {
          event.preventDefault();
          applySearch();
        }}
      >
        <label className="text-sm lg:col-span-2">
          Proxy Worker Name
          <Input
            className="mt-1"
            value={draft.search}
            onChange={(event) => setDraft({ ...draft, search: event.target.value })}
            placeholder="Search by name"
          />
        </label>
        <label className="text-sm">
          Date From
          <Input
            className="mt-1"
            type="date"
            value={draft.from}
            onChange={(event) => setDraft({ ...draft, from: event.target.value })}
          />
        </label>
        <label className="text-sm">
          Date To
          <Input
            className="mt-1"
            type="date"
            value={draft.to}
            onChange={(event) => setDraft({ ...draft, to: event.target.value })}
          />
        </label>
        <div className="flex items-end gap-2">
          <Button type="submit">Search</Button>
          <Button type="button" variant="outline" onClick={clearSearch}>
            Clear
          </Button>
        </div>
      </form>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <SummaryCard
          label="Total Payable"
          value={formatEuros(summary.data?.totalPayableCents ?? 0)}
        />
        <SummaryCard label="Total Paid" value={formatEuros(summary.data?.totalPaidCents ?? 0)} />
        <SummaryCard
          label="Remaining Balance"
          value={formatEuros(summary.data?.remainingBalanceCents ?? 0)}
        />
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">Payments</h2>
        {showEmpty ? (
          <div className="rounded-lg border border-dashed bg-card p-8 text-center">
            <p className="text-sm font-medium">No proxy payments found</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Accept a proxy work report to create a payment, or clear filters to see all records.
            </p>
          </div>
        ) : (
          <DataTable
            columns={columns}
            data={payments.data ?? { data: [], meta: { page: 1, limit: 10, total: 0 } }}
            isPending={payments.isPending}
            pagination={pagination}
            onPaginationChange={setPagination}
          />
        )}
      </section>

      <Modal
        title="Pay Now"
        isOpen={payTarget !== null}
        isPending={payPending}
        onClose={() => {
          if (!payPending) {
            setPayTarget(null);
          }
        }}
      >
        {payTarget ? (
          <div className="space-y-4 pb-5">
            <p className="text-sm text-muted-foreground">
              Confirm payment for this pending proxy work.
            </p>
            <dl className="grid gap-2 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Proxy</dt>
                <dd className="font-medium">{payTarget.proxyDisplayName}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Work date</dt>
                <dd className="font-medium">{workDateLabel(payTarget.workDate)}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Hours</dt>
                <dd className="font-medium">{formatHours(payTarget.minutesWorked)}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Amount</dt>
                <dd className="font-medium">{formatEuros(payTarget.amountCents)}</dd>
              </div>
            </dl>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={payPending}
                onClick={() => setPayTarget(null)}
              >
                Cancel
              </Button>
              <Button type="button" disabled={payPending} onClick={() => void confirmPay()}>
                {payPending ? "Paying…" : "Confirm payment"}
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        title="Payment history"
        isOpen={historyTarget !== null}
        isPending={false}
        onClose={() => setHistoryTarget(null)}
      >
        {historyTarget ? (
          <div className="space-y-4 pb-5">
            <p className="text-sm text-muted-foreground">
              {historyTarget.proxyDisplayName} · {formatEuros(historyTarget.amountCents)} ·{" "}
              {workDateLabel(historyTarget.workDate)}
            </p>
            {history.isPending ? (
              <p className="text-sm text-muted-foreground">Loading history…</p>
            ) : null}
            {history.isError ? (
              <p className="text-sm text-destructive">{history.error.message}</p>
            ) : null}
            {!history.isPending && (history.data?.data.length ?? 0) === 0 ? (
              <p className="text-sm text-muted-foreground">No history events for this payment.</p>
            ) : null}
            <div className="max-h-80 space-y-2 overflow-y-auto">
              {(history.data?.data ?? []).map((event) => (
                <article key={event.id} className="rounded-lg border bg-background p-3 text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="font-medium capitalize">{event.status}</p>
                    <p className="text-muted-foreground">
                      {formatMadrid(new Date(event.createdAt)).date}{" "}
                      {formatMadrid(new Date(event.createdAt)).time}
                    </p>
                  </div>
                  <p className="mt-1 text-muted-foreground">
                    {formatEuros(event.amountCents)}
                    {event.actorName ? ` · ${event.actorName}` : ""}
                    {event.note ? ` · ${event.note}` : ""}
                  </p>
                </article>
              ))}
            </div>
            <div className="flex justify-end">
              <Button type="button" variant="outline" onClick={() => setHistoryTarget(null)}>
                Close
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
};
