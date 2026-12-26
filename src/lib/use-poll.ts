import { useEffect, useRef, useState } from "react";

export function usePoll<T>(key: string, ms: number, fn: () => Promise<T>) {
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let cancel = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = () => {
      fnRef
        .current()
        .then((value) => {
          if (cancel) return;
          setData(value);
          setError(null);
        })
        .catch((err: unknown) => {
          if (!cancel) setError(err instanceof Error ? err.message : "Something went wrong");
        })
        .finally(() => {
          if (cancel) return;
          setLoading(false);
          timer = setTimeout(run, ms);
        });
    };
    setLoading(true);
    run();
    return () => {
      cancel = true;
      if (timer) clearTimeout(timer);
    };
  }, [key, ms, nonce]);

  return { data, error, loading, reload: () => setNonce((n) => n + 1) };
}
