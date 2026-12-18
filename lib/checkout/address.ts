// Shared by the checkout forms (components/checkout/AddressFields.tsx) and
// the server-side order validation (lib/server/orders), so both sides apply
// exactly the same rules.

export interface AddressFormData {
  firstName: string;
  lastName: string;
  address: string;
  addressComplement: string;
  postalCode: string;
  city: string;
  /** ISO 3166-1 alpha-2 code (FR, MC, BE...), or OTHER_COUNTRY. */
  country: string;
  email: string;
  phone: string;
}

export type AddressFieldKey = keyof AddressFormData;

/**
 * Where an order can be delivered, given by its shipping method:
 * - france: mainland France (Corsica included) and Monaco — Mondial Relay and Colissimo France;
 * - europe: the other European Union countries — Colissimo Europe.
 * Every address of the order (delivery and billing) must be in the zone.
 * Anywhere else (overseas France, Switzerland, United Kingdom...): customers contact us.
 */
export type DeliveryZone = 'france' | 'europe';

/** Chosen in the country list when the customer's country is not offered: always refused. */
export const OTHER_COUNTRY = 'OTHER';

export const FRANCE_ZONE_COUNTRIES = ['FR', 'MC'] as const;

/** The 27 EU member states except France. Not Switzerland, Norway, the United Kingdom... */
export const EUROPE_ZONE_COUNTRIES = [
  'DE', 'AT', 'BE', 'BG', 'CY', 'HR', 'DK', 'ES', 'EE', 'FI', 'GR', 'HU', 'IE',
  'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'CZ', 'RO', 'SK', 'SI', 'SE',
] as const;

export const ZONE_COUNTRIES: Record<DeliveryZone, readonly string[]> = {
  france: FRANCE_ZONE_COUNTRIES,
  europe: EUROPE_ZONE_COUNTRIES,
};

