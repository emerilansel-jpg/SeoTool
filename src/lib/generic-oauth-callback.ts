import { GA4_OAUTH_PROVIDER_ID } from "@/shared/ga4";
import { GSC_OAUTH_PROVIDER_ID } from "@/shared/gsc";

const LEGACY_GENERIC_OAUTH_CALLBACK_PREFIX = "/api/auth/oauth2/callback/";
const BETTER_AUTH_CALLBACK_PREFIX = "/api/auth/callback/";

/**
 * Better Auth 1.6 handled `genericOAuth` callbacks under `/api/auth/oauth2/callback/:id`,
 * whereas Better Auth 1.7 moved linking/callbacks to `/api/auth/callback/:id`.
 * Keep the legacy path active for our existing Google Cloud Console OAuth clients.
 */
export const LEGACY_GENERIC_OAUTH_PROVIDER_IDS: ReadonlySet<string> = new Set([
  GSC_OAUTH_PROVIDER_ID,
  GA4_OAUTH_PROVIDER_ID,
]);

/**
 * Builds the legacy `genericOAuth` callback URL registered in Google Cloud Console
 * when `BETTER_AUTH_URL` is configured.
 */
export function getLegacyGenericOAuthRedirectUri(
  baseUrl: string | undefined,
  providerId: string,
): string | undefined {
  const normalizedBaseUrl = baseUrl?.trim().replace(/\/+$/, "");
  if (!normalizedBaseUrl) {
    return undefined;
  }
  return `${normalizedBaseUrl}${LEGACY_GENERIC_OAUTH_CALLBACK_PREFIX}${providerId}`;
}

/**
 * Rewrites legacy `/api/auth/oauth2/callback/:providerId` requests for the
 * GSC/GA4 `genericOAuth` providers to Better Auth 1.7's `/api/auth/callback/:providerId`
 * endpoint while leaving MCP OAuth (`/api/auth/oauth2/authorize`, `/token`, etc.) intact.
 */
export async function normalizeGenericOAuthCallbackRequest(
  request: Request,
): Promise<Request> {
  const url = new URL(request.url);
  if (!url.pathname.startsWith(LEGACY_GENERIC_OAUTH_CALLBACK_PREFIX)) {
    return request;
  }

  const providerId = url.pathname.slice(
    LEGACY_GENERIC_OAUTH_CALLBACK_PREFIX.length,
  );
  if (!LEGACY_GENERIC_OAUTH_PROVIDER_IDS.has(providerId)) {
    return request;
  }

  url.pathname = `${BETTER_AUTH_CALLBACK_PREFIX}${providerId}`;

  if (request.method === "GET" || request.method === "HEAD") {
    return new Request(url, {
      method: request.method,
      headers: request.headers,
    });
  }

  const body = request.body !== null ? await request.arrayBuffer() : undefined;
  return new Request(url, {
    method: request.method,
    headers: request.headers,
    body,
  });
}
