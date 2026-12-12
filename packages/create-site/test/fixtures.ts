import { gzipSync } from "node:zlib";
import { createServer, type Server, type IncomingMessage, type ServerResponse } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { execFileSync } from "node:child_process";
import { request as httpsRequest } from "node:https";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sha256Integrity } from "../src/integrity.ts";
import type { FeaturedManifest } from "../src/registry.ts";

export interface FixtureFile {
  path: string;
  contents?: string | Buffer;
  type?: "file" | "directory" | "symlink" | "hardlink";
  linkTarget?: string;
  size?: number;
}

export function tarGz(files: FixtureFile[]): Buffer {
  const chunks: Buffer[] = [];
  for (const file of files) {
    const contents = Buffer.isBuffer(file.contents) ? file.contents : Buffer.from(file.contents ?? "");
    const size = file.size ?? (file.type === "directory" || file.type === "symlink" || file.type === "hardlink" ? 0 : contents.length);
    const header = Buffer.alloc(512);
    header.write(file.path, 0, 100);
    header.write("0000644\0", 100);
    header.write("0000000\0", 108);
    header.write("0000000\0", 116);
    header.write(`${size.toString(8).padStart(11, "0")}\0`, 124);
    header.write("00000000000\0", 136);
    header.write("        ", 148);
    header.write(file.type === "directory" ? "5" : file.type === "symlink" ? "2" : file.type === "hardlink" ? "1" : "0", 156);
    if (file.linkTarget) header.write(file.linkTarget, 157, 100);
    header.write("ustar\0", 257);
    header.write("00", 263);
    let checksum = 0;
    for (const byte of header) checksum += byte;
    header.write(`${checksum.toString(8).padStart(6, "0")}\0 `, 148);
    chunks.push(header, contents);
    const padding = (512 - (contents.length % 512)) % 512;
    if (padding) chunks.push(Buffer.alloc(padding));
  }
  chunks.push(Buffer.alloc(1024));
  return gzipSync(Buffer.concat(chunks));
}

export function starterFiles(overrides: {
  packageJson?: Record<string, unknown>;
  manifest?: unknown;
  template?: Record<string, unknown>;
  extra?: FixtureFile[];
} = {}): FixtureFile[] {
  const manifest = overrides.manifest ?? {
    name: "fixture-starter",
    requires: { page: { singleton: false, fields: { title: "string" } } },
  };
  const template = {
    schemaVersion: 1,
    name: "fixture-starter",
    version: "1.2.3",
    frameworks: { astro: { version: "1.0.0", directory: "astro", engine: ">=0.1.0 <1.0.0", sdk: "0.1.0" } },
    manifest: "template.manifest.json",
    capabilities: { leadForm: true },
    ...overrides.template,
  };
  const packageJson = overrides.packageJson ?? {
    name: "{{PROJECT_NAME}}",
    version: "1.0.0",
    private: true,
    type: "module",
    scripts: { dev: "node server.mjs", build: "node --run typecheck && node build.mjs", typecheck: "tsc --noEmit" },
    devDependencies: { typescript: "5.9.3", "@types/node": "22.10.2" },
  };
  return [
    { path: "package/template.yaml", contents: Object.entries(template).map(([key, value]) => `${key}: ${typeof value === "string" || typeof value === "number" ? value : JSON.stringify(value)}`).join("\n") },
    { path: "package/astro/package.json", contents: JSON.stringify(packageJson) },
    { path: "package/astro/template.manifest.json", contents: JSON.stringify(manifest) },
    { path: "package/astro/tsconfig.json", contents: JSON.stringify({ compilerOptions: { target: "ES2022", module: "NodeNext", moduleResolution: "NodeNext", strict: true, noEmit: true, types: ["node"] }, include: ["*.ts"] }) },
    { path: "package/astro/config.ts", contents: "export const baseUrl = process.env.KLOZON_BASE_URL;\nexport const site = process.env.KLOZON_SITE;\nexport const project = \"{{PROJECT_NAME}}\";\n" },
    { path: "package/astro/build.mjs", contents: "import { mkdir, writeFile } from 'node:fs/promises';\nif (!process.env.KLOZON_BASE_URL || !process.env.KLOZON_SITE) throw new Error('missing public API config');\nawait mkdir('dist', {recursive: true});\nawait writeFile('dist/index.html', '<h1>Klozon frontend</h1>');\n" },
    { path: "package/astro/server.mjs", contents: "console.log('Frontend development server placeholder');\n" },
    ...(overrides.extra ?? []),
  ];
}

