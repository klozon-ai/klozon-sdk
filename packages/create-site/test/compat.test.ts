import assert from "node:assert/strict";
import test from "node:test";
import { compatible, firstNonEmpty, validIdentifier } from "../src/compat.ts";

test("validIdentifier accepts declarative names and rejects unsafe ones", () => {
  for (const name of ["auth", "leadForm", "ai-support", "ai_support", "a1", "A", "x".repeat(64)]) {
    assert.equal(validIdentifier(name), true, name);
  }
  for (const name of ["", "9lives", "not valid", "a--b", "a-", "-a", "a.b", "x".repeat(65)]) {
    assert.equal(validIdentifier(name), false, name);
  }
});

test("compatible mirrors the engine range grammar", () => {
  const vectors: Array<[string, string, boolean]> = [
    ["0.1.0", ">=0.1.0 <1.0.0", true],
    ["0.1.0", ">=99.0.0", false],
    ["0.1.0", "0.1.0", true],
    ["0.1.0", "0.1.1", false],
    ["0.1.0", "*", true],
    ["0.1.0", "latest", true],
    ["0.1.0", "<=0.1.0", true],
    ["0.1.0", ">0.1.0", false],
    ["0.1.0", "<0.2.0", true],
    ["v0.1.0", ">=0.1.0", true],
    ["0.1.0", "v0.1.0", true],
    ["0.1.0", "^0.1.0", true],
    ["0.9.0", "^0.1.0", false],
    ["1.5.0", "^1.2.3", true],
    ["2.0.0", "^1.2.3", false],
    ["0.1.5", "~0.1.0", true],
    ["0.2.0", "~0.1.0", false],
    ["1.2.0", "1.x", true],
    ["0.1.0", "1.x", false],
    ["0.1.0", "0.1.x", true],
  ];
  for (const [actual, constraint, expected] of vectors) {
    assert.equal(compatible(actual, constraint), expected, `${actual} vs ${constraint}`);
  }
});

test("compatible rejects what the engine does not understand", () => {
  // semver would accept these; the engine's hand-rolled grammar does not.
  assert.equal(compatible("0.1.0", ">=0.1.0 || >=2.0.0"), false);
  assert.equal(compatible("0.1.0", "0.1.0 - 0.2.0"), false);
  assert.equal(compatible("0.1.0", "0.1.0.0"), false);
  assert.equal(compatible("0.1.0", ""), false);
  assert.equal(compatible("0.1", ">=0.1.0"), false);
});

test("firstNonEmpty skips empty values", () => {
  assert.equal(firstNonEmpty(undefined, "", ">=0.1.0", ">=1.0.0"), ">=0.1.0");
  assert.equal(firstNonEmpty(undefined, ""), "");
});
