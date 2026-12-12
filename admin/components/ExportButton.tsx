'use client';

import { useState } from 'react';
import type { AdminOrderExport } from '@/lib/admin/order';
import { exportFileName, exportProblem } from '@/lib/admin/view';

function saveCsvFile(csv: string, name: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  // In the page while clicked: Safari ignores a link that is not.
  document.body.append(link);
  link.click();
  link.remove();
  // Not at once: some browsers would cancel the download.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** BO-R21. query: the list's filters and search, as in the page's address. */
export function ExportButton({ query }: { query: string }) {
  const [exporting, setExporting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function exportOrders() {
    setExporting(true);
    setProblem(null);
    try {
      const response = await fetch(`/api/orders/export?${query}`, { headers: { Accept: 'application/json' } });
      if (!response.ok) {
        setProblem(exportProblem(response.status));
        return;
      }
      const { csv } = (await response.json()) as AdminOrderExport;
      saveCsvFile(csv, exportFileName(new Date()));
    } catch {
      setProblem(exportProblem(0));
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      {problem && (
        <p role="alert" className="text-red-900">
          {problem}
        </p>
      )}
      <button
        type="button"
        disabled={exporting}
        onClick={() => void exportOrders()}
        className="rounded border border-stone-300 bg-white px-3 py-1 disabled:opacity-40"
      >
        Exporter en CSV
      </button>
    </div>
  );
}
