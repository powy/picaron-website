'use client';

import { useEffect, useState } from 'react';

export type ApiState<T> =
  | { state: 'loading'; previous: T | null }
  | { state: 'ok'; data: T }
  /** status 0: no answer, or an answer that is not the API's. */
  | { state: 'error'; status: number };

/**
 * Reads JSON from the relay (BO-R4): the path is on the back-office's own
 * address. While a new path loads, `previous` keeps the last data shown.
 */
export function useApi<T>(path: string): ApiState<T> {
  const [result, setResult] = useState<{ path: string; data: T | null; status: number } | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    async function load() {
      try {
        const response = await fetch(path, { signal: abort.signal, headers: { Accept: 'application/json' } });
        const data = response.ok ? ((await response.json()) as T) : null;
        setResult({ path, data, status: response.status });
      } catch {
        // An expired Access session ends here too: its login page is on another
        // address, which fetch may not follow.
        if (!abort.signal.aborted) setResult({ path, data: null, status: 0 });
      }
    }
    void load();
    return () => abort.abort();
  }, [path]);

  if (result?.path !== path) return { state: 'loading', previous: result?.data ?? null };
  return result.data === null ? { state: 'error', status: result.status } : { state: 'ok', data: result.data };
}
