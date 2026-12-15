# @klozon-ai/astro

Astro integration and client factory for Klozon sites.

```sh
pnpm add @klozon-ai/astro @klozon-ai/core astro
```

## Release verification (maintainers)

Build both packages and run `pnpm --filter @klozon-ai/core --filter @klozon-ai/astro pack`.
Install the resulting tarballs in a temporary project and verify imports,
TypeScript declarations, and an Astro production build.

Publishing to the real npm registry is a maintainer-only step. After reviewing
package versions and the isolated tarball build, authenticate with the registry
and run:

```sh
pnpm --filter @klozon-ai/core publish
pnpm --filter @klozon-ai/astro publish
```

Do not replace generated-site dependencies with local `file:`, `link:`, or
workspace overrides when validating a release.
