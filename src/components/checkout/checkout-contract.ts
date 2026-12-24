export const CHECKOUT_CONTRACT = {
  reviewEndpoint: '/api/checkout/review',
  intentEndpoint: '/api/promptpay/intents',
  allowedSlipTypes: ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'] as readonly string[],
  maxSlipBytes: 5 * 1024 * 1024,
};

// How long the buyer waits for an answer before the screen says so. Slip verification has its own, longer limit.
export const CHECKOUT_REQUEST_TIMEOUT_MS = 20_000;
