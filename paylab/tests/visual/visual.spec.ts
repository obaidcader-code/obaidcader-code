import { expect, test } from '../support/fixtures';
import { PRODUCTS, validCard } from '../support/test-data';

test.describe('Visual regression', () => {
  test('checkout with a discounted order', async ({ checkout, page }) => {
    await checkout.addToCart(PRODUCTS.tee.name, 2);
    await checkout.addToCart(PRODUCTS.stickers.name);
    await checkout.applyPromo('SAVE10');
    await expect(checkout.total).toHaveText('$40.47');

    await expect(page).toHaveScreenshot('checkout.png', { fullPage: true });
  });

  test('card validation errors', async ({ checkout, page }) => {
    await checkout.addToCart(PRODUCTS.mug.name);
    await checkout.pay();
    await expect(checkout.fieldError('cvc')).not.toBeEmpty();
    await checkout.payButton.blur();

    await expect(page.locator('#payment')).toHaveScreenshot('payment-errors.png');
  });

  test('successful payment receipt', async ({ checkout }) => {
    await checkout.addToCart(PRODUCTS.hoodie.name);
    await checkout.payWithCard(validCard());
    await expect(checkout.result.heading).toHaveText('Payment successful');

    await expect(checkout.result.root).toHaveScreenshot('receipt.png', { mask: [checkout.result.paymentId] });
  });
});
