"use client";

import { financeRequest, formatEuros, useClientReady } from "@/app/dashboard/finance/finance-ui";
import { DataTable } from "@/components/ui/data-table";
import { Input } from "@/components/ui/input";
import { PaginatedData } from "@/lib/dataTypes";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef, PaginationState } from "@tanstack/react-table";
import { useEffect, useState } from "react";

type WalletRow = {
  memberProfileId: string;
  memberName: string;
  email: string;
  status: string;
  walletId: string | null;
  cachedBalanceCents: number;
};

const columns: ColumnDef<WalletRow>[] = [
  { accessorKey: "memberName", header: "Member" },
  { accessorKey: "email", header: "Email" },
  { accessorKey: "status", header: "Status" },
  {
    accessorKey: "cachedBalanceCents",
    header: "Balance",
    cell: ({ row }) => formatEuros(row.original.cachedBalanceCents),
  },
  { accessorKey: "walletId", header: "Wallet" },
];

export const WalletsTable = () => {
  const ready = useClientReady();
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 1, pageSize: 10 });

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const queryKey = `/api/wallets?page=${pagination.pageIndex}&limit=${pagination.pageSize}&search=${encodeURIComponent(debounced)}`;
  const wallets = useQuery({
    queryKey: [queryKey],
    queryFn: () => financeRequest<PaginatedData<WalletRow>>(queryKey),
    enabled: ready,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Wallets</h1>
        <p className="mt-1 text-sm text-muted-foreground">Member balances come from the ledger. A member only sees their own wallet.</p>
      </div>
      <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search members" className="max-w-sm" />
      <DataTable
        columns={columns}
        data={wallets.data ?? { data: [], meta: { page: 1, limit: 10, total: 0 } }}
        isPending={wallets.isPending}
        pagination={pagination}
        onPaginationChange={setPagination}
      />
    </div>
  );
};
