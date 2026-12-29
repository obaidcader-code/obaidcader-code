const MAX_QTY = 10;

const FIELD_MESSAGES = {
  name: { required: 'Enter the name on the card.', too_long: 'Use 60 characters or fewer.' },
  number: {
    required: 'Enter a card number.',
    invalid: 'This card number is not valid.',
    unsupported_brand: 'We accept Visa, Mastercard and Amex.',
  },
  expiry: { required: 'Enter the expiry date.', invalid: 'Use the format MM/YY.', expired: 'This card has expired.' },
  cvc: { required: 'Enter the security code.', invalid: 'Enter the 3-digit code (4 digits for Amex).' },
};
const BRAND_NAMES = { visa: 'Visa', mastercard: 'Mastercard', amex: 'Amex' };
const WALLET_NAMES = { applepay: 'Apple Pay', samsungpay: 'Samsung Pay' };
const STATUS_LABELS = { succeeded: 'Succeeded', declined: 'Declined', refunded: 'Refunded', partially_refunded: 'Partially refunded' };

const state = {
  currencies: [],
  currency: 'USD',
  products: [],
  rows: new Map(),
  cart: new Map(),
  promoCode: '',
  quote: null,
  quoteSeq: 0,
  quoting: false,
  submitting: false,
  idempotencyKey: null,
  payment: null,
};

const $ = (selector) => document.querySelector(selector);
const els = {
  shop: $('#shop'),
  productList: $('[data-testid="product-list"]'),
  summary: $('#summary'),
  currency: $('#currency'),
  empty: $('[data-testid="empty-cart"]'),
  lines: $('[data-testid="order-lines"]'),
  promoForm: $('#promo-form'),
  promoInput: $('#promo-code'),
  promoMessage: $('#promo-message'),
  subtotal: $('[data-testid="subtotal"]'),
  discountRow: $('[data-testid="discount-row"]'),
  discount: $('[data-testid="discount"]'),
  total: $('[data-testid="total"]'),
  payment: $('#payment'),
  paymentForm: $('#payment-form'),
  cardFields: $('#card-fields'),
  inputs: { name: $('#card-name'), number: $('#card-number'), expiry: $('#card-expiry'), cvc: $('#card-cvc') },
  brand: $('#card-brand'),
  formError: $('#form-error'),
  payButton: $('#pay-button'),
  result: $('#result'),
  resultHeading: $('#result-heading'),
  resultMessage: $('#result-message'),
  paymentId: $('[data-testid="payment-id"]'),
  paymentAmount: $('[data-testid="payment-amount"]'),
  paymentMethod: $('[data-testid="payment-method"]'),
  paymentStatus: $('[data-testid="payment-status"]'),
  refundMessage: $('#refund-message'),
  refundButton: $('#refund-button'),
  retryButton: $('#retry-button'),
  newOrderButton: $('#new-order-button'),
};

async function api(path, { method = 'GET', body, headers = {} } = {}) {
  const response = await fetch(path, {
    method,
    headers: body ? { 'Content-Type': 'application/json', ...headers } : headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error?.message ?? 'Something went wrong.');
    Object.assign(error, { status: response.status, code: data.error?.code, fields: data.error?.fields ?? {} });
    throw error;
  }
  return data;
}

function formatMoney(minor, currency = state.currency) {
  const decimals = state.currencies.find((c) => c.code === currency)?.decimals ?? 2;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(minor / 10 ** decimals);
}

function detectBrand(digits) {
  if (/^3[47]/.test(digits)) return 'amex';
  if (/^4/.test(digits)) return 'visa';
  if (/^(5[1-5]|222[1-9]|22[3-9]\d|2[3-6]\d{2}|27[01]\d|2720)/.test(digits)) return 'mastercard';
  return null;
}

function setMessage(element, text, kind) {
  element.textContent = text;
  element.classList.toggle('message--error', kind === 'error');
  element.classList.toggle('message--success', kind === 'success');
}

const orderBody = () => ({
  items: [...state.cart].map(([id, qty]) => ({ id, qty })),
  currency: state.currency,
  ...(state.promoCode && { promoCode: state.promoCode }),
});

// ---------- Shop ----------

