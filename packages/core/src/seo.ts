import { resolveMediaUrl } from "./media.js";

export interface SeoProductInput {
  slug?: string;
  title?: string;
  summary?: string;
  coverImage?: string;
  sku?: string;
  brand?: string;
  price?: number;
  currency?: string;
}

export interface SeoArticleInput {
  slug?: string;
  title?: string;
  summary?: string;
  coverImage?: string;
  published_at?: string;
  author?: string;
}

export interface SeoSiteConfigInput {
  brandName?: string;
  title?: string;
  summary?: string;
  seoDefaultDescription?: string;
  logo?: string;
}

export type JsonLdKind = "Product" | "Article" | "WebSite" | "Organization";

export interface BuildJsonLdOptions {
  kind: JsonLdKind;
  siteUrl: string;
  mediaBaseUrl?: string;
  data: Record<string, unknown>;
}

/**
 * Build a Schema.org JSON-LD object for SEO structured data.
 */
export function buildJsonLd(options: BuildJsonLdOptions): Record<string, unknown> {
  const siteUrl = options.siteUrl.replace(/\/+$/, "");
  const d = options.data;

  switch (options.kind) {
    case "Product":
      return buildProductJsonLd(d as SeoProductInput, {
        siteUrl,
        mediaBaseUrl: options.mediaBaseUrl,
      });
    case "Article":
      return buildArticleJsonLd(d as SeoArticleInput, {
        siteUrl,
        mediaBaseUrl: options.mediaBaseUrl,
      });
    case "Organization":
    case "WebSite": {
      const logo = typeof d.logo === "string" ? resolveMediaUrl(d.logo, options.mediaBaseUrl) : undefined;
      return {
        "@context": "https://schema.org",
        "@type": options.kind,
        name: d.brandName ?? d.title ?? "",
        url: siteUrl,
        ...(d.seoDefaultDescription ? { description: d.seoDefaultDescription } : {}),
        ...(logo ? { logo } : {}),
      };
    }
  }
}

/**
 * Build a Schema.org Product JSON-LD object.
 */
export function buildProductJsonLd(
  product: SeoProductInput,
  opts: { siteUrl: string; mediaBaseUrl?: string; url?: string },
): Record<string, unknown> {
  const siteUrl = opts.siteUrl.replace(/\/+$/, "");
  const image = product.coverImage
    ? resolveMediaUrl(product.coverImage, opts.mediaBaseUrl)
    : undefined;
  const itemUrl = opts.url ?? (product.slug ? `${siteUrl}/products/${product.slug}` : siteUrl);

  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.title ?? "",
    ...(product.summary ? { description: product.summary } : {}),
    ...(product.sku ? { sku: product.sku } : {}),
    ...(product.brand ? { brand: { "@type": "Brand", name: product.brand } } : {}),
    ...(image ? { image } : {}),
    url: itemUrl,
    ...(product.price !== undefined
      ? {
          offers: {
            "@type": "Offer",
            price: product.price,
            priceCurrency: product.currency ?? "CNY",
            availability: "https://schema.org/InStock",
            url: itemUrl,
          },
        }
      : {}),
  };
}

/**
 * Build a Schema.org Article JSON-LD object.
 */
export function buildArticleJsonLd(
  article: SeoArticleInput,
  opts: { siteUrl: string; mediaBaseUrl?: string; url?: string },
): Record<string, unknown> {
  const siteUrl = opts.siteUrl.replace(/\/+$/, "");
  const image = article.coverImage
    ? resolveMediaUrl(article.coverImage, opts.mediaBaseUrl)
    : undefined;
  const itemUrl = opts.url ?? (article.slug ? `${siteUrl}/news/${article.slug}` : siteUrl);

  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: article.title ?? "",
    ...(article.summary ? { description: article.summary } : {}),
    ...(article.published_at ? { datePublished: article.published_at } : {}),
    ...(article.author ? { author: { "@type": "Person", name: article.author } } : {}),
    ...(image ? { image } : {}),
    url: itemUrl,
  };
}

export interface SitemapEntry {
  loc: string;
  lastmod?: string;
  changefreq?: "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
  priority?: number;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Build a standard XML sitemap string from entries and base siteUrl.
 */
export function buildSitemapXml(entries: readonly SitemapEntry[], siteUrl: string): string {
  const base = siteUrl.replace(/\/+$/, "");
  const urls = entries
    .map((entry) => {
      const fullLoc = /^https?:\/\//i.test(entry.loc)
        ? entry.loc
        : `${base}/${entry.loc.replace(/^\/+/, "")}`;
      const lines = [`  <url>`, `    <loc>${escapeXml(fullLoc)}</loc>`];
      if (entry.lastmod) {
        lines.push(`    <lastmod>${escapeXml(entry.lastmod)}</lastmod>`);
      }
      if (entry.changefreq) {
        lines.push(`    <changefreq>${entry.changefreq}</changefreq>`);
      }
      if (entry.priority !== undefined) {
        lines.push(`    <priority>${entry.priority.toFixed(1)}</priority>`);
      }
      lines.push(`  </url>`);
      return lines.join("\n");
    })
    .join("\n");

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    urls,
    "</urlset>",
  ]
    .filter(Boolean)
    .join("\n");
}

export interface LlmsTxtSectionItem {
  title: string;
  url: string;
  summary?: string;
}

export interface LlmsTxtSection {
  heading: string;
  items: readonly LlmsTxtSectionItem[];
}

export interface BuildLlmsTxtOptions {
  siteUrl: string;
  siteConfig?: SeoSiteConfigInput | null;
  sections?: readonly LlmsTxtSection[];
}

/**
 * Build Markdown content for /llms.txt following the llms.txt convention.
 */
export function buildLlmsTxt(options: BuildLlmsTxtOptions): string {
  const base = options.siteUrl.replace(/\/+$/, "");
  const title = options.siteConfig?.brandName ?? options.siteConfig?.title ?? "Klozon Site";
  const desc = options.siteConfig?.seoDefaultDescription ?? options.siteConfig?.summary ?? "";

  const lines: string[] = [`# ${title}`];
  if (desc) {
    lines.push("", `> ${desc}`);
  }

  for (const section of options.sections ?? []) {
    if (section.items.length === 0) continue;
    lines.push("", `## ${section.heading}`);
    for (const item of section.items) {
      const fullUrl = /^https?:\/\//i.test(item.url)
        ? item.url
        : `${base}/${item.url.replace(/^\/+/, "")}`;
      const suffix = item.summary ? `: ${item.summary}` : "";
      lines.push(`- [${item.title}](${fullUrl})${suffix}`);
    }
  }

  lines.push("");
  return lines.join("\n");
}