/** Country name in the page's language ("Belgique", "Belgium"); the code itself if unknown. */
export function countryName(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

export function defaultAddress(zone: DeliveryZone): AddressFormData {
  return {
    firstName: '',
    lastName: '',
    address: '',
    addressComplement: '',
    postalCode: '',
    city: '',
    country: zone === 'france' ? 'FR' : '',
    email: '',
    phone: '',
  };
}

export const DEFAULT_ADDRESS: AddressFormData = defaultAddress('france');

export const ADDRESS_FIELDS: { key: AddressFieldKey; type: string; required: boolean }[] = [
  { key: 'firstName', type: 'text', required: true },
  { key: 'lastName', type: 'text', required: true },
  { key: 'address', type: 'text', required: true },
  { key: 'addressComplement', type: 'text', required: false },
  { key: 'postalCode', type: 'text', required: true },
  { key: 'city', type: 'text', required: true },
  { key: 'country', type: 'select', required: true },
  { key: 'email', type: 'email', required: true },
  { key: 'phone', type: 'tel', required: true },
];

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Postal code format of each country of the two zones (case ignored).
const POSTAL_CODE_FORMATS: Record<string, RegExp> = {
  FR: /^\d{5}$/,
  MC: /^\d{5}$/,
  AT: /^\d{4}$/,
  BE: /^\d{4}$/,
  BG: /^\d{4}$/,
  CY: /^\d{4}$/,
  CZ: /^\d{3} ?\d{2}$/,
  DE: /^\d{5}$/,
  DK: /^\d{4}$/,
  EE: /^\d{5}$/,
  ES: /^\d{5}$/,
  FI: /^\d{5}$/,
  GR: /^\d{3} ?\d{2}$/,
  HR: /^\d{5}$/,
  HU: /^\d{4}$/,
  IE: /^[A-Z]\d[\dW] ?[A-Z\d]{4}$/i,
  IT: /^\d{5}$/,
  LT: /^(LT-)?\d{5}$/i,
  LU: /^(L-)?\d{4}$/i,
  LV: /^(LV-)?\d{4}$/i,
  MT: /^[A-Z]{3} ?\d{2,4}$/i,
  NL: /^\d{4} ?[A-Z]{2}$/i,
  PL: /^\d{2}-?\d{3}$/,
  PT: /^\d{4}-?\d{3}$/,
  RO: /^\d{6}$/,
  SE: /^\d{3} ?\d{2}$/,
  SI: /^\d{4}$/,
  SK: /^\d{3} ?\d{2}$/,
};

// Mainland France (departments 01 to 95, Corsica is 20xxx). Overseas
// territories (97xxx, 98xxx) and 00xxx are refused: customers there must
// contact us (see the DeliveryZoneNotice component).
export const MAINLAND_POSTAL_CODE_REGEX = /^(0[1-9]|[1-8]\d|9[0-5])\d{3}$/;
const MONACO_POSTAL_CODE_REGEX = /^980\d{2}$/;

// Places outside the EU customs or VAT territory that use the postal codes of an
// EU country: a parcel needs a customs declaration, so they are refused like a
// non-EU country (customers contact us). Checked on the digits, before the
// format, so that they get the "outside the zone" message. Keep in step with the
// list in the CGV (article 8). Azores and Madeira are inside: accepted.
export const EUROPE_EXCLUDED_POSTAL_CODES: Record<string, RegExp> = {
  ES: /^(35|38|51|52)\d{3}$/, // Canary Islands, Ceuta, Melilla
  FI: /^22\d{3}$/, // Åland
  DE: /^(27498|78266)$/, // Heligoland, Büsingen
  IT: /^(22061|23041|4789\d|00120)$/, // Campione d'Italia, Livigno, San Marino, Vatican
  GR: /^6308[67]$/, // Mount Athos
  DK: /^(39\d{2}|\d{3})$/, // Greenland (39xx), Faroe Islands (3 digits)
  CY: /^99\d{3}$/, // Northern Cyprus ("99xxx Mersin 10")
};

export type AddressErrorKey = 'required' | 'invalidEmail' | 'invalidPostalCode' | 'outsideFrance' | 'outsideEurope';

const OUTSIDE_ZONE_ERROR: Record<DeliveryZone, AddressErrorKey> = {
  france: 'outsideFrance',
  europe: 'outsideEurope',
};

export function isOutsideZoneError(error: AddressErrorKey | undefined): boolean {
  return error === 'outsideFrance' || error === 'outsideEurope';
}

const digitsOf = (postalCode: string) => postalCode.replace(/\D/g, '');

/** France zone: mainland France or Monaco, for a postal code in the right format. */
function isFranceZonePostalCode(country: string, postalCode: string): boolean {
  if (country === 'FR') return MAINLAND_POSTAL_CODE_REGEX.test(digitsOf(postalCode));
  if (country === 'MC') return MONACO_POSTAL_CODE_REGEX.test(digitsOf(postalCode));
  return true;
}

export function validateAddress(
  formData: AddressFormData,
  zone: DeliveryZone = 'france'
): Partial<Record<AddressFieldKey, AddressErrorKey>> {
  const errors: Partial<Record<AddressFieldKey, AddressErrorKey>> = {};

  for (const { key, required } of ADDRESS_FIELDS) {
    if (required && !formData[key].trim()) {
      errors[key] = 'required';
    }
  }

  if (formData.email.trim() && !EMAIL_REGEX.test(formData.email.trim())) {
    errors.email = 'invalidEmail';
  }

  const country = formData.country.trim().toUpperCase();
  const postalCode = formData.postalCode.trim();
  const countryInZone = ZONE_COUNTRIES[zone].includes(country);
  if (country && !countryInZone) {
    errors.country = OUTSIDE_ZONE_ERROR[zone];
  }
  if (postalCode && countryInZone) {
    if (EUROPE_EXCLUDED_POSTAL_CODES[country]?.test(digitsOf(postalCode))) {
      errors.postalCode = OUTSIDE_ZONE_ERROR[zone];
    } else if (!POSTAL_CODE_FORMATS[country].test(postalCode)) {
      errors.postalCode = 'invalidPostalCode';
    } else if (!isFranceZonePostalCode(country, postalCode)) {
      errors.postalCode = OUTSIDE_ZONE_ERROR[zone];
    }
  }

  return errors;
}
