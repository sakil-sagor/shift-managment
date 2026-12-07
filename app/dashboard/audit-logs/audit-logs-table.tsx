"use client";

import {
  emptyPage,
  financeRequest,
  notifyError,
  useClientReady,
  useGlovoAccounts,
} from "@/app/dashboard/finance/finance-ui";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { formatDateTime } from "@/lib/date-format";
import type { PaginatedData } from "@/lib/dataTypes";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef, PaginationState } from "@tanstack/react-table";
import { useEffect, useState } from "react";

type AuditRow = {
  id: string;
  actorUserId: string | null;
  actorName: string | null;
  actorEmail: string | null;
  action: string;
  entityType: string;
  entityId: string;
  glovoAccountId: string | null;
  glovoAccountLabel: string | null;
  shiftId: string | null;
  shiftAssignmentId: string | null;
  workReportId: string | null;
  scheduleWeekId: string | null;
  financialPeriodId: string | null;
  createdAt: string;
};

type AuditDetail = AuditRow & {
  before: unknown;
  after: unknown;
};

type UserOption = {
  id: string;
  name: string;
  email: string;
};

const actions = [
  "member.create",
  "member.update",
  "member.activate",
  "member.deactivate",
  "glovo_account.created",
  "glovo_account.updated",
  "glovo_account.credentials_updated",
  "glovo_account.activated",
  "glovo_account.deactivated",
  "schedule_week.create",
  "schedule_week.publish",
  "schedule_week.close",
  "shift.create",
  "shift.update",
  "shift.delete",
  "assignment.request",
  "assignment.approve",
  "assignment.reject",
  "assignment.cancel",
  "assignment.direct_assign",
  "assignment.reassign",
  "proxy_worker.create",
  "proxy_worker.update",
  "proxy_worker.activate",
  "proxy_worker.deactivate",
  "work_report.submit",
  "work_report.update",
  "work_report.resubmit",
  "work_report.accept",
  "work_report.reject",
  "financial_rule.create",
  "financial_period.create",
  "financial_period.calculate",
  "financial_period.reopen",
  "financial_period.post",
  "financial_period.void",
  "settlement.create",
  "settlement.post",
  "settlement.void",
  "proxy_rate.create",
  "proxy_payment.create",
  "proxy_payment.pay",
  "proxy_payment.void",
  "expense.create",
  "expense.reverse",
];

const entityTypes = [
  "member_profiles",
  "glovo_accounts",
  "schedule_weeks",
  "shifts",
  "shift_assignments",
  "proxy_workers",
  "work_reports",
  "financial_rules",
  "financial_periods",
  "payment_settlements",
  "proxy_payments",
  "expenses",
];

const selectClassName =
  "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";

function actorLabel(row: Pick<AuditRow, "actorName" | "actorEmail">): string {
  return row.actorName || row.actorEmail || "Unknown";
}

function formatMeta(value: unknown): string {
  if (value === null || value === undefined) {
    return "None";
  }

  return JSON.stringify(value, null, 2);
}

function relatedLine(label: string, value: string | null) {
  if (!value) {
    return null;
  }

  return (
    <p className="break-all text-sm">
      <span className="text-muted-foreground">{label}: </span>
      {value}
    </p>
  );
}

