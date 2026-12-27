import { QueryClient } from "@tanstack/react-query";

/** Shared client for polled desk data. Cleared on sign-out so one account never shows another's book. */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: true,
      staleTime: 5_000,
    },
  },
});