function buildProductRows() {
  const template = document.createElement('template');
  template.innerHTML = `
    <li class="product">
      <span class="product__emoji" aria-hidden="true"></span>
      <div>
        <div class="product__name"></div>
        <p class="product__description"></p>
        <div class="product__price" data-testid="product-price"></div>
      </div>
      <div class="stepper">
        <button type="button" data-action="decrement">−</button>
        <output data-testid="qty">0</output>
        <button type="button" data-action="increment">+</button>
      </div>
    </li>`;

  for (const product of state.products) {
    const li = template.content.firstElementChild.cloneNode(true);
    li.dataset.id = product.id;
    li.dataset.testid = `product-${product.id}`;
    li.querySelector('.product__emoji').textContent = product.emoji;
    li.querySelector('.product__name').textContent = product.name;
    li.querySelector('.product__description').textContent = product.description;
    const row = {
      price: li.querySelector('[data-testid="product-price"]'),
      qty: li.querySelector('output'),
      decrement: li.querySelector('[data-action="decrement"]'),
      increment: li.querySelector('[data-action="increment"]'),
    };
    row.decrement.setAttribute('aria-label', `Remove one ${product.name}`);
    row.increment.setAttribute('aria-label', `Add one ${product.name}`);
    row.qty.setAttribute('aria-label', `${product.name} quantity`);
    state.rows.set(product.id, row);
    els.productList.append(li);
  }
}

function renderProducts() {
  for (const product of state.products) {
    const row = state.rows.get(product.id);
    const qty = state.cart.get(product.id) ?? 0;
    row.price.textContent = formatMoney(product.unitPrice);
    row.qty.textContent = String(qty);
    row.decrement.disabled = qty === 0;
    row.increment.disabled = qty >= MAX_QTY;
  }
}

async function loadProducts() {
  const { products, currency } = await api(`/api/products?currency=${encodeURIComponent(state.currency)}`);
  if (currency !== state.currency) return;
  state.products = products;
  if (state.rows.size === 0) buildProductRows();
  renderProducts();
}

function changeQty(id, delta) {
  const qty = Math.min(MAX_QTY, Math.max(0, (state.cart.get(id) ?? 0) + delta));
  if (qty === 0) state.cart.delete(id);
  else state.cart.set(id, qty);
  state.idempotencyKey = null;
  renderProducts();
  refreshQuote().catch(showQuoteError);
}

function showQuoteError() {
  els.formError.textContent = "We couldn't update your total. Try again.";
}

// ---------- Summary ----------

async function refreshQuote(promoCode = state.promoCode) {
  const seq = ++state.quoteSeq;
  if (state.cart.size === 0) {
    state.quote = null;
    state.quoting = false;
    renderSummary();
    return null;
  }

  state.quoting = true;
  renderPayButton();
  try {
    const quote = await api('/api/quote', { method: 'POST', body: { ...orderBody(), promoCode: promoCode || undefined } });
    // Responses can arrive out of order; only the latest request may update the screen.
    if (seq !== state.quoteSeq) return null;
    state.quote = quote;
    return quote;
  } catch (error) {
    if (seq !== state.quoteSeq) return null;
    throw error;
  } finally {
    if (seq === state.quoteSeq) {
      state.quoting = false;
      renderSummary();
    }
  }
}

function renderSummary() {
  const { quote } = state;
  els.empty.hidden = state.cart.size > 0;
  els.lines.replaceChildren(
    ...(state.cart.size > 0 && quote ? quote.lines : []).map((line) => {
      const li = document.createElement('li');
      const label = document.createElement('span');
      const amount = document.createElement('span');
      label.textContent = `${line.qty} × ${line.name}`;
      amount.textContent = formatMoney(line.lineTotal, quote.currency);
      li.append(label, amount);
      return li;
    }),
  );
  els.subtotal.textContent = quote ? formatMoney(quote.subtotal, quote.currency) : '–';
  els.discountRow.hidden = !quote?.discount;
  els.discount.textContent = quote?.discount ? `−${formatMoney(quote.discount, quote.currency)}` : '';
  els.total.textContent = quote ? formatMoney(quote.total, quote.currency) : '–';
  renderPayButton();
}

