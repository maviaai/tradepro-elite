import { useQuery } from "@tanstack/react-query";
import { useRef } from "react";

/**
 * Poll a server function. Results are cached by `key` so navigation does not
 * blank the screen, hidden tabs do not poll, and a later visit shows the last
 * payload until the next refresh. The payload is never treated as live if the
 * request failed — callers still receive `error`.
 */
export function usePoll<T>(key: string, ms: number, fn: () => Promise<T>) {
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const query = useQuery({
    queryKey: ["poll", key],
    queryFn: () => fnRef.current(),
    refetchInterval: () => (typeof document !== "undefined" && document.hidden ? false : ms),
    refetchIntervalInBackground: false,
  });
  const error = query.error instanceof Error ? query.error.message : query.error ? "Something went wrong" : null;
  return {
    data: (query.data ?? null) as T | null,
    error,
    loading: query.isPending,
    reload: () => query.refetch(),
  };
}
