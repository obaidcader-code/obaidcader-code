import { expect, type Locator, type Page } from '@playwright/test';
import type { CardDetails } from '../support/test-data';
import { ResultPanel } from './ResultPanel';

export type PaymentMethod = 'Card' | 'Apple Pay' | 'Samsung Pay';
type CardField = 'name' | 'number' | 'expiry' | 'cvc';

export class CheckoutPage {
  readonly productList: Locator;
  readonly emptyCart: Locator;
  readonly currency: Locator;
  readonly promoInput: Locator;
  readonly promoMessage: Locator;
  readonly subtotal: Locator;
  readonly discount: Locator;
  readonly total: Locator;
  readonly cardBrand: Locator;
  readonly formError: Locator;
  readonly payButton: Locator;
  readonly result: ResultPanel;

  constructor(readonly page: Page) {
    this.productList = page.getByTestId('product-list');
    this.emptyCart = page.getByTestId('empty-cart');
    this.currency = page.getByLabel('Currency');
    this.promoInput = page.getByLabel('Promo code');
    this.promoMessage = page.getByTestId('promo-message');
    this.subtotal = page.getByTestId('subtotal');
    this.discount = page.getByTestId('discount');
    this.total = page.getByTestId('total');
    this.cardBrand = page.getByTestId('card-brand');
    this.formError = page.getByTestId('form-error');
    this.payButton = page.getByTestId('pay-button');
    this.result = new ResultPanel(page);
  }

  async goto() {
    await this.page.goto('/');
    await expect(this.page.locator('body')).toHaveAttribute('data-ready', 'true');
  }

  product(name: string) {
    return this.productList.getByRole('listitem').filter({ hasText: name });
  }

  quantity(name: string) {
    return this.product(name).getByTestId('qty');
  }

  price(name: string) {
    return this.product(name).getByTestId('product-price');
  }

  async addToCart(name: string, times = 1) {
    const button = this.page.getByRole('button', { name: `Add one ${name}` });
    for (let i = 0; i < times; i++) await button.click();
    await expect(this.payButton).toBeEnabled();
  }

  async removeFromCart(name: string) {
    await this.page.getByRole('button', { name: `Remove one ${name}` }).click();
  }

  async selectCurrency(code: string) {
    await this.currency.selectOption(code);
  }

  async applyPromo(code: string) {
    await this.promoInput.fill(code);
    await this.page.getByRole('button', { name: 'Apply' }).click();
  }

  async choosePaymentMethod(method: PaymentMethod) {
    await this.page.getByRole('radio', { name: method }).check();
  }

  cardInput(field: CardField) {
    const labels: Record<CardField, string> = {
      name: 'Name on card',
      number: 'Card number',
      expiry: 'Expiry date',
      cvc: 'Security code (CVC)',
    };
    return this.page.getByLabel(labels[field]);
  }

  fieldError(field: CardField) {
    return this.page.getByTestId(`error-${field}`);
  }

  async fillCard(card: Partial<CardDetails>) {
    for (const field of ['name', 'number', 'expiry', 'cvc'] as const) {
      if (card[field] !== undefined) await this.cardInput(field).fill(card[field]);
    }
  }

  async pay() {
    await this.payButton.click();
  }

  async payWithCard(card: CardDetails) {
    await this.fillCard(card);
    await this.pay();
  }
}