function renderPayButton() {
  const ready = Boolean(state.quote) && state.cart.size > 0 && !state.quoting;
  els.payButton.disabled = !ready || state.submitting;
  els.payButton.textContent = state.submitting
    ? 'Processing…'
    : ready
      ? `Pay ${formatMoney(state.quote.total, state.quote.currency)}`
      : 'Pay';
}

async function applyPromo(code) {
  state.idempotencyKey = null;
  if (!code) {
    state.promoCode = '';
    setMessage(els.promoMessage, '');
    els.promoInput.removeAttribute('aria-invalid');
    await refreshQuote();
    return;
  }
  if (state.cart.size === 0) {
    setMessage(els.promoMessage, 'Add something to your cart first.', 'error');
    return;
  }
  try {
    const quote = await refreshQuote(code);
    if (!quote) return;
    state.promoCode = quote.promo.code;
    els.promoInput.removeAttribute('aria-invalid');
    setMessage(els.promoMessage, `${quote.promo.code} applied: ${quote.promo.percent}% off.`, 'success');
  } catch (error) {
    if (!error.code?.startsWith('promo_')) throw error;
    state.promoCode = '';
    els.promoInput.setAttribute('aria-invalid', 'true');
    setMessage(els.promoMessage, error.message, 'error');
    await refreshQuote();
  }
}

// ---------- Payment ----------

function clearErrors() {
  els.formError.textContent = '';
  for (const [field, input] of Object.entries(els.inputs)) {
    input.removeAttribute('aria-invalid');
    $(`#error-${field}`).textContent = '';
  }
}

function showFieldErrors(fields) {
  let first;
  for (const field of ['name', 'number', 'expiry', 'cvc']) {
    const code = fields[field];
    if (!code) continue;
    const input = els.inputs[field];
    if (!input) continue;
    input.setAttribute('aria-invalid', 'true');
    $(`#error-${field}`).textContent = FIELD_MESSAGES[field]?.[code] ?? 'Check this field.';
    first ??= input;
  }
  first?.focus();
}

function formatCardNumber() {
  const digits = els.inputs.number.value.replace(/\D/g, '').slice(0, 19);
  const brand = detectBrand(digits);
  const groups = brand === 'amex' ? [4, 6, 5] : [4, 4, 4, 4, 3];
  const parts = [];
  let index = 0;
  for (const size of groups) {
    if (index >= digits.length) break;
    parts.push(digits.slice(index, index + size));
    index += size;
  }
  els.inputs.number.value = parts.join(' ');
  els.brand.textContent = BRAND_NAMES[brand] ?? '';
}

function formatExpiry() {
  const digits = els.inputs.expiry.value.replace(/\D/g, '').slice(0, 4);
  els.inputs.expiry.value = digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
}

async function submitPayment() {
  if (state.submitting || !state.quote || state.quoting) return;
  clearErrors();
  state.submitting = true;
  renderPayButton();

  const method = els.paymentForm.elements.method.value;
  const { name, number, expiry, cvc } = els.inputs;
  const body = {
    ...orderBody(),
    ...(method === 'card'
      ? { method: 'card', card: { name: name.value, number: number.value, expiry: expiry.value, cvc: cvc.value } }
      : { method: 'wallet', wallet: method }),
  };
  // Reusing the key for retries after a network error means the customer can never be charged twice.
  state.idempotencyKey ??= crypto.randomUUID();

  try {
    const payment = await api('/api/payments', { method: 'POST', body, headers: { 'Idempotency-Key': state.idempotencyKey } });
    state.idempotencyKey = null;
    showResult(payment);
  } catch (error) {
    if (error.status) state.idempotencyKey = null;
    if (error.code === 'invalid_card') {
      els.formError.textContent = error.message;
      showFieldErrors(error.fields);
    } else {
      els.formError.textContent = error.status ? error.message : "We couldn't reach the server. Check your connection and try again.";
    }
  } finally {
    state.submitting = false;
    renderPayButton();
  }
}

function describeMethod(method) {
  return method.type === 'card' ? `${BRAND_NAMES[method.brand]} •••• ${method.last4}` : WALLET_NAMES[method.wallet];
}

function renderPaymentDetails() {
  const { payment } = state;
  els.paymentId.textContent = payment.id;
  els.paymentAmount.textContent = formatMoney(payment.amount, payment.currency);
  els.paymentMethod.textContent = describeMethod(payment.paymentMethod);
  els.paymentStatus.textContent = STATUS_LABELS[payment.status];
}

