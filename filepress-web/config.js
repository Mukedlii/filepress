// FilePress Web — public configuration.
//
// PAYMENT PROVIDER — the single switch for the paid unlock lives here.
//   provider: 'gumroad' → Gumroad product (what production ran until now).
//   provider: 'dodo'    → Dodo Payments (Merchant of Record).
// Flipping providers is a config-only change: set `provider`, and for Dodo
// also `mode`, `apiBase`, `productId` and `checkoutUrl` below. No other code
// needs to change — app.js and lib/license.js read everything from here, and
// `buyUrl` (used by the unlock modal and every SEO page) is derived from the
// active provider.
//
// CURRENT STATE ON THIS BRANCH: provider 'dodo', TEST mode, product not yet
// created — checkoutUrl/productId are empty until the Dodo TEST product
// exists (see GO-LIVE-DODO.md). While checkoutUrl is empty the app hides the
// buy button instead of linking nowhere. Do NOT merge this branch to main
// before the LIVE product exists and the dodo block below holds live values.
(function () {
  const payment = {
    provider: 'dodo',
    gumroad: {
      productPermalink: 'eftqe',
      productId: 'ddNQ0zXQaphgqepe6B9oMw==',
      buyUrl: 'https://mukedliii.gumroad.com/l/eftqe',
    },
    dodo: {
      mode: 'test', // 'test' | 'live' — must match the product + checkout link
      apiBase: 'https://test.dodopayments.com', // live: 'https://live.dodopayments.com'
      productId: '', // Dodo product id (pdt_...) once the product is created
      checkoutUrl: '', // test: https://test.checkout.dodopayments.com/buy/<productId>
                       // live: https://checkout.dodopayments.com/buy/<productId>
    },
  };
  window.FPW_CONFIG = {
    payment,
    paymentProvider: payment.provider,
    gumroadProductPermalink: payment.gumroad.productPermalink,
    gumroadProductId: payment.gumroad.productId,
    dodoApiBase: payment.dodo.apiBase,
    dodoProductId: payment.dodo.productId,
    buyUrl: payment.provider === 'dodo' ? payment.dodo.checkoutUrl : payment.gumroad.buyUrl,
    freePerDay: 3,
    appName: 'FilePress Web',
  };
})();
