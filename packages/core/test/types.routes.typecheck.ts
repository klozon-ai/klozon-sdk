/**
 * Compile-time contract test for a project that never ran
 * `klz routes export --ts`. RouteMap stays empty, so any id and any method must
 * keep compiling: the augmentation is opt-in, not a breaking requirement.
 */
import { createKlozonClient, isRouteErrorCode } from "../src/index.js";

const client = createKlozonClient({ baseUrl: "http://localhost:8080" });

export async function ungeneratedRouteMapStaysPermissive() {
  const res = await client.route("anything", { method: "PATCH", body: { any: true } });
  return res.data;
}

export async function everyMethodIsAccepted() {
  await client.route("anything", { method: "PUT" });
  await client.route("anything", { method: "DELETE" });
  await client.route("anything", { method: "GET", params: { site: "acme" } });
}

export async function optionsStayOptional() {
  const res = await client.route("anything");
  return res.data;
}

export async function unknownErrorCodesAreNotRouteCodes() {
  const known: boolean = isRouteErrorCode("SOMETHING_ELSE");
  return known;
}