function setCheckoutLocked(locked) {
  els.shop.inert = locked;
  els.summary.inert = locked;
  els.payment.hidden = locked;
  els.result.hidden = !locked;
}

function showResult(payment) {
  state.payment = payment;
  const succeeded = payment.status === 'succeeded';
  setCheckoutLocked(true);
  els.result.classList.toggle('result--success', succeeded);
  els.result.classList.toggle('result--declined', !succeeded);
  els.resultHeading.textContent = succeeded ? 'Payment successful' : 'Payment declined';
  els.resultMessage.textContent = succeeded
    ? 'Thanks for your order! This is a sandbox, so nothing was charged.'
    : `${payment.declineMessage} Try another card or payment method.`;
  renderPaymentDetails();
  setMessage(els.refundMessage, '');
  els.refundButton.hidden = !succeeded;
  els.refundButton.disabled = false;
  els.retryButton.hidden = succeeded;
  els.newOrderButton.hidden = !succeeded;
  els.resultHeading.focus();
}

async function refundPayment() {
  els.refundButton.disabled = true;
  try {
    const { payment, refund } = await api(`/api/payments/${state.payment.id}/refunds`, { method: 'POST', body: {} });
    state.payment = payment;
    renderPaymentDetails();
    setMessage(els.refundMessage, `Refunded ${formatMoney(refund.amount, payment.currency)}.`, 'success');
    els.refundButton.hidden = true;
    els.newOrderButton.focus();
  } catch (error) {
    setMessage(els.refundMessage, error.message, 'error');
    els.refundButton.disabled = false;
  }
}

function retryPayment() {
  setCheckoutLocked(false);
  els.inputs.cvc.value = '';
  els.formError.textContent = '';
  (els.paymentForm.elements.method.value === 'card' ? els.inputs.number : els.payButton).focus();
}

function startNewOrder() {
  state.cart.clear();
  state.promoCode = '';
  state.quote = null;
  state.payment = null;
  els.promoInput.value = '';
  setMessage(els.promoMessage, '');
  els.paymentForm.reset();
  els.cardFields.hidden = false;
  els.brand.textContent = '';
  clearErrors();
  setCheckoutLocked(false);
  renderProducts();
  renderSummary();
  state.rows.values().next().value?.increment.focus();
}

// ---------- Wiring ----------

els.productList.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  changeQty(button.closest('li').dataset.id, button.dataset.action === 'increment' ? 1 : -1);
});

els.currency.addEventListener('change', async () => {
  state.currency = els.currency.value;
  state.idempotencyKey = null;
  try {
    await loadProducts();
    await refreshQuote();
  } catch {
    showQuoteError();
  }
});

els.promoForm.addEventListener('submit', (event) => {
  event.preventDefault();
  applyPromo(els.promoInput.value.trim()).catch(showQuoteError);
});

els.paymentForm.addEventListener('change', (event) => {
  if (event.target.name !== 'method') return;
  els.cardFields.hidden = event.target.value !== 'card';
  clearErrors();
});
els.paymentForm.addEventListener('input', () => {
  state.idempotencyKey = null;
});
els.inputs.number.addEventListener('input', formatCardNumber);
els.inputs.expiry.addEventListener('input', formatExpiry);
els.inputs.cvc.addEventListener('input', () => {
  els.inputs.cvc.value = els.inputs.cvc.value.replace(/\D/g, '').slice(0, 4);
});
els.paymentForm.addEventListener('submit', (event) => {
  event.preventDefault();
  submitPayment();
});

els.refundButton.addEventListener('click', refundPayment);
els.retryButton.addEventListener('click', retryPayment);
els.newOrderButton.addEventListener('click', startNewOrder);

async function init() {
  const { currencies } = await api('/api/currencies');
  state.currencies = currencies;
  els.currency.replaceChildren(...currencies.map(({ code }) => new Option(code, code, code === state.currency, code === state.currency)));
  await loadProducts();
  els.productList.setAttribute('aria-busy', 'false');
  renderSummary();
  document.body.dataset.ready = 'true';
}

init().catch(() => {
  els.formError.textContent = "PayLab couldn't load. Refresh the page to try again.";
});
