import { requestJson } from "@/app/dashboard/schedules/schedules-api";
import type { AdminDashboard } from "@/schema/dashboardSchema";
import { useQuery } from "@tanstack/react-query";

export function useDashboard(from: string, to: string, enabled = true) {
  const url = `/api/dashboard/admin?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
  const query = useQuery<AdminDashboard>({
    queryKey: [url],
    queryFn: () => requestJson<AdminDashboard>(url),
    staleTime: 30_000,
    enabled,
  });

  return {
    data: query.data,
    isLoading: query.isLoading,
    error:
      query.error instanceof Error
        ? query.error
        : query.error
          ? new Error("The dashboard could not be loaded.")
          : null,
    refetch: () => {
      void query.refetch();
    },
  };
}
