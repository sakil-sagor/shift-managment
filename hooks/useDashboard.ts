import { DashboardOverview } from "@/app/api/features/dashboard/dashboardService";
import { useQuery } from "@tanstack/react-query";

interface UseDashboardReturn {
  data: DashboardOverview | undefined;
  isLoading: boolean;
  error: Error | null;
  mutate: () => void;
}

export const useDashboard = (): UseDashboardReturn => {
  const { data, error, isPending, refetch } = useQuery<DashboardOverview>({
    queryKey: ["/api/dashboard/overview"],
  });

  return {
    data,
    isLoading: isPending,
    error,
    mutate: () => {
      refetch();
    },
  };
};
