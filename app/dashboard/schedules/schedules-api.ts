import type { PaginatedData } from "@/lib/dataTypes";
import type { GlovoAccount } from "@/schema/glovoAccountSchema";

export const schedulesQueryPrefix = "/api/schedules";
export const activeAccountsQueryKey =
  "/api/glovo-accounts?status=active&limit=100";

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

export async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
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

export async function fetchActiveAccounts(): Promise<GlovoAccount[]> {
  const accounts: GlovoAccount[] = [];
  let page = 1;
  let total = 0;

  do {
    const result = await requestJson<PaginatedData<GlovoAccount>>(
      `/api/glovo-accounts?page=${page}&limit=100&status=active`,
    );
    accounts.push(...result.data);
    total = result.meta.total;
    page += 1;
  } while (accounts.length < total && page <= 20);

  return accounts;
}