export interface FixtureRegistry {
  server: Server;
  origin: string;
  tarball: Buffer;
  integrity: string;
  manifest: FeaturedManifest;
  requests: string[];
  route(path: string, handler: (request: IncomingMessage, response: ServerResponse) => void): void;
  close(): Promise<void>;
}

export async function startRegistry(files = starterFiles(), name = "fixture-starter"): Promise<FixtureRegistry> {
  const tarball = tarGz(files);
  const integrity = sha256Integrity(tarball);
  const requests: string[] = [];
  const routes = new Map<string, (request: IncomingMessage, response: ServerResponse) => void>();
  const manifest: FeaturedManifest = {
    schemaVersion: 1,
    default: "featured",
    starters: [{ id: "featured", version: "1.2.3", source: name, integrity, frameworks: ["astro"], engine: ">=0.1.0 <1.0.0", sdk: "0.1.0" }],
  };
  const server = createServer((request, response) => {
    const path = request.url ?? "/";
    requests.push(path);
    const handler = routes.get(path);
    if (handler) return handler(request, response);
    if (path === "/starters.json") {
      response.setHeader("content-type", "application/json");
      response.end(JSON.stringify(manifest));
    } else if (path === `/${name}`) {
      response.setHeader("content-type", "application/json");
      response.end(JSON.stringify({
        "dist-tags": { latest: "1.2.3" },
        versions: { "1.2.3": { version: "1.2.3", dist: { tarball: `${origin}/${name}/-/${name}-1.2.3.tgz`, integrity } } },
      }));
    } else if (path === `/${name}/-/${name}-1.2.3.tgz`) {
      response.setHeader("content-type", "application/octet-stream");
      response.end(tarball);
    } else {
      response.statusCode = 404;
      response.end("not found");
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Fixture registry did not bind a port");
  const origin = `http://127.0.0.1:${address.port}`;
  return {
    server,
    origin,
    tarball,
    integrity,
    manifest,
    requests,
    route(path, handler) { routes.set(path, handler); },
    close: () => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())),
  };
}

export interface HttpsFixture {
  origin: string;
  integrity: string;
  fetch: typeof globalThis.fetch;
  close(): Promise<void>;
}

export async function startHttpsArchive(): Promise<HttpsFixture> {
  const directory = await temporaryDirectory();
  const keyPath = join(directory, "key.pem");
  const certPath = join(directory, "cert.pem");
  const subject = `-subj /CN=localhost -addext subjectAltName=IP:127.0.0.1`;
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-keyout", keyPath, "-out", certPath, ...subject.split(" ")], { stdio: "ignore" });
  const [key, cert, tarball] = await Promise.all([
    import("node:fs/promises").then(({ readFile }) => readFile(keyPath)),
    import("node:fs/promises").then(({ readFile }) => readFile(certPath)),
    Promise.resolve(tarGz(starterFiles())),
  ]);
  await cleanup(directory);
  const server = createHttpsServer({ key, cert }, (_request, response) => response.end(tarball));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("HTTPS fixture did not bind a port");
  return {
    origin: `https://127.0.0.1:${address.port}`,
    integrity: sha256Integrity(tarball),
    fetch: async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : input);
      const chunks = await new Promise<Buffer[]>((resolve, reject) => {
        const request = httpsRequest(url, { method: init?.method, headers: Object.fromEntries(new Headers(init?.headers)), ca: cert, signal: init?.signal ?? undefined }, (response) => {
          const received: Buffer[] = [];
          response.on("data", (chunk) => received.push(chunk));
          response.on("end", () => resolve(received));
        });
        request.on("error", reject);
        request.end();
      });
      return new Response(Buffer.concat(chunks), { status: 200 });
    },
    close: () => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())),
  };
}

export async function temporaryDirectory(): Promise<string> {
  return mkdtemp(join(tmpdir(), "create-site-test-"));
}

export async function cleanup(...paths: string[]): Promise<void> {
  await Promise.all(paths.map((path) => rm(path, { recursive: true, force: true })));
}

