/** Member-scoped commerce. Each instance belongs to a single storefront session. */
export interface StorefrontOptions {
  baseUrl: string;
  site: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}
export interface Member {
  id: string;
  email: string;
  name: string;
}
export interface Cart {
  id: string;
  site: string;
  userId: string;
  items: Array<{ id: string; productSlug: string; quantity: number }>;
}
export interface CheckoutInput {
  requestKey: string;
  customerName: string;
  phone: string;
  shippingAddress: string;
  items: Array<{ productSlug: string; quantity: number; variant?: string }>;
}
export interface StoreOrder {
  id: string;
  orderNo: string;
  status: string;
  currency: string;
  totalAmount: number;
  carrier?: string;
  tracking?: string;
}
export interface StorePayment {
  id: string;
  orderId: string;
  status: string;
  amount: number;
  currency: string;
  provider: string;
  qrCode?: string;
  codeUrl?: string;
}
export function createStorefront(options: StorefrontOptions) {
  const base = options.baseUrl.replace(/\/+$/, "");
  const origin = new URL(base);
  const local = ["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname);
  if (!options.site.trim() || origin.username || origin.password || origin.search || origin.hash ||
      (origin.protocol !== "https:" && !(local && origin.protocol === "http:")))
    throw new Error("Expected a site and trusted HTTPS storefront or local loopback");
  async function request<T>(path: string, token?: string, input?: unknown, method = input === undefined ? "GET" : "POST"): Promise<T> {
    const url = new URL(base + "/api/v1/" + path);
    url.searchParams.set("site", options.site);
    const headers = new Headers({ Accept: "application/json" });
    if (token) headers.set("Authorization", "Bearer " + token);
    if (input !== undefined) headers.set("Content-Type", "application/json");
    const response = await (options.fetch ?? fetch)(url.href, {
      method, credentials: "omit",
      body: JSON.stringify(input), headers, cache: "no-store", redirect: "error",
      signal: AbortSignal.timeout(options.timeoutMs ?? 15000),
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error?.code ?? "COMMERCE_ERROR");
    return result.data as T;
  }
  type Session = { token: string; user: Member };
  return {
    register: (email: string, password: string, name: string) =>
      request<Session>("auth/register", undefined, { email, password, name }),
    login: (email: string, password: string) =>
      request<Session>("auth/login", undefined, { email, password }),
    me: (token: string) => request<Member>("auth/me", token),
    cart: (token: string) => request<Cart>("carts", token),
    add: (token: string, productSlug: string, quantity: number) =>
      request<Cart>("carts/items", token, { productSlug, quantity }),
    remove: (token: string, productSlug: string) =>
      request<Cart>("carts/items/" + encodeURIComponent(productSlug), token, undefined, "DELETE"),
    provider: () => request<{provider: string}>("payments/status"),
    checkout: (token: string, input: CheckoutInput) => request<StoreOrder>("orders", token, input),
    orders: (token: string) => request<StoreOrder[]>("orders", token),
    order: (token: string, id: string) => request<StoreOrder>("orders/" + encodeURIComponent(id), token),
    payment: (token: string, orderId: string) => request<StorePayment>("payments", token, { orderId }),
  };
}
