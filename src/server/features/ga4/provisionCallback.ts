export const GA4_PROVISION_RETURN_COOKIE = "ga4_provision_return";

const SAFE_PROJECT_RETURN_RE = /^\/p\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)?$/;
const VALID_GA_ACCOUNT_RE = /^accounts\/(\d+)$/;
const NUMERIC_GA_ACCOUNT_RE = /^(\d+)$/;

/** Restricts post-ToS redirects to same-origin project routes only. */
export function resolveProvisionReturnPath(
  candidate: string | undefined,
  projectId: string,
): string {
  if (candidate && SAFE_PROJECT_RETURN_RE.test(candidate)) {
    const expectedPrefix = `/p/${projectId}`;
    if (
      candidate === expectedPrefix ||
      candidate.startsWith(`${expectedPrefix}/`)
    ) {
      return candidate;
    }
  }
  return `/p/${projectId}/settings`;
}

export function validateStoredProvisionReturnPath(
  cookieValue: string | undefined,
): string {
  if (cookieValue && SAFE_PROJECT_RETURN_RE.test(cookieValue)) {
    return cookieValue;
  }
  return "/projects";
}

/** Accepts either `accounts/123` or bare numeric `123` returned by Google ToS. */
export function normalizeProvisionAccountId(
  raw: string | null | undefined,
): string | undefined {
  const trimmed = raw?.trim();
  if (!trimmed) return undefined;
  const fullMatch = VALID_GA_ACCOUNT_RE.exec(trimmed);
  if (fullMatch) return `accounts/${fullMatch[1]}`;
  const numericMatch = NUMERIC_GA_ACCOUNT_RE.exec(trimmed);
  if (numericMatch) return `accounts/${numericMatch[1]}`;
  return undefined;
}

export function readCookieValue(
  cookieHeader: string | null | undefined,
  name: string,
): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(";")) {
    const eqIndex = part.indexOf("=");
    if (eqIndex === -1) continue;
    if (part.slice(0, eqIndex).trim() === name) {
      try {
        return decodeURIComponent(part.slice(eqIndex + 1).trim());
      } catch {
        return part.slice(eqIndex + 1).trim();
      }
    }
  }
  return undefined;
}
