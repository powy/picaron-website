'use client';

import { useParams } from 'next/navigation';
import {
  ADDRESS_FIELDS,
  AddressErrorKey,
  AddressFieldKey,
  AddressFormData,
  countryName,
  DeliveryZone,
  OTHER_COUNTRY,
  ZONE_COUNTRIES,
} from '@/lib/checkout/address';

// Re-exported so existing imports from this component keep working; the
// source of truth is lib/checkout/address.ts (shared with the server).
export { DEFAULT_ADDRESS, defaultAddress, validateAddress } from '@/lib/checkout/address';
export type { AddressErrorKey, AddressFieldKey, AddressFormData, DeliveryZone } from '@/lib/checkout/address';

interface AddressFieldsProps {
  idPrefix: string;
  /** Which countries the list offers (see DeliveryZone). */
  zone: DeliveryZone;
  values: AddressFormData;
  errors: Partial<Record<AddressFieldKey, AddressErrorKey>>;
  touched: Partial<Record<AddressFieldKey, boolean>>;
  onChange: (key: AddressFieldKey, value: string) => void;
  onBlur: (key: AddressFieldKey) => void;
  t: (key: string) => string;
}

export default function AddressFields({
  idPrefix,
  zone,
  values,
  errors,
  touched,
  onChange,
  onBlur,
  t,
}: AddressFieldsProps) {
  const locale = useParams().locale as string;
  // France first, then Monaco; the EU countries in alphabetical order of the page's language.
  const countries =
    zone === 'france'
      ? [...ZONE_COUNTRIES.france]
      : [...ZONE_COUNTRIES.europe].sort((a, b) => countryName(a, locale).localeCompare(countryName(b, locale), locale));

  const renderField = (key: AddressFieldKey, className = '') => {
    const field = ADDRESS_FIELDS.find((f) => f.key === key)!;
    const placeholder = `${t(`fields.${key}`)}${field.required ? ' *' : ''}`;
    const id = `${idPrefix}-${key}`;
    const fieldClass = `input-field ${touched[key] && errors[key] ? 'input-field-error' : ''}`;
    return (
      <div className={className}>
        <label htmlFor={id} className="sr-only">{placeholder}</label>
        {field.type === 'select' ? (
          <select
            id={id}
            value={values[key]}
            onChange={(e) => {
              onChange(key, e.target.value);
              onBlur(key);
            }}
            onBlur={() => onBlur(key)}
            className={fieldClass}
          >
            {!values[key] && (
              <option value="" disabled>
                {placeholder}
              </option>
            )}
            {countries.map((code) => (
              <option key={code} value={code}>
                {countryName(code, locale)}
              </option>
            ))}
            <option value={OTHER_COUNTRY}>{t('otherCountry')}</option>
          </select>
        ) : (
          <input
            id={id}
            type={field.type}
            value={values[key]}
            placeholder={placeholder}
            onChange={(e) => onChange(key, e.target.value)}
            onBlur={() => onBlur(key)}
            className={fieldClass}
          />
        )}
        {touched[key] && errors[key] && (
          <p className="error-text">{t(`errors.${errors[key]}`)}</p>
        )}
      </div>
    );
  };

  return (
    <div className="stack-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {renderField('firstName')}
        {renderField('lastName')}
      </div>

      {renderField('address')}
      {renderField('addressComplement')}

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        {renderField('postalCode', 'sm:col-span-1')}
        {renderField('city', 'sm:col-span-2')}
        {renderField('country', 'sm:col-span-1')}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {renderField('email')}
        {renderField('phone')}
      </div>
    </div>
  );
}
