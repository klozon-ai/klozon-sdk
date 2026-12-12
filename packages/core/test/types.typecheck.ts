/**
 * Compile-time contract tests. This file is never executed: `pnpm typecheck`
 * fails if a positive assertion stops holding or a `@ts-expect-error` stops
 * being an error.
 */
import { createKlozonClient } from "../src/index.js";

declare module "../src/client.js" {
  interface ContentMap {
    product: { id: string; title: string; price: number; category?: string };
    category: { id: string; slug: string; title: string };
    tag: { id: string; label: string };
    lead: { id: string; name: string };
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
