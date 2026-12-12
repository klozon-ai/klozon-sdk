# @klozon/create-site

Create a frontend-only Klozon project from a remote starter.

```sh
npm exec --yes --package @klozon/create-site -- create-klozon-site ./my-site
```

You can also specify an npm or HTTPS starter:

```sh
npm exec --yes --package @klozon/create-site -- \
  create-klozon-site ./my-site --starter <npm-package[@range]|https-url>
```

HTTPS tarballs require `--integrity sha256-...`. List featured starters, use the
offline cache, or view other options:

```sh
npm exec --yes --package @klozon/create-site -- create-klozon-site --list
npm exec --yes --package @klozon/create-site -- create-klozon-site --help
```

After generating the project, follow the prompts to copy `.env.example` to
`.env` and configure `KLOZON_BASE_URL` and `KLOZON_SITE`. Then install
dependencies and start the development server. The CLI does not configure admin
credentials, a database, or OpsVault.

## Requirements

Node.js 20.19 or later.
