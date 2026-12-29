import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from '../support/fixtures';
import { PRODUCTS, validCard } from '../support/test-data';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function expectNoViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const summary = violations.map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`);
  expect(summary).toEqual([]);
}

test.describe('Accessibility (WCAG 2.2 AA)', () => {
  test('the checkout page has no violations', async ({ checkout, page }) => {
    await checkout.addToCart(PRODUCTS.tee.name);
    await checkout.applyPromo('SAVE10');
    await page.getByText('Test cards').click();
    await expectNoViolations(page);
  });

  test('validation errors have no violations', async ({ checkout, page }) => {
    await checkout.addToCart(PRODUCTS.tee.name);
    await checkout.pay();
    await expect(checkout.fieldError('number')).not.toBeEmpty();
    await expectNoViolations(page);
  });

  test('the receipt has no violations', async ({ checkout, page }) => {
    await checkout.addToCart(PRODUCTS.tee.name);
    await checkout.payWithCard(validCard());
    await expect(checkout.result.heading).toHaveText('Payment successful');
    await expectNoViolations(page);
  });

  test('a declined payment has no violations', async ({ checkout, page }) => {
    await checkout.addToCart(PRODUCTS.tee.name);
    await checkout.payWithCard(validCard({ number: '4000000000000002' }));
    await expect(checkout.result.heading).toHaveText('Payment declined');
    await expectNoViolations(page);
  });

  test('field errors are linked to their inputs for screen readers', async ({ checkout }) => {
    await checkout.addToCart(PRODUCTS.tee.name);
    await checkout.pay();
    await expect(checkout.cardInput('number')).toHaveAccessibleDescription(/Enter a card number\./);
  });

  test('a whole purchase can be completed with the keyboard alone', async ({ checkout, page }) => {
    await page.getByRole('button', { name: `Add one ${PRODUCTS.tee.name}` }).focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await expect(checkout.quantity(PRODUCTS.tee.name)).toHaveText('2');

    await checkout.cardInput('name').focus();
    const card = validCard();
    await page.keyboard.type(card.name);
    await page.keyboard.press('Tab');
    await expect(checkout.cardInput('number')).toBeFocused();
    await page.keyboard.type(card.number);
    await page.keyboard.press('Tab');
    await expect(checkout.cardInput('expiry')).toBeFocused();
    await page.keyboard.type(card.expiry);
    await page.keyboard.press('Tab');
    await expect(checkout.cardInput('cvc')).toBeFocused();
    await page.keyboard.type(card.cvc);
    await page.keyboard.press('Enter');

    await expect(checkout.result.heading).toHaveText('Payment successful');
    await expect(checkout.result.heading).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(checkout.result.refundButton).toBeFocused();
  });
});
