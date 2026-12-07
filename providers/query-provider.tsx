"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import { useState } from "react";

// Default fetcher function
const defaultFetcher = async (url: string) => {
  const response = await fetch(url);
  
  if (!response.ok) {
    throw new Error(`HTTP error! status: ${response.status}`);
  }
  
  return response.json();
};

export const QueryProvider = ({
  children,
}: {
  children: React.ReactNode;
}) => {
  // Create QueryClient instance with useState to ensure it persists across re-renders
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            queryFn: ({ queryKey }) => {
              // Use the first element of queryKey array as the URL
              const url = Array.isArray(queryKey) ? queryKey[0] : queryKey;
              return defaultFetcher(url as string);
            },
            // Equivalent to SWR's revalidateIfStale: false
            staleTime: Infinity,
            // Equivalent to SWR's revalidateOnFocus: false
            refetchOnWindowFocus: false,
            // Equivalent to SWR's revalidateOnReconnect: true
            refetchOnReconnect: true,
            // Keep previous data while fetching new data (like SWR's keepPreviousData)
            placeholderData: (previousData: unknown) => previousData,
            retry: 1,
          },
          mutations: {
            retry: 1,
          },
        },
      })
  );

  return (
    <QueryClientProvider client={queryClient}>
      {children}
      <ReactQueryDevtools initialIsOpen={false} />
    </QueryClientProvider>
  );
};

