# @klozon-ai/storefront

Optional client for the independent klz-shop service. Point baseUrl at its origin. The content API does not host these routes.

## Member checkout

Use a per-user session in a storefront or server-side adapter. Never use an administrative Agent credential. Use the same requestKey for retries of the same checkout.

```ts
import { createStorefront } from "@klozon-ai/storefront";
const shop = createStorefront({baseUrl, site});
const {token} = await shop.login(email, password);
const order = await shop.checkout(token, {
  requestKey, customerName, phone, shippingAddress,
  items: [{productSlug: "widget", quantity: 2}],
});
const payment = await shop.payment(token, order.id);
const current = await shop.order(token, order.id);
```

Display the server total and payment.qrCode for WeChat Native. Only the confirmed order state establishes payment. Requests use no-store and do not follow redirects.
