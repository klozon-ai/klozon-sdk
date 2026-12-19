/**
 * Compile-time contract tests. This file is never executed: `pnpm typecheck`
 * fails if a positive assertion stops holding or a `@ts-expect-error` stops
 * being an error.
 */
import {
  createKlozonClient,
  isRouteError,
  isRouteErrorCode,
  KlozonClientError,
  type RouteErrorCode,
} from "../src/index.js";

declare module "../src/client.js" {
  interface ContentMap {
    product: { id: string; title: string; price: number; category?: string };
    category: { id: string; slug: string; title: string };
    tag: { id: string; label: string };
    lead: { id: string; name: string };
  }

  interface RouteMap {
    createRefund: {
      method: "POST";
      params: { site?: string };
      body: { orderNo: string; amount: number; reason?: string };
      result: Record<string, unknown> | null;
    };
    refundSummary: {
      method: "GET";
      params: { site?: string };
      body: Record<string, never>;
      result: Record<string, unknown> | null;
    };
  }

  interface ContentMetaMap {
    product: {
      singleton: false;
      publicIntake: false;
      relations: {
        category: { target: "category"; field: "category"; multiple: false };
        tags: { target: "tag"; field: "tags"; multiple: true };
      };
      fieldSets: { card: "id" | "title" | "price" };
      filterable: "price";
      sortable: "price";
    };
    lead: {
      singleton: false;
      publicIntake: true;
      relations: {};
      fieldSets: {};
      filterable: never;
      sortable: never;
    };
  }
}

const client = createKlozonClient({ baseUrl: "http://localhost:8080" });

// A single-valued relation resolves to the target record or null.
export async function singleRelationIsTyped() {
  const res = await client.list("product", {
    fields: ["id", "title"] as const,
    include: ["category"] as const,
  });
  const item = res.data[0];

  const id: string = item.id;
  const title: string = item.title;
  const slug: string | undefined = item.category?.slug;

  // @ts-expect-error price was not requested through `fields`
  item.price;

  return { id, title, slug };
}

// A `multiple: true` relation resolves to an array of the target record.
export async function multipleRelationIsTyped() {
  const res = await client.get("product", "edge-gateway", { include: ["tags"] as const });
  const labels: string[] = (res.data?.tags ?? []).map((tag) => tag.label);
  return labels;
}

// A field set and an include combine into one result type.
export async function fieldSetAndIncludeCombine() {
  const res = await client.list("product", { fields: "@card", include: ["category"] as const });
  const item = res.data[0];
  const price: number = item.price;
  const categoryTitle: string | undefined = item.category?.title;
  return { price, categoryTitle };
}

// An undeclared relation name is rejected at compile time.
export async function unknownRelationIsRejected() {
  // @ts-expect-error `lead` declares no relations
  await client.list("lead", { include: ["category"] });

  // @ts-expect-error `product` declares no `author` relation
  await client.list("product", { include: ["author"] });
}

// A type the metadata map does not describe stays permissive.
export async function ungeneratedTypeStaysPermissive() {
  const loose = createKlozonClient<{}>({ baseUrl: "http://localhost:8080" });
  const res = await loose.list("page", { include: ["anything"] });
  return res.data[0];
}

// `view()` exposes rows plus the view metadata.
export async function viewIsTyped() {
  const res = await client.view<{ slug: string; price: number }>("top_products", {
    params: { minPrice: 100 },
  });
  const price: number = res.data[0].price;
  const rowCount: number | undefined = res.meta?.rowCount;
  return { price, rowCount };
}

// A declared route id type-checks its body and result.
export async function routeIsTyped() {
  const res = await client.route("createRefund", {
    method: "POST",
    body: { orderNo: "A-1", amount: 10 },
  });
  const data: Record<string, unknown> | null = res.data;
  return data;
}

// A missing required body field fails at compile time.
export async function routeBodyIsChecked() {
  // @ts-expect-error orderNo is required by createRefund
  await client.route("createRefund", { method: "POST", body: { amount: 10 } });
}

// An id absent from RouteMap is rejected at compile time.
export async function unknownRouteIsRejected() {
  // @ts-expect-error notDeclared is not in RouteMap
  await client.route("notDeclared");
}

// The declared method narrows `method`, and a declared write route must state it.
export async function routeMethodIsNarrowed() {
  // @ts-expect-error createRefund declares POST
  await client.route("createRefund", { method: "GET", body: { orderNo: "A-1", amount: 10 } });

  // @ts-expect-error a declared write route must pass its method
  await client.route("createRefund", { body: { orderNo: "A-1", amount: 10 } });

  // A declared GET route may omit the method entirely.
  await client.route("refundSummary");
  await client.route("refundSummary", { params: { site: "acme" } });

  // @ts-expect-error refundSummary declares GET
  await client.route("refundSummary", { method: "POST" });
}

// Route metadata carries the row count and truncation flag the server reports.
export async function routeMetaIsTyped() {
  const res = await client.route("refundSummary");
  const rowCount: number | undefined = res.meta?.rowCount;
  const truncated: boolean | undefined = res.meta?.truncated;
  return { rowCount, truncated };
}

// Stable route error codes are a closed union with runtime guards.
export async function routeErrorCodesAreTyped() {
  const code: RouteErrorCode = "ROUTE_TIMEOUT";
  const known: boolean = isRouteErrorCode("FEATURE_DISABLED");
  const isRoute: boolean = isRouteError(new KlozonClientError("denied", "FORBIDDEN"), "FORBIDDEN");

  // @ts-expect-error not a stable route error code
  const unknown: RouteErrorCode = "SOMETHING_ELSE";

  return { code, known, isRoute, unknown };
}

// Public forms can be submitted, never listed or fetched from the public client.
void client.intake("lead", {name:"test"});
// @ts-expect-error Non-intake types cannot receive public submissions.
void client.intake("product", {});
// @ts-expect-error Private intake records are excluded from public reads.
void client.list("lead");
// @ts-expect-error Private intake records cannot be read by slug.
void client.get("lead", "example");
