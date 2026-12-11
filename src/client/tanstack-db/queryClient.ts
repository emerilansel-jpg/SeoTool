import { MutationCache, QueryClient } from "@tanstack/query-core";

export const queryClient = new QueryClient({
  mutationCache: new MutationCache({
    onSettled: () => {
      // Keep the sidebar live credit balance and /billing spend history synced
      // immediately after any billable run, coupon claim, or top-up mutation.
      void queryClient.invalidateQueries({
        queryKey: ["billing", "credit-balance"],
      });
      void queryClient.invalidateQueries({
        queryKey: ["billing", "usage-events"],
      });
    },
  }),
  defaultOptions: {
    queries: {
      gcTime: 1000 * 60 * 60,
      staleTime: 1000 * 60 * 5, // 5 minutes — show cached data instantly, refetch in background after
    },
  },
});
