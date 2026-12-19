/** Member-scoped commerce. Each instance belongs to a single storefront session. */
export interface StorefrontOptions {
  baseUrl: string;
  site: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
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
  async function request<T>(path: string, token?: string, input?: unknown): Promise<T> {
    const url = new URL(base + "/api/v1/" + path);
    url.searchParams.set("site", options.site);
    const headers = new Headers({ Accept: "application/json" });
    if (token) headers.set("Authorization", "Bearer " + token);
    if (input !== undefined) headers.set("Content-Type", "application/json");
    const response = await (options.fetch ?? fetch)(url.href, {
      method: input === undefined ? "GET" : "POST",
      body: JSON.stringify(input), headers, cache: "no-store", redirect: "error",
      signal: AbortSignal.timeout(options.timeoutMs ?? 15000),
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error?.code ?? "COMMERCE_ERROR");
    return result.data as T;
  }
  type Session = { token: string; user: { id: string; email: string } };
  return {
    register: (email: string, password: string, name: string) =>
      request<Session>("auth/register", undefined, { email, password, name }),
    login: (email: string, password: string) =>
      request<Session>("auth/login", undefined, { email, password }),
    checkout: (token: string, input: CheckoutInput) => request<StoreOrder>("orders", token, input),
    orders: (token: string) => request<StoreOrder[]>("orders", token),
    order: (token: string, id: string) => request<StoreOrder>("orders/" + encodeURIComponent(id), token),
    payment: (token: string, orderId: string) => request<StorePayment>("payments", token, { orderId }),
  };
}
