import test from 'node:test';
import assert from 'node:assert/strict';
import { paymentIntentParams } from './stripe-provider';

test('Stripe gets the order reference and the customer name, and no other address data', () => {
  const params = paymentIntentParams({
    publicId: '11111111-1111-4111-8111-111111111111',
    amountCents: 7699,
    email: 'jean@exemple.fr',
    customerName: 'Jean Dupont',
    reference: 'PIC-000042',
  });
  assert.deepEqual(params, {
    amount: 7699,
    currency: 'eur',
    automatic_payment_methods: { enabled: true },
    receipt_email: 'jean@exemple.fr',
    description: 'Commande PIC-000042 - Jean Dupont',
    metadata: {
      order_public_id: '11111111-1111-4111-8111-111111111111',
      order_reference: 'PIC-000042',
      customer_name: 'Jean Dupont',
    },
  });
});
