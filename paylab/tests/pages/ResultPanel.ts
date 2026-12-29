import type { Locator, Page } from '@playwright/test';

export class ResultPanel {
  readonly root: Locator;
  readonly heading: Locator;
  readonly paymentId: Locator;
  readonly amount: Locator;
  readonly method: Locator;
  readonly status: Locator;
  readonly refundMessage: Locator;
  readonly refundButton: Locator;
  readonly retryButton: Locator;
  readonly newOrderButton: Locator;

  constructor(page: Page) {
    this.root = page.getByTestId('result');
    this.heading = this.root.getByRole('heading', { level: 2 });
    this.paymentId = this.root.getByTestId('payment-id');
    this.amount = this.root.getByTestId('payment-amount');
    this.method = this.root.getByTestId('payment-method');
    this.status = this.root.getByTestId('payment-status');
    this.refundMessage = this.root.getByTestId('refund-message');
    this.refundButton = this.root.getByRole('button', { name: 'Refund in full' });
    this.retryButton = this.root.getByRole('button', { name: 'Try again' });
    this.newOrderButton = this.root.getByRole('button', { name: 'Start a new order' });
  }
}