export const AuditLogsTable = () => {
  const ready = useClientReady();
  const accounts = useGlovoAccounts();
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 1, pageSize: 10 });
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [actorUserId, setActorUserId] = useState("");
  const [action, setAction] = useState("");
  const [entityType, setEntityType] = useState("");
  const [glovoAccountId, setGlovoAccountId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPagination((current) => ({ ...current, pageIndex: 1 }));
    }, 400);

    return () => clearTimeout(timer);
  }, [search]);

  const users = useQuery({
    queryKey: ["/api/users?page=1&limit=100"],
    queryFn: () => financeRequest<PaginatedData<UserOption>>("/api/users?page=1&limit=100"),
    enabled: ready,
  });

  const params = new URLSearchParams({
    page: String(pagination.pageIndex),
    limit: String(pagination.pageSize),
  });
  if (debouncedSearch) params.set("search", debouncedSearch);
  if (actorUserId) params.set("actorUserId", actorUserId);
  if (action) params.set("action", action);
  if (entityType) params.set("entityType", entityType);
  if (glovoAccountId) params.set("glovoAccountId", glovoAccountId);
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  const queryKey = `/api/audit-logs?${params.toString()}`;

  const logs = useQuery({
    queryKey: [queryKey],
    queryFn: () => financeRequest<PaginatedData<AuditRow>>(queryKey),
    enabled: ready,
  });
  const detail = useQuery({
    queryKey: [`/api/audit-logs/${selectedId ?? ""}`],
    queryFn: () => financeRequest<AuditDetail>(`/api/audit-logs/${selectedId}`),
    enabled: ready && Boolean(selectedId),
  });

  useEffect(() => {
    if (logs.isError) {
      notifyError(logs.error);
    }
  }, [logs.isError, logs.error]);

  useEffect(() => {
    if (detail.isError) {
      notifyError(detail.error);
    }
  }, [detail.isError, detail.error]);

  function resetPage() {
    setPagination((current) => ({ ...current, pageIndex: 1 }));
  }

  const columns: ColumnDef<AuditRow>[] = [
    {
      id: "actor",
      header: "Actor",
      cell: ({ row }) => (
        <div className="min-w-36">
          <p>{actorLabel(row.original)}</p>
          {row.original.actorEmail ? (
            <p className="text-xs text-muted-foreground">{row.original.actorEmail}</p>
          ) : null}
        </div>
      ),
    },
    { accessorKey: "action", header: "Action" },
    { accessorKey: "entityType", header: "Entity" },
    {
      accessorKey: "entityId",
      header: "Entity id",
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.entityId}</span>,
    },
    {
      id: "account",
      header: "Glovo account",
      cell: ({ row }) => row.original.glovoAccountLabel ?? "—",
    },
    {
      accessorKey: "createdAt",
      header: "When",
      cell: ({ row }) => <span className="whitespace-nowrap">{formatDateTime(row.original.createdAt)}</span>,
    },
    {
      id: "detail",
      header: "",
      cell: ({ row }) => (
        <Button type="button" size="sm" variant="outline" onClick={() => setSelectedId(row.original.id)}>
          Details
        </Button>
      ),
    },
  ];

  const selected = detail.data;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Audit log</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Who changed a member, shift, report, or financial record, and when.
        </p>
      </div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <label className="flex flex-col gap-1 text-sm">
          Search
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Actor, action, or id"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Actor
          <select
            className={selectClassName}
            value={actorUserId}
            onChange={(event) => {
              setActorUserId(event.target.value);
              resetPage();
            }}
          >
            <option value="">All actors</option>
            {(users.data?.data ?? []).map((user) => (
              <option key={user.id} value={user.id}>
                {user.name || user.email}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Action
          <select
            className={selectClassName}
            value={action}
            onChange={(event) => {
              setAction(event.target.value);
              resetPage();
            }}
          >
            <option value="">All actions</option>
            {actions.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Entity
          <select
            className={selectClassName}
            value={entityType}
            onChange={(event) => {
              setEntityType(event.target.value);
              resetPage();
            }}
          >
            <option value="">All entities</option>
            {entityTypes.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Glovo account
          <select
            className={selectClassName}
            value={glovoAccountId}
            onChange={(event) => {
              setGlovoAccountId(event.target.value);
              resetPage();
            }}
          >
            <option value="">All accounts</option>
            {(accounts.data?.data ?? []).map((account) => (
              <option key={account.id} value={account.id}>
                {account.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          From
          <Input
            type="date"
            value={from}
            onChange={(event) => {
              setFrom(event.target.value);
              resetPage();
            }}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          To
          <Input
            type="date"
            value={to}
            onChange={(event) => {
              setTo(event.target.value);
              resetPage();
            }}
          />
        </label>
      </div>
      {logs.isError ? <p className="text-sm text-destructive">Audit logs could not be loaded.</p> : null}
      {!logs.isPending && !logs.isError && (logs.data?.data.length ?? 0) === 0 ? (
        <p className="text-sm text-muted-foreground">No audit events match these filters.</p>
      ) : null}
      <DataTable
        columns={columns}
        data={logs.data ?? emptyPage<AuditRow>()}
        isPending={logs.isPending}
        pagination={pagination}
        onPaginationChange={(updater) => {
          setPagination((current) => {
            const next = typeof updater === "function" ? updater(current) : updater;
            return { ...next, pageIndex: Math.max(1, next.pageIndex) };
          });
        }}
      />
      <Dialog open={Boolean(selectedId)} onOpenChange={(open) => { if (!open) setSelectedId(null); }}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{selected?.action ?? "Audit event"}</DialogTitle>
            <DialogDescription>
              {selected ? `${actorLabel(selected)} · ${formatDateTime(selected.createdAt)}` : "Loading the event."}
            </DialogDescription>
          </DialogHeader>
          {detail.isPending ? <p className="text-sm text-muted-foreground">Loading details…</p> : null}
          {detail.isError ? <p className="text-sm text-destructive">This audit event could not be loaded.</p> : null}
          {selected ? (
            <div className="space-y-4">
              <div className="space-y-1">
                {relatedLine("Entity", `${selected.entityType} ${selected.entityId}`)}
                {relatedLine("Glovo account", selected.glovoAccountLabel)}
                {relatedLine("Week", selected.scheduleWeekId)}
                {relatedLine("Shift", selected.shiftId)}
                {relatedLine("Assignment", selected.shiftAssignmentId)}
                {relatedLine("Work report", selected.workReportId)}
                {relatedLine("Financial period", selected.financialPeriodId)}
              </div>
              <div>
                <p className="mb-1 text-sm font-medium">Before</p>
                <pre className="overflow-x-auto rounded-md bg-muted p-3 text-xs">{formatMeta(selected.before)}</pre>
              </div>
              <div>
                <p className="mb-1 text-sm font-medium">After</p>
                <pre className="overflow-x-auto rounded-md bg-muted p-3 text-xs">{formatMeta(selected.after)}</pre>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
};
