import { expect, test } from '../support/fixtures';
import { PRODUCTS, validCard } from '../support/test-data';

test.describe('Checkout', () => {
  test('an empty cart cannot be paid for', async ({ checkout }) => {
    await expect(checkout.emptyCart).toBeVisible();
    await expect(checkout.total).toHaveText('–');
    await expect(checkout.payButton).toBeDisabled();
    await expect(checkout.payButton).toHaveText('Pay');
  });

  test('pays for a multi-item order with a Visa card', async ({ checkout }) => {
    await checkout.addToCart(PRODUCTS.tee.name, 2);
    await checkout.addToCart(PRODUCTS.mug.name);
    await expect(checkout.total).toHaveText('$52.48');
    await expect(checkout.payButton).toHaveText('Pay $52.48');

    await checkout.payWithCard(validCard());

    const { result } = checkout;
    await expect(result.heading).toHaveText('Payment successful');
    await expect(result.heading).toBeFocused();
    await expect(result.paymentId).toHaveText(/^pay_[0-9a-f]{16}$/);
    await expect(result.amount).toHaveText('$52.48');
    await expect(result.method).toHaveText('Visa •••• 4242');
    await expect(result.status).toHaveText('Succeeded');
  });

  test('quantity steppers stay within 0 and 10', async ({ checkout, page }) => {
    const name = PRODUCTS.stickers.name;
    const add = page.getByRole('button', { name: `Add one ${name}` });
    const remove = page.getByRole('button', { name: `Remove one ${name}` });

    await expect(remove).toBeDisabled();
    await checkout.addToCart(name, 10);
    await expect(checkout.quantity(name)).toHaveText('10');
    await expect(add).toBeDisabled();
    await expect(checkout.total).toHaveText('$49.90');

    await checkout.removeFromCart(name);
    await expect(checkout.quantity(name)).toHaveText('9');
    await expect(add).toBeEnabled();
  });

  test('removing the last item empties the cart again', async ({ checkout }) => {
    await checkout.addToCart(PRODUCTS.mug.name);
    await checkout.removeFromCart(PRODUCTS.mug.name);
    await expect(checkout.emptyCart).toBeVisible();
    await expect(checkout.payButton).toBeDisabled();
  });

  test('switching currency reprices products and totals', async ({ checkout }) => {
    await checkout.addToCart(PRODUCTS.tee.name);

    await checkout.selectCurrency('JPY');
    await expect(checkout.price(PRODUCTS.tee.name)).toHaveText('¥3,022');
    await expect(checkout.total).toHaveText('¥3,022');

    await checkout.selectCurrency('EUR');
    await expect(checkout.total).toHaveText('€18.39');
  });

  test('charges exactly the amount shown in a zero-decimal currency', async ({ checkout }) => {
    await checkout.addToCart(PRODUCTS.hoodie.name);
    await checkout.selectCurrency('JPY');
    await expect(checkout.payButton).toHaveText('Pay ¥6,954');

    await checkout.payWithCard(validCard());
    await expect(checkout.result.amount).toHaveText('¥6,954');
  });

  test('applies a valid promo code in any letter case', async ({ checkout }) => {
    await checkout.addToCart(PRODUCTS.tee.name);
    await checkout.applyPromo('save10');

    await expect(checkout.promoMessage).toHaveText('SAVE10 applied: 10% off.');
    await expect(checkout.discount).toHaveText('−$2.00');
    await expect(checkout.total).toHaveText('$17.99');
  });

  test('the discount is recalculated when the cart changes', async ({ checkout }) => {
    await checkout.addToCart(PRODUCTS.tee.name);
    await checkout.applyPromo('SAVE10');
    await expect(checkout.total).toHaveText('$17.99');

    await checkout.addToCart(PRODUCTS.tee.name);
    await expect(checkout.discount).toHaveText('−$4.00');
    await expect(checkout.total).toHaveText('$35.98');
  });

  const badPromos = [
    { code: 'SUMMER24', message: 'This promo code has expired.' },
    { code: 'FREE100', message: "That promo code doesn't exist." },
  ];
  for (const { code, message } of badPromos) {
    test(`rejects promo code ${code} without changing the total`, async ({ checkout }) => {
      await checkout.addToCart(PRODUCTS.tee.name);
      await checkout.applyPromo(code);

      await expect(checkout.promoMessage).toHaveText(message);
      await expect(checkout.promoInput).toHaveAttribute('aria-invalid', 'true');
      await expect(checkout.total).toHaveText('$19.99');
    });
  }

  test('refunds a payment in full from the receipt', async ({ checkout }) => {
    await checkout.addToCart(PRODUCTS.tee.name);
    await checkout.payWithCard(validCard());

    await checkout.result.refundButton.click();

    await expect(checkout.result.status).toHaveText('Refunded');
    await expect(checkout.result.refundMessage).toHaveText('Refunded $19.99.');
    await expect(checkout.result.refundButton).toBeHidden();
  });

  test('starting a new order resets the checkout', async ({ checkout }) => {
    await checkout.addToCart(PRODUCTS.tee.name);
    await checkout.applyPromo('SAVE10');
    await checkout.payWithCard(validCard());

    await checkout.result.newOrderButton.click();

    await expect(checkout.emptyCart).toBeVisible();
    await expect(checkout.quantity(PRODUCTS.tee.name)).toHaveText('0');
    await expect(checkout.promoInput).toHaveValue('');
    await expect(checkout.cardInput('number')).toHaveValue('');
    await expect(checkout.payButton).toBeDisabled();
  });
});
