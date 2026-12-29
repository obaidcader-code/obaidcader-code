import { expect, test } from '../support/fixtures';
import { CARDS, PRODUCTS, validCard } from '../support/test-data';

test.describe('Payment errors', () => {
  test.beforeEach(async ({ checkout }) => {
    await checkout.addToCart(PRODUCTS.tee.name);
  });

  const declines = [
    { name: 'a generic decline', number: CARDS.declined, message: 'Your card was declined.' },
    { name: 'insufficient funds', number: CARDS.insufficientFunds, message: 'Your card has insufficient funds.' },
    { name: 'an incorrect CVC', number: CARDS.incorrectCvc, message: "Your card's security code is incorrect." },
  ];
  for (const { name, number, message } of declines) {
    test(`explains ${name}`, async ({ checkout }) => {
      await checkout.payWithCard(validCard({ number }));

      const { result } = checkout;
      await expect(result.heading).toHaveText('Payment declined');
      await expect(result.root).toContainText(message);
      await expect(result.status).toHaveText('Declined');
      await expect(result.refundButton).toBeHidden();
      await expect(result.retryButton).toBeVisible();
    });
  }

  test('can pay with another card after a decline', async ({ checkout }) => {
    await checkout.payWithCard(validCard({ number: CARDS.declined }));
    await checkout.result.retryButton.click();

    await expect(checkout.cardInput('number')).toBeFocused();
    await expect(checkout.cardInput('cvc')).toHaveValue('');
    await expect(checkout.total).toHaveText('$19.99');

    await checkout.payWithCard(validCard({ number: CARDS.mastercard }));
    await expect(checkout.result.heading).toHaveText('Payment successful');
    await expect(checkout.result.method).toHaveText('Mastercard •••• 4444');
  });

  test('shows an inline error for every missing field', async ({ checkout }) => {
    await checkout.pay();

    await expect(checkout.fieldError('name')).toHaveText('Enter the name on the card.');
    await expect(checkout.fieldError('number')).toHaveText('Enter a card number.');
    await expect(checkout.fieldError('expiry')).toHaveText('Enter the expiry date.');
    await expect(checkout.fieldError('cvc')).toHaveText('Enter the security code.');
    for (const field of ['name', 'number', 'expiry', 'cvc'] as const) {
      await expect(checkout.cardInput(field)).toHaveAttribute('aria-invalid', 'true');
    }
    await expect(checkout.cardInput('name')).toBeFocused();
  });

  test('fixing the errors lets the payment through', async ({ checkout }) => {
    await checkout.payWithCard(validCard({ number: '4242 4242 4242 4241' }));
    await expect(checkout.fieldError('number')).toHaveText('This card number is not valid.');

    await checkout.payWithCard(validCard());
    await expect(checkout.result.heading).toHaveText('Payment successful');
  });

  const invalidFields = [
    { name: 'an expired card', card: { expiry: '01/20' }, field: 'expiry', message: 'This card has expired.' },
    { name: 'an impossible month', card: { expiry: '13/30' }, field: 'expiry', message: 'Use the format MM/YY.' },
    { name: 'an unsupported brand', card: { number: '6011111111111117' }, field: 'number', message: 'We accept Visa, Mastercard and Amex.' },
    { name: 'a 3-digit Amex CVC', card: { number: CARDS.amex, cvc: '123' }, field: 'cvc', message: 'Enter the 3-digit code (4 digits for Amex).' },
  ] as const;
  for (const { name, card, field, message } of invalidFields) {
    test(`rejects ${name}`, async ({ checkout }) => {
      await checkout.payWithCard(validCard(card));
      await expect(checkout.fieldError(field)).toHaveText(message);
      await expect(checkout.result.root).toBeHidden();
    });
  }

  const brands = [
    { number: CARDS.visa, formatted: '4242 4242 4242 4242', brand: 'Visa' },
    { number: CARDS.mastercard, formatted: '5555 5555 5555 4444', brand: 'Mastercard' },
    { number: CARDS.amex, formatted: '3782 822463 10005', brand: 'Amex' },
  ];
  for (const { number, formatted, brand } of brands) {
    test(`formats and recognises a ${brand} number`, async ({ checkout }) => {
      await checkout.cardInput('number').fill(number);
      await expect(checkout.cardInput('number')).toHaveValue(formatted);
      await expect(checkout.cardBrand).toHaveText(brand);
    });
  }

  test('formats the expiry date as MM/YY', async ({ checkout }) => {
    await checkout.cardInput('expiry').fill('1235');
    await expect(checkout.cardInput('expiry')).toHaveValue('12/35');
  });

  test('pays with Apple Pay without asking for card details', async ({ checkout }) => {
    await checkout.choosePaymentMethod('Apple Pay');
    await expect(checkout.cardInput('number')).toBeHidden();

    await checkout.pay();
    await expect(checkout.result.heading).toHaveText('Payment successful');
    await expect(checkout.result.method).toHaveText('Apple Pay');
  });

  test('explains when Samsung Pay does not support the currency', async ({ checkout }) => {
    await checkout.selectCurrency('JPY');
    await checkout.choosePaymentMethod('Samsung Pay');
    await checkout.pay();

    await expect(checkout.formError).toHaveText("Samsung Pay doesn't support JPY.");
    await expect(checkout.payButton).toBeEnabled();
  });
});
