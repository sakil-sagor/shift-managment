"use client";

import { useQuery } from "@tanstack/react-query";

export type UserSuggestion = {
  id: string;
  name: string;
  email: string;
  image: string | null;
};

type UseUserSuggestionsArgs = {
  searchQuery: string;
  enabled?: boolean;
};

export const useUserSuggestions = ({
  searchQuery,
  enabled = true,
}: UseUserSuggestionsArgs) => {
  const url = `/api/users/suggestions?search=${encodeURIComponent(searchQuery)}&limit=5`;
  const { data, isLoading } = useQuery<UserSuggestion[]>({
    queryKey: [url],
    enabled: enabled && searchQuery.trim().length >= 2,
  });

  return {
    suggestions: data ?? [],
    isLoading,
  };
};
