export const CHECKOUT_CONTRACT = {
  reviewEndpoint: '/api/checkout/review',
  intentEndpoint: '/api/promptpay/intents',
  allowedSlipTypes: ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'] as readonly string[],
  maxSlipBytes: 5 * 1024 * 1024,
};
