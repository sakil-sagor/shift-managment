"use client";

import { financeRequest, formatEuros, notifyError, useClientReady } from "@/app/dashboard/finance/finance-ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";

type ReportRow = {
  id: string;
  memberName: string | null;
  memberProfileId: string | null;
  memberStatus: string | null;
  proxyDisplayName: string | null;
  grossEarningsCents: number | null;
  rentalCents: number | null;
  reserveCents: number | null;
  maintenanceCents: number | null;
  remainingCents: number | null;
  minutesWorked: number;
};

type AllocationRow = {
  id: string;
  memberName: string;
  amountCents: number;
  shareBps: number | null;
  approvedMinutes: number | null;
};

type PeriodDetailResponse = {
  id: string;
  glovoAccountLabel: string;
  startDate: string;
  endDate: string;
  status: string;
  distributionMethod: string;
  remainingPoolCents: number | null;
  reports: ReportRow[];
  allocations: AllocationRow[];
  reconciliation: {
    grossCents: number;
    rentalCents: number;
    reserveCents: number;
    maintenanceCents: number;
    remainingCents: number;
    allocationCents: number;
    componentsMatchGross: boolean;
    allocationsMatchPool: boolean;
  };
};

export const PeriodDetail = ({ id }: { id: string }) => {
  const ready = useClientReady();
  const queryClient = useQueryClient();
  const queryKey = `/api/financial-periods/${id}`;
  const period = useQuery({
    queryKey: [queryKey],
    queryFn: () => financeRequest<PeriodDetailResponse>(queryKey),
    enabled: ready,
  });
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const detail = period.data;

  async function run(path: string, body?: unknown) {
    await financeRequest(path, {
      method: "POST",
      body: JSON.stringify(body ?? {}),
    });
    await queryClient.invalidateQueries({ queryKey: [queryKey] });
  }

  if (period.isPending) {
    return <p>Loading period...</p>;
  }

  if (!detail) {
    return <p>Period not found.</p>;
  }

  const members = detail.reports.filter((report) => report.memberProfileId && report.memberStatus === "active");
  const uniqueMembers = [...new Map(members.map((report) => [report.memberProfileId, report])).values()];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Link className="text-sm underline" href="/dashboard/financial-periods">
            All periods
          </Link>
          <h1 className="text-2xl font-semibold">{detail.glovoAccountLabel}</h1>
          <p className="text-sm text-muted-foreground">
            {detail.startDate} to {detail.endDate} · {detail.distributionMethod} · {detail.status}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {detail.status === "open" ? (
            <Button
              type="button"
              onClick={() => {
                const allocations =
                  detail.distributionMethod === "custom"
                    ? uniqueMembers.map((member) => ({
                        memberProfileId: member.memberProfileId,
                        amountCents: Number(amounts[member.memberProfileId ?? ""] ?? 0),
                      }))
                    : undefined;
                void run(`${queryKey}/calculate`, allocations ? { allocations } : {}).catch(notifyError);
              }}
            >
              Calculate
            </Button>
          ) : null}
          {detail.status === "calculated" ? (
            <Button type="button" onClick={() => void run(`${queryKey}/reopen`).catch(notifyError)}>
              Reopen
            </Button>
          ) : null}
          {detail.status === "calculated" ? (
            <Button type="button" onClick={() => void run(`${queryKey}/post`).catch(notifyError)}>
              Post
            </Button>
          ) : null}
          {detail.status === "posted" ? (
            <Button type="button" variant="destructive" onClick={() => void run(`${queryKey}/void`).catch(notifyError)}>
              Void
            </Button>
          ) : null}
        </div>
      </div>
      <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Gross" value={formatEuros(detail.reconciliation.grossCents)} />
        <Stat label="Rental" value={formatEuros(detail.reconciliation.rentalCents)} />
        <Stat label="Reserve" value={formatEuros(detail.reconciliation.reserveCents)} />
        <Stat label="Maintenance" value={formatEuros(detail.reconciliation.maintenanceCents)} />
        <Stat label="Remaining" value={formatEuros(detail.reconciliation.remainingCents)} />
        <Stat label="Distributed" value={formatEuros(detail.reconciliation.allocationCents)} />
        <Stat label="Pool" value={formatEuros(detail.remainingPoolCents)} />
        <Stat
          label="Reconciled"
          value={detail.reconciliation.componentsMatchGross && detail.reconciliation.allocationsMatchPool ? "Yes" : "No"}
        />
      </dl>
      <div className="overflow-auto rounded-lg border bg-background">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left">
              <th className="p-3">Person</th>
              <th className="p-3">Minutes</th>
              <th className="p-3">Gross</th>
              <th className="p-3">Rental</th>
              <th className="p-3">Reserve</th>
              <th className="p-3">Maintenance</th>
              <th className="p-3">Remaining</th>
            </tr>
          </thead>
          <tbody>
            {detail.reports.map((report) => (
              <tr key={report.id} className="border-b">
                <td className="p-3">{report.memberName ?? report.proxyDisplayName ?? "Unknown"}</td>
                <td className="p-3">{report.minutesWorked}</td>
                <td className="p-3">{formatEuros(report.grossEarningsCents)}</td>
                <td className="p-3">{formatEuros(report.rentalCents)}</td>
                <td className="p-3">{formatEuros(report.reserveCents)}</td>
                <td className="p-3">{formatEuros(report.maintenanceCents)}</td>
                <td className="p-3">{formatEuros(report.remainingCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {detail.distributionMethod === "custom" && detail.status === "open" ? (
        <div className="grid gap-3 md:grid-cols-2">
          {uniqueMembers.map((member) => (
            <label key={member.memberProfileId} className="text-sm">
              {member.memberName} amount in cents
              <Input
                value={amounts[member.memberProfileId ?? ""] ?? ""}
                onChange={(event) =>
                  setAmounts({ ...amounts, [member.memberProfileId ?? ""]: event.target.value })
                }
              />
            </label>
          ))}
        </div>
      ) : null}
      <div className="overflow-auto rounded-lg border bg-background">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left">
              <th className="p-3">Member</th>
              <th className="p-3">Amount</th>
              <th className="p-3">Basis points</th>
              <th className="p-3">Minutes</th>
            </tr>
          </thead>
          <tbody>
            {detail.allocations.map((row) => (
              <tr key={row.id} className="border-b">
                <td className="p-3">{row.memberName}</td>
                <td className="p-3">{formatEuros(row.amountCents)}</td>
                <td className="p-3">{row.shareBps ?? "—"}</td>
                <td className="p-3">{row.approvedMinutes ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Link className="text-sm underline" href={`/dashboard/funds?glovoAccountId=`}>
        Fund balances
      </Link>
    </div>
  );
};

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border bg-background p-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-lg font-medium">{value}</dd>
    </div>
  );
}
