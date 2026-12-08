export const peopleQueryPrefix = "/api/people";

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

export function invalidatePeopleQueries(
  queryClient: { invalidateQueries: (opts: { predicate: (query: { queryKey: readonly unknown[] }) => boolean }) => Promise<unknown> },
) {
  return queryClient.invalidateQueries({
    predicate: (query) => {
      const key = query.queryKey[0];
      return typeof key === "string" && key.startsWith(peopleQueryPrefix);
    },
  });
}
