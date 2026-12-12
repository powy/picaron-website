// The only carrier until the Mondial Relay contract is known (BO-Q1): it calls
// nobody and makes a one-page PDF that says it is a test. Local use only
// (lib/server/admin/config.ts refuses ADMIN_LABELS elsewhere).

import { randomInt } from 'node:crypto';
import type { CreatedShipment, LabelCarrier, LabelRequest } from './label-carrier';

/** A minimal one-page PDF showing `lines`; the offsets of its cross-reference table are computed. */
function pdfWithText(lines: string[]): Buffer {
  const escapePdfText = (text: string) => text.replace(/[\\()]/g, '\\$&').replace(/[^\x20-\x7e]/g, '?');
  const content = [
    'BT /F1 14 Tf 50 780 Td 18 TL',
    ...lines.map((line, index) => `${index === 0 ? '' : 'T* '}(${escapePdfText(line)}) Tj`),
    'ET',
  ].join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let file = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = Buffer.byteLength(file);
    file += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = Buffer.byteLength(file);
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  file += offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  file += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(file, 'latin1');
}

/** What the file is made of: it is the reference, so that any instance can make it again. */
interface FakeLabel {
  reference: string;
  shipmentNumber: string;
  weightGrams: number;
  relayId: string;
}

function fakeLabelFile({ reference, shipmentNumber, weightGrams, relayId }: FakeLabel): Buffer {
  return pdfWithText([
    'ETIQUETTE DE TEST - NE PAS COLLER SUR UN COLIS',
    `Commande ${reference}`,
    `Expedition ${shipmentNumber}`,
    `Poids ${weightGrams} g`,
    `Point relais ${relayId}`,
  ]);
}

export function createFakeLabelCarrier(): LabelCarrier {
  return {
    carrier: 'mondial_relay',
    deadlineMs: 15_000,
    async createShipment(request: LabelRequest): Promise<CreatedShipment> {
      // Letters and digits only, like a tracking number a partner may type.
      const shipmentNumber = `FAKE${String(randomInt(0, 100_000_000)).padStart(8, '0')}`;
      const label: FakeLabel = {
        reference: request.reference,
        shipmentNumber,
        weightGrams: request.weightGrams,
        relayId: request.relay.id,
      };
      return { shipmentNumber, labelReference: JSON.stringify(label) };
    },
    async fetchLabel(labelReference: string): Promise<Buffer> {
      return fakeLabelFile(JSON.parse(labelReference) as FakeLabel);
    },
  };
}
