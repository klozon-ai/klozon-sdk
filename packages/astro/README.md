# @klozon/astro

Astro integration and client factory for Klozon sites.

```sh
pnpm add @klozon/astro @klozon/core astro
```

## Release verification (maintainers)

Build both packages and run `pnpm --filter @klozon/core --filter @klozon/astro pack`.
Install the resulting tarballs in a temporary project and verify imports,
TypeScript declarations, and an Astro production build.

Publishing to the real npm registry is a maintainer-only step. After reviewing
package versions and the isolated tarball build, authenticate with the registry
and run:

```sh
pnpm --filter @klozon/core publish
pnpm --filter @klozon/astro publish
```

Do not replace generated-site dependencies with local `file:`, `link:`, or
workspace overrides when validating a release.
