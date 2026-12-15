import { createKlozonClient, type KlozonClientConfig } from "@klozon-ai/core";

export interface KlozonAstroIntegrationOptions {
  baseUrl?: string;
  site?: string;
  mediaBaseUrl?: string;
  cacheControl?: string;
}

export interface AstroIntegrationLike {
  name: string;
  hooks: {
    "astro:config:setup"?: (ctx: {
      updateConfig: (config: Record<string, unknown>) => void;
    }) => void;
  };
}

/**
 * Lightweight Astro integration that exposes Klozon defaults without duplicating fetch logic.
 */
export function klozon(options: KlozonAstroIntegrationOptions = {}): AstroIntegrationLike {
  return {
    name: "@klozon-ai/astro",
    hooks: {
      "astro:config:setup"({ updateConfig }) {
        updateConfig({
          vite: {
            define: {
              "import.meta.env.PUBLIC_KLOZON_BASE_URL": JSON.stringify(options.baseUrl ?? ""),
              "import.meta.env.PUBLIC_KLOZON_SITE": JSON.stringify(options.site ?? ""),
              "import.meta.env.PUBLIC_KLOZON_MEDIA_BASE_URL": JSON.stringify(
                options.mediaBaseUrl ?? "",
              ),
            },
          },
        });
      },
    },
  };
}

/**
 * Thin wrapper delegating directly to @klozon-ai/core createKlozonClient.
 */
export function createAstroKlozonClient(config: KlozonClientConfig) {
  return createKlozonClient(config);
}
