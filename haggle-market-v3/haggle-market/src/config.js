// Seller subscription plans. limit = max active listings (null = unlimited).
module.exports = {
  PLANS: {
    free: { limit: 5, commission: 0.1, price: 0 },
    pro: { limit: null, commission: 0.05, price: 499 },
  },
};
