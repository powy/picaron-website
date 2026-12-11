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
 * Changing `version` reads the same path again.
 */
export function useApi<T>(path: string, version = 0): ApiState<T> {
  const [result, setResult] = useState<{ key: string; data: T | null; status: number } | null>(null);
  const key = `${version} ${path}`;

  useEffect(() => {
    const abort = new AbortController();
    async function load() {
      try {
        const response = await fetch(path, { signal: abort.signal, headers: { Accept: 'application/json' } });
        const data = response.ok ? ((await response.json()) as T) : null;
        setResult({ key, data, status: response.status });
      } catch {
        // An expired Access session ends here too: its login page is on another
        // address, which fetch may not follow.
        if (!abort.signal.aborted) setResult({ key, data: null, status: 0 });
      }
    }
    void load();
    return () => abort.abort();
  }, [path, key]);

  if (result?.key !== key) return { state: 'loading', previous: result?.data ?? null };
  return result.data === null ? { state: 'error', status: result.status } : { state: 'ok', data: result.data };
}
