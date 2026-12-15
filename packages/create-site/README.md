# @klozon-ai/create-site

Create a frontend-only Klozon project from a remote starter.

```sh
npm exec --yes --package @klozon-ai/create-site -- create-klozon-site ./my-site
```

You can also specify an npm or HTTPS starter:

```sh
npm exec --yes --package @klozon-ai/create-site -- \
  create-klozon-site ./my-site --starter <npm-package[@range]|https-url>
```

HTTPS tarballs require `--integrity sha256-...`. List featured starters, use the
offline cache, or view other options:

```sh
npm exec --yes --package @klozon-ai/create-site -- create-klozon-site --list
npm exec --yes --package @klozon-ai/create-site -- create-klozon-site --help
```

Pass `--framework <name>` when the starter declares more than one framework; it
defaults to `astro`.

After generating the project, follow the prompts to copy `.env.example` to
`.env` and configure `KLOZON_BASE_URL` and `KLOZON_SITE`. Then install
dependencies and start the development server. The CLI does not configure admin
credentials, a database, or OpsVault.

## Starter Contract

Validation mirrors the engine's `klz init`, so a package accepted here is never
rejected there.

- **Capability and framework names are data.** There is no capability
  whitelist: names are checked with the engine's identifier rule
  (`naming.ValidIdentifier`, at most 64 characters) and an invalid name fails
  with `INVALID_CAPABILITY` / `INVALID_FRAMEWORK`.
- **Capabilities are a `name: boolean` mapping** in both `template.yaml` and
  `template.manifest.json`. A YAML or JSON array is rejected, because the engine
  unmarshals them into `map[string]bool`.
- **Manifest-level declarations win.** `engine`, `sdk` and `capabilities` in
  `template.manifest.json` take precedence over the framework and
  `template.yaml` values; an empty manifest mapping falls back to the template.
- **Version ranges use the engine grammar**, not full semver: whitespace
  separated AND terms with `>=`, `<=`, `>`, `<`, `=`, `^`, `~`, plus `*` and
  `latest`. An empty range, a `||` union or a hyphen range is incompatible.
- **A featured entry must declare `frameworks`** and, when present, map-shaped
  `capabilities`, matching the engine's catalog validation.

`SUPPORTED_CAPABILITIES` remains exported for callers that deliberately want an
allowlist; pass it as `validateStarter(root, version, framework, allowlist)` to
keep the legacy `INCOMPATIBLE_CAPABILITY` behaviour. It is not enforced by
default.

`ENGINE_VERSION` and `SDK_VERSION` must stay equal to the engine constants in
`internal/starter/remote/types.go`; `test/engine-parity.test.ts` checks this
when the engine repository is checked out next to this one.

## Requirements

Node.js 20.19 or later.
