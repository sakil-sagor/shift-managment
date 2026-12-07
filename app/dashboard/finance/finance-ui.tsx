"use client";

import { formatEuros } from "@/app/dashboard/work-reports/work-reports-ui";
import { Button } from "@/components/ui/button";
import { PaginatedData } from "@/lib/dataTypes";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";

export { formatEuros };

export function readErrorMessage(body: unknown, status: number): string {
  if (body && typeof body === "object") {
    if ("message" in body && typeof body.message === "string") {
      return body.message;
    }

    if (
      "validationError" in body &&
      body.validationError &&
      typeof body.validationError === "object" &&
      "message" in body.validationError &&
      typeof body.validationError.message === "string"
    ) {
      return body.validationError.message;
    }
  }

  return `Request failed (${status})`;
}

export async function financeRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  const body: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(readErrorMessage(body, response.status));
  }

  return body as T;
}

export function notifyError(error: unknown) {
  toast.error(error instanceof Error ? error.message : "Request failed");
}

export function emptyPage<T>(): PaginatedData<T> {
  return { data: [], meta: { page: 1, limit: 10, total: 0 } };
}

type AccountOption = { id: string; label: string };

export function useClientReady() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setReady(true);
  }, []);

  return ready;
}

export function useGlovoAccounts() {
  const ready = useClientReady();

  return useQuery({
    queryKey: ["/api/glovo-accounts?page=1&limit=100"],
    queryFn: () => financeRequest<PaginatedData<AccountOption>>("/api/glovo-accounts?page=1&limit=100"),
    enabled: ready,
  });
}

export function AccountFilter({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const accounts = useGlovoAccounts();

  return (
    <label className="flex w-full flex-col gap-1 text-sm sm:w-64">
      Glovo account
      <select
        className="h-10 rounded-md border bg-background px-3"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">All accounts</option>
        {(accounts.data?.data ?? []).map((account) => (
          <option key={account.id} value={account.id}>
            {account.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function ActionButton({
  label,
  onClick,
  disabled,
}: {
  label: string;
  onClick: () => Promise<void>;
  disabled?: boolean;
}) {
  const [pending, setPending] = useState(false);

  return (
    <Button
      type="button"
      size="sm"
      disabled={disabled || pending}
      onClick={() => {
        setPending(true);
        void onClick()
          .catch(notifyError)
          .finally(() => setPending(false));
      }}
    >
      {label}
    </Button>
  );
}
