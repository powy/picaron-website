// The carrier behind the label (BO-R22): an interface, so that the screens, the
// storage and the one-shipment rule are built and tested against a fake while
// the Mondial Relay contract is unknown (BO-Q1). The real adapter implements it
// later and nothing else changes.

export interface LabelRequest {
  /** Order number shown to people: PIC-000123. */
  reference: string;
  weightGrams: number;
  language: string;
  recipient: {
    name: string;
    email: string;
    phone: string | null;
    address: { line: string; postalCode: string; city: string; country: string };
  };
  /** The pickup point the customer chose. */
  relay: { id: string; name: string; address: string; postalCode: string; city: string };
}

export interface CreatedLabel {
  /** The carrier's shipment number: it becomes the order's tracking number. */
  shipmentNumber: string;
  /** The label, a PDF file (BO-Q2: A4). */
  pdf: Buffer;
}

export interface LabelCarrier {
  readonly carrier: 'mondial_relay';
  /** Creates one shipment at the carrier. Throws when the carrier refuses or does not answer. */
  createLabel(request: LabelRequest): Promise<CreatedLabel>;
}
