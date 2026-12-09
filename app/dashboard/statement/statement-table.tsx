"use client";

import {
  AccountFilter,
  emptyPage,
  financeRequest,
  formatEuros,
  notifyError,
  useClientReady,
} from "@/app/dashboard/finance/finance-ui";
import {
  DateRangeFilter,
  isDashboardRange,
  rangeForPreset,
  type DashboardPreset,
} from "@/components/date-range-filter";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { PaginatedData } from "@/lib/dataTypes";
import { formatCountedHours } from "@/lib/work-hours";
import type {
  StatementDaysResponse,
  StatementMemberRow,
} from "@/schema/statementSchema";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef, PaginationState } from "@tanstack/react-table";
import { useEffect, useMemo, useState } from "react";

const initialRange = rangeForPreset("month");

function formatAvg(value: number | null): string {
  if (value === null || !Number.isFinite(value)) {
    return "—";
  }

  return value.toFixed(2);
}

export const StatementTable = () => {
  const ready = useClientReady();
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 1, pageSize: 10 });
  const [preset, setPreset] = useState<DashboardPreset>("month");
  const [from, setFrom] = useState(initialRange.from);
  const [to, setTo] = useState(initialRange.to);
  const [glovoAccountId, setGlovoAccountId] = useState("");
  const [selected, setSelected] = useState<StatementMemberRow | null>(null);

  const rangeValid = isDashboardRange(from, to);

  const listParams = useMemo(() => {
    const params = new URLSearchParams({
      page: String(pagination.pageIndex),
      limit: String(pagination.pageSize),
      from,
      to,
    });
    if (glovoAccountId) {
      params.set("glovoAccountId", glovoAccountId);
    }
    return params.toString();
  }, [pagination.pageIndex, pagination.pageSize, from, to, glovoAccountId]);

  const listUrl = `/api/statements?${listParams}`;

  const daysParams = useMemo(() => {
    const params = new URLSearchParams({ from, to });
    if (glovoAccountId) {
      params.set("glovoAccountId", glovoAccountId);
    }
    return params.toString();
  }, [from, to, glovoAccountId]);

  const daysUrl = selected
    ? `/api/statements/${selected.memberProfileId}/days?${daysParams}`
    : null;

  const statements = useQuery({
    queryKey: [listUrl],
    queryFn: () => financeRequest<PaginatedData<StatementMemberRow>>(listUrl),
    enabled: ready && rangeValid,
  });

  const days = useQuery({
    queryKey: [daysUrl ?? ""],
    queryFn: () => financeRequest<StatementDaysResponse>(daysUrl!),
    enabled: ready && rangeValid && Boolean(daysUrl),
  });

  useEffect(() => {
    if (statements.isError) {
      notifyError(statements.error);
    }
  }, [statements.isError, statements.error]);

  useEffect(() => {
    if (days.isError) {
      notifyError(days.error);
    }
  }, [days.isError, days.error]);

  function resetPage() {
    setPagination((current) => ({ ...current, pageIndex: 1 }));
  }

  const columns: ColumnDef<StatementMemberRow>[] = [
    {
      accessorKey: "name",
      header: "Name",
      cell: ({ row }) => <span className="font-medium">{row.original.name}</span>,
    },
    {
      id: "totalHours",
      header: "Total hours",
      cell: ({ row }) => formatCountedHours(row.original.totalHours),
    },
    {
      id: "totalIncome",
      header: "Total income",
      cell: ({ row }) => formatEuros(row.original.totalIncomeCents),
    },
    {
      id: "totalOrders",
      header: "Total orders",
      cell: ({ row }) => String(row.original.totalOrders),
    },
    {
      id: "avg",
      header: "Avg orders/hour",
      cell: ({ row }) => formatAvg(row.original.avgOrdersPerHour),
    },
    {
      id: "view",
      header: "",
      cell: ({ row }) => (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => setSelected(row.original)}
        >
          View
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Statement</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Member work totals from accepted reports. Hours, income, and orders by period.
        </p>
      </div>

      <div className="space-y-4 rounded-lg border bg-card p-4">
        <DateRangeFilter
          preset={preset}
          from={from}
          to={to}
          onPreset={(nextPreset, nextFrom, nextTo) => {
            setPreset(nextPreset);
            setFrom(nextFrom);
            setTo(nextTo);
            resetPage();
          }}
          onFrom={(value) => {
            setPreset("custom");
            setFrom(value);
            resetPage();
          }}
          onTo={(value) => {
            setPreset("custom");
            setTo(value);
            resetPage();
          }}
        />
        <AccountFilter
          value={glovoAccountId}
          onChange={(value) => {
            setGlovoAccountId(value);
            resetPage();
          }}
        />
      </div>

      {!rangeValid ? (
        <p className="text-sm text-destructive">Choose a valid from/to date range.</p>
      ) : null}
      {statements.isError ? (
        <p className="text-sm text-destructive">Statements could not be loaded.</p>
      ) : null}
      {!statements.isPending && !statements.isError && rangeValid && (statements.data?.data.length ?? 0) === 0 ? (
        <p className="text-sm text-muted-foreground">No members found.</p>
      ) : null}

      <DataTable
        columns={columns}
        data={statements.data ?? emptyPage<StatementMemberRow>()}
        isPending={statements.isPending || !rangeValid}
        pagination={pagination}
        onPaginationChange={(updater) => {
          setPagination((current) => {
            const next = typeof updater === "function" ? updater(current) : updater;
            return { ...next, pageIndex: Math.max(1, next.pageIndex) };
          });
        }}
      />

      <Dialog
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) {
            setSelected(null);
          }
        }}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{selected?.name ?? "Member statement"}</DialogTitle>
            <DialogDescription>
              Day-by-day accepted work · Europe/Madrid · {from} to {to}
            </DialogDescription>
          </DialogHeader>
          {days.isPending ? <p className="text-sm text-muted-foreground">Loading days…</p> : null}
          {days.isError ? (
            <p className="text-sm text-destructive">Day breakdown could not be loaded.</p>
          ) : null}
          {!days.isPending && !days.isError && (days.data?.days.length ?? 0) === 0 ? (
            <p className="text-sm text-muted-foreground">No accepted work in this range.</p>
          ) : null}
          {(days.data?.days.length ?? 0) > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[32rem] border-collapse text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="px-2 py-2 font-medium">Date</th>
                    <th className="px-2 py-2 font-medium">Hours</th>
                    <th className="px-2 py-2 font-medium">Income</th>
                    <th className="px-2 py-2 font-medium">Orders</th>
                    <th className="px-2 py-2 font-medium">Avg orders/hour</th>
                  </tr>
                </thead>
                <tbody>
                  {(days.data?.days ?? []).map((row) => (
                    <tr key={row.date} className="border-b last:border-0">
                      <td className="whitespace-nowrap px-2 py-2">{row.date}</td>
                      <td className="px-2 py-2">{formatCountedHours(row.hours)}</td>
                      <td className="px-2 py-2">{formatEuros(row.incomeCents)}</td>
                      <td className="px-2 py-2">{row.orders}</td>
                      <td className="px-2 py-2">{formatAvg(row.avgOrdersPerHour)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
};
