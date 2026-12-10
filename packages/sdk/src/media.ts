/**
 * Resolve a relative media key into a full CDN or asset URL.
 */
export function resolveMediaUrl(key?: string | null, mediaBaseUrl?: string): string {
  if (!key) {
    return "";
  }
  const trimmed = key.trim();
  if (!trimmed) {
    return "";
  }
  if (/^(https?:)?\/\//i.test(trimmed) || trimmed.startsWith("data:")) {
    return trimmed;
  }

  const cleanKey = trimmed.replace(/^\/+/, "");
  if (!mediaBaseUrl) {
    return `/${cleanKey}`;
  }

  const cleanBase = mediaBaseUrl.replace(/\/+$/, "");
  return `${cleanBase}/${cleanKey}`;
}
