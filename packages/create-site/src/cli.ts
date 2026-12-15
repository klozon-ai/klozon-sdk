#!/usr/bin/env node
import { createInterface } from "node:readline/promises";
import { stdin, stdout, stderr } from "node:process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createSite } from "./index.ts";
import { fetchFeaturedManifest } from "./registry.ts";
import { StarterError, asStarterError, redactSecrets } from "./errors.ts";

interface Arguments {
  target?: string;
  starter?: string;
  registry?: string;
  integrity?: string;
  cacheDirectory?: string;
  startersUrl?: string;
  siteName?: string;
  framework?: string;
  offline: boolean;
  list: boolean;
  help: boolean;
}

function usage(): string {
  return `Create a frontend-only Klozon project.\n\nUsage:\n  npm create @klozon-ai/site -- <directory> [options]\n  create-klozon-site <directory> --starter <npm-package[@range]|https-url>\n\nOptions:\n  --starter <source>     Other starter identifier (skips the featured manifest)\n  --starters-url <url>   Override the featured starters.json URL\n  --framework <name>     Framework declared by the starter (default: astro)\n  --registry <url>       Override the npm registry (HTTPS required)\n  --integrity <sri>      Required for Other HTTPS tarballs; e.g. sha256-...\n  --cache-dir <path>     Starter cache (also KLZ_STARTER_CACHE)\n  --site-name <name>     Generated npm package name\n  --offline              Use only an exact cached starter; never access the network\n  --list                 Show featured starters and Other\n  -h, --help             Show this help\n\nThe generated project contains no Klozon CLI, database, token, or OpsVault setup.\nConfigure KLOZON_BASE_URL and KLOZON_SITE in .env after creation.\n`;
}

function parseArguments(argv: string[]): Arguments {
  const result: Arguments = { offline: false, list: false, help: false };
  const valueFlags: Record<string, keyof Arguments> = {
    "--starter": "starter",
    "--registry": "registry",
    "--integrity": "integrity",
    "--cache-dir": "cacheDirectory",
    "--starters-url": "startersUrl",
    "--site-name": "siteName",
    "--framework": "framework",
  };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--offline") result.offline = true;
    else if (argument === "--list") result.list = true;
    else if (argument === "--help" || argument === "-h") result.help = true;
    else if (argument.startsWith("--") && argument.includes("=")) {
      const [flag, ...rest] = argument.split("=");
      const key = flag === "--starters-url" ? "startersUrl" : valueFlags[flag];
      if (!key || !rest.join("=")) throw new StarterError("INVALID_ARGUMENT", `Invalid option: ${flag}`);
      (result[key] as string) = rest.join("=");
    } else if (argument.startsWith("--")) {
      const key = argument === "--starters-url" ? "startersUrl" : valueFlags[argument];
      if (!key || !argv[index + 1] || argv[index + 1].startsWith("--")) throw new StarterError("INVALID_ARGUMENT", `Unknown or incomplete option: ${argument}`);
      (result[key] as string) = argv[++index];
    } else if (!result.target) result.target = argument;
    else throw new StarterError("INVALID_ARGUMENT", `Unexpected argument: ${argument}`);
  }
  return result;
}

async function chooseFeatured(options: Arguments): Promise<Arguments> {
  if (options.starter || options.list || options.offline || !stdin.isTTY || !stdout.isTTY) return options;
  const manifest = await fetchFeaturedManifest(options.startersUrl);
  stdout.write("Select a Klozon starter:\n");
  manifest.starters.forEach((starter, index) => stdout.write(`  ${index + 1}) ${starter.id} ${starter.version}\n`));
  stdout.write(`  ${manifest.starters.length + 1}) Other\n`);
  const readline = createInterface({ input: stdin, output: stdout });
  try {
    const answer = await readline.question(`Starter [${manifest.default}]: `);
    const number = Number(answer);
    if (number === manifest.starters.length + 1) {
      const other = await readline.question("npm package[@range] or HTTPS URL: ");
      return { ...options, starter: other };
    }
    const selected = number ? manifest.starters[number - 1]?.id : manifest.default;
    if (!selected) throw new StarterError("INVALID_ARGUMENT", "Unknown starter selection");
    return { ...options, starter: selected };
  } finally {
    readline.close();
  }
}

export async function run(argv = process.argv.slice(2)): Promise<void> {
  try {
    let options = parseArguments(argv);
    if (options.help) {
      stdout.write(usage());
      return;
    }
    if (options.list) {
      const manifest = await fetchFeaturedManifest(options.startersUrl);
      stdout.write(`${JSON.stringify({ starters: manifest.starters, other: true, default: manifest.default }, null, 2)}\n`);
      return;
    }
    options = await chooseFeatured(options);
    const target = options.target ?? (stdin.isTTY && stdout.isTTY ? await promptTarget() : "klozon-site");
    const result = await createSite({
      targetDirectory: resolve(target),
      starter: options.starter,
      startersUrl: options.startersUrl,
      siteName: options.siteName,
      framework: options.framework,
      registry: options.registry,
      integrity: options.integrity,
      cacheDirectory: options.cacheDirectory,
      offline: options.offline,
    });
    stdout.write(`Created ${result.targetDirectory}\n\nNext steps:\n  cd ${target}\n  cp .env.example .env\n  # Set KLOZON_BASE_URL and KLOZON_SITE in .env\n  npm install\n  npm run dev\n`);
  } catch (error) {
    const failure = asStarterError(error);
    stderr.write(`${redactSecrets(failure.message)} [${failure.code}]\n`);
    process.exitCode = 1;
  }
}

async function promptTarget(): Promise<string> {
  const readline = createInterface({ input: stdin, output: stdout });
  try {
    return (await readline.question("Project directory [klozon-site]: ")).trim() || "klozon-site";
  } finally {
    readline.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await run();
}
