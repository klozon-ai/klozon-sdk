/**
 * Ports of the engine's declarative-name and version-compatibility rules.
 *
 * Capability and framework names are data, not an engine whitelist, so this
 * module must stay behaviourally identical to Go:
 *   - `validIdentifier` mirrors `internal/naming.ValidIdentifier`
 *   - `compatible` mirrors `internal/starter/remote.Compatible`
 *
 * Any divergence means `npm create` accepts a starter that `klz init` rejects
 * (or the reverse), which is exactly the class of bug this file exists to stop.
 */

const IDENTIFIER = /^[A-Za-z][A-Za-z0-9]*(?:[-_][A-Za-z0-9]+)*$/;
const VERSION_PART = /^[0-9]+/;
const OPERATORS = [">=", "<=", ">", "<", "=", "^", "~"] as const;

type Operator = (typeof OPERATORS)[number];

/** Reports whether value is a safe, portable declarative name (capabilities, frameworks). */
export function validIdentifier(value: string): boolean {
  return value.length > 0 && value.length <= 64 && IDENTIFIER.test(value);
}

/** Leading integer of a version component; 0 when it does not start with digits. */
function numeric(value: string): number {
  const match = VERSION_PART.exec(value)?.[0] ?? "";
  const parsed = Number.parseInt(match, 10);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function compareVersions(actual: string[], wanted: string[]): number {
  for (let index = 0; index < wanted.length; index += 1) {
    const comparison = numeric(actual[index] ?? "") - numeric(wanted[index]);
    if (comparison < 0) return -1;
    if (comparison > 0) return 1;
  }
  return 0;
}

/**
 * Upper bound of an npm caret range: the next left-most non-zero digit of the
 * constraint, so `^0.1.0` stops at `0.2.0` while `^1.2.3` allows any `1.y.z`.
 */
function caretAllows(actual: string[], wanted: string[]): boolean {
  const major = numeric(wanted[0]);
  if (major > 0 || wanted.length === 1) {
    return numeric(actual[0]) === major;
  }
  const minor = numeric(wanted[1]);
  if (minor > 0 || wanted.length === 2) {
    return numeric(actual[0]) === 0 && numeric(actual[1]) === minor;
  }
  return numeric(actual[0]) === 0 && numeric(actual[1]) === 0 && numeric(actual[2]) === numeric(wanted[2]);
}

/**
 * Reports whether `actual` satisfies `constraint`.
 *
 * Deliberately NOT semver: the engine accepts only whitespace-separated AND
 * terms with a small operator set, so `||` unions, hyphen ranges and pre-release
 * syntax are rejected here exactly as they are in Go.
 */
export function compatible(actual: string, constraint: string): boolean {
  const normalizedActual = actual.trim().replace(/^v/, "");
  const parts = normalizedActual.split(".");
  if (parts.length !== 3 || constraint.trim() === "") {
    return false;
  }

  for (const rawTerm of constraint.trim().split(/\s+/)) {
    let term = rawTerm;
    if (term === "*" || term === "latest") {
      continue;
    }

    let operator: Operator | "" = "";
    for (const candidate of OPERATORS) {
      if (term.startsWith(candidate)) {
        operator = candidate;
        term = term.slice(candidate.length);
        break;
      }
    }
    if (operator === "") {
      operator = "=";
    }

    term = term.replace(/^v/, "");
    if (term.endsWith(".x") || term.endsWith(".*")) {
      term = term.slice(0, -2);
    }

    const wanted = term.split(".");
    if (wanted.length > 3) {
      return false;
    }

    const comparison = compareVersions(parts, wanted);
    switch (operator) {
      case ">=":
        if (comparison < 0) return false;
        break;
      case "<=":
        if (comparison > 0) return false;
        break;
      case ">":
        if (comparison <= 0) return false;
        break;
      case "<":
        if (comparison >= 0) return false;
        break;
      case "=":
        if (comparison !== 0) return false;
        break;
      case "^":
        if (comparison < 0 || !caretAllows(parts, wanted)) return false;
        break;
      case "~":
        if (
          comparison < 0 ||
          numeric(parts[0]) !== numeric(wanted[0]) ||
          (wanted.length > 1 && numeric(parts[1]) !== numeric(wanted[1]))
        ) {
          return false;
        }
        break;
    }
  }
  return true;
}

/** First non-empty value, mirroring Go's `firstNonempty`. */
export function firstNonEmpty(...values: (string | undefined)[]): string {
  for (const value of values) {
    if (value !== undefined && value !== "") return value;
  }
  return "";
}
