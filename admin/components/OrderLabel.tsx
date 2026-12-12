'use client';

import { useState, type FormEvent } from 'react';
import { weightFromText } from '@/lib/admin/label-weight';
import type { AdminLabelFile, AdminOrderDetail } from '@/lib/admin/order';
import { formatDateTime, labelPanel } from '@/lib/admin/view';
import { saveFile } from './save-file';

const BUTTON = 'rounded bg-stone-800 px-3 py-1 text-white disabled:opacity-50';
const SECONDARY = 'rounded border border-stone-400 px-3 py-1 disabled:opacity-50';

function WeightForm({ disabled, onSubmit }: { disabled: boolean; onSubmit: (weightGrams: number) => void }) {
  const [text, setText] = useState('');
  const weight = weightFromText(text);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (weight && !disabled) onSubmit(weight);
  };
  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
      <label className="flex flex-col">
        Poids du colis (en grammes)
        <input
          value={text}
          onChange={(event) => setText(event.target.value)}
          inputMode="numeric"
          maxLength={5}
          className="rounded border border-stone-300 px-2 py-1"
        />
      </label>
      <button type="submit" disabled={disabled || !weight} className={BUTTON}>
        Créer l'étiquette
      </button>
      {text.trim() !== '' && !weight && <p className="w-full text-red-900">Un nombre entier de grammes, de 1 à 30000.</p>}
    </form>
  );
}

/** BO-R24: the stored file, read through the relay; the carrier is not called. */
function DownloadLabel({ order }: { order: AdminOrderDetail }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function download() {
    setBusy(true);
    setProblem(null);
    try {
      const response = await fetch(`/api/orders/${order.id}/label`, { headers: { Accept: 'application/json' } });
      if (!response.ok) {
        setProblem("L'étiquette n'a pas pu être récupérée. Rechargez la page, puis réessayez.");
        return;
      }
      const file = (await response.json()) as AdminLabelFile;
      const bytes = Uint8Array.from(atob(file.base64), (character) => character.charCodeAt(0));
      saveFile(new Blob([bytes], { type: file.contentType }), file.fileName);
    } catch {
      setProblem("L'étiquette n'a pas pu être récupérée. Rechargez la page, puis réessayez.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" onClick={() => void download()} disabled={busy} className={SECONDARY}>
        Télécharger l'étiquette
      </button>
      {problem && (
        <p role="alert" className="text-red-900">
          {problem}
        </p>
      )}
    </>
  );
}

/**
 * BO-R22, BO-R24, BO-R26. Nothing when labels are off. Creating a label does not
 * ship the order (BO-R25): its number only fills the shipping form. When the
 * shipment has no file yet, asking again fetches it (BO-D39).
 */
export function OrderLabel({
  order,
  disabled,
  onRequest,
}: {
  order: AdminOrderDetail;
  disabled: boolean;
  /** Asks for the label: creates the shipment, or fetches the file of the one the order has. */
  onRequest: (weightGrams: number) => void;
}) {
  const { label } = order;
  const panel = labelPanel(order);
  if (panel === 'none') return null;

  return (
    <div data-testid="label" className="space-y-2">
      <h3 className="font-medium">Étiquette Mondial Relay</h3>
      {label ? (
        <>
          <p>
            Numéro d'expédition {label.shipmentNumber} · {label.weightGrams} g · créée le {formatDateTime(label.createdAt)}
          </p>
          {panel === 'download' ? (
            <DownloadLabel order={order} />
          ) : (
            <>
              <p>L'envoi existe, mais son étiquette n'a pas encore été récupérée.</p>
              <button type="button" onClick={() => onRequest(label.weightGrams)} disabled={disabled} className={BUTTON}>
                Récupérer l'étiquette
              </button>
            </>
          )}
        </>
      ) : (
        <>
          <WeightForm disabled={disabled} onSubmit={onRequest} />
          <p className="text-stone-500">L'étiquette ne marque pas la commande expédiée : faites-le quand le colis est déposé.</p>
        </>
      )}
    </div>
  );
}
