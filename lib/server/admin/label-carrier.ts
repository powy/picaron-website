// The carrier behind the label (BO-R22): an interface, so that the screens, the
// storage and the one-shipment rule are built and tested against a fake, next to
// the real Mondial Relay adapter.
//
// Two calls on purpose (BO-D39): the shipment is stored as soon as it exists,
// before its file is asked for, and the file can be asked for again without ever
// making a second shipment.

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

export interface CreatedShipment {
  /** The carrier's shipment number: it becomes the order's tracking number. */
  shipmentNumber: string;
  /** What fetchLabel needs to get the file of this shipment; '' when the carrier gave nothing to get it with. */
  labelReference: string;
}

export interface LabelCarrier {
  readonly carrier: 'mondial_relay';
  /** Milliseconds for all the calls one label request makes: the caller turns it into one signal. */
  readonly deadlineMs: number;
  /** Creates one shipment at the carrier. Throws when the carrier refuses or does not answer. */
  createShipment(request: LabelRequest, signal: AbortSignal): Promise<CreatedShipment>;
  /** The label of an existing shipment, a PDF file (BO-Q2: A4). Makes no shipment: safe to call again. */
  fetchLabel(labelReference: string, signal: AbortSignal): Promise<Buffer>;
}
