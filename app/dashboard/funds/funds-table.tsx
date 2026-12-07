"use client";

import { AccountFilter, financeRequest, formatEuros, useClientReady } from "@/app/dashboard/finance/finance-ui";
import { DataTable } from "@/components/ui/data-table";
import { Input } from "@/components/ui/input";
import { PaginatedData } from "@/lib/dataTypes";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef, PaginationState } from "@tanstack/react-table";
import { useState } from "react";

type FundRow = {
  id: string;
  glovoAccountLabel: string;
  kind: string;
  cachedBalanceCents: number;
};

type LedgerRow = {
  id: string;
  entryType: string;
  amountCents: number;
  glovoAccountLabel: string | null;
  memberName: string | null;
  memo: string | null;
  postedAt: string;
};

const fundColumns: ColumnDef<FundRow>[] = [
  { accessorKey: "glovoAccountLabel", header: "Account" },
  { accessorKey: "kind", header: "Fund" },
  {
    accessorKey: "cachedBalanceCents",
    header: "Balance",
    cell: ({ row }) => formatEuros(row.original.cachedBalanceCents),
  },
];

const ledgerColumns: ColumnDef<LedgerRow>[] = [
  { accessorKey: "postedAt", header: "Posted", cell: ({ row }) => row.original.postedAt.slice(0, 16).replace("T", " ") },
  { accessorKey: "entryType", header: "Type" },
  { accessorKey: "amountCents", header: "Cents" },
  { accessorKey: "glovoAccountLabel", header: "Account" },
  { accessorKey: "memberName", header: "Member" },
  { accessorKey: "memo", header: "Memo" },
];

export const FundsTable = () => {
  const ready = useClientReady();
  const [accountId, setAccountId] = useState("");
  const [periodId, setPeriodId] = useState("");
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 1, pageSize: 10 });
  const funds = useQuery({
    queryKey: [`/api/funds?glovoAccountId=${accountId}`],
    queryFn: () => financeRequest<{ data: FundRow[] }>(`/api/funds?glovoAccountId=${accountId}`),
    enabled: ready,
  });
  const ledgerKey = `/api/ledger?page=${pagination.pageIndex}&limit=${pagination.pageSize}&glovoAccountId=${accountId}&financialPeriodId=${periodId}`;
  const ledger = useQuery({
    queryKey: [ledgerKey],
    queryFn: () => financeRequest<PaginatedData<LedgerRow>>(ledgerKey),
    enabled: ready,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Funds and ledger</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Each Glovo account has its own rental, reserve, maintenance, and remaining fund. Balances change only through ledger entries.
        </p>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row">
        <AccountFilter value={accountId} onChange={setAccountId} />
        <label className="flex w-full flex-col gap-1 text-sm sm:w-64">
          Period id
          <Input value={periodId} onChange={(event) => setPeriodId(event.target.value)} />
        </label>
      </div>
      <DataTable
        columns={fundColumns}
        data={{ data: funds.data?.data ?? [], meta: { page: 1, limit: Math.max(funds.data?.data.length ?? 1, 1), total: funds.data?.data.length ?? 0 } }}
        isPending={funds.isPending}
        pagination={{ pageIndex: 1, pageSize: Math.max(funds.data?.data.length ?? 10, 10) }}
        onPaginationChange={() => undefined}
      />
      <h2 className="text-lg font-medium">Ledger</h2>
      <DataTable
        columns={ledgerColumns}
        data={ledger.data ?? { data: [], meta: { page: 1, limit: 10, total: 0 } }}
        isPending={ledger.isPending}
        pagination={pagination}
        onPaginationChange={setPagination}
      />
    </div>
  );
};
