/** Better Auth providerId for the incremental Google Analytics 4 connection.
 *  Kept in `shared` so both server (auth config, GA4 client) and client (connect
 *  button) can reference it without importing the server-only auth config. */
export const GA4_OAUTH_PROVIDER_ID = "google-analytics";

export const GA4_OAUTH_SCOPES = [
  "openid",
  "email",
  "profile",
  "https://www.googleapis.com/auth/analytics.readonly",
] as const;

export const GA4_EDIT_SCOPE = "https://www.googleapis.com/auth/analytics.edit";

export const GA4_PROVISION_CALLBACK_PATH = "/api/ga4/provision/callback";

/** Parses Better Auth's space- or comma-delimited stored OAuth scope string. */
export function hasGa4EditScope(scope: string | null | undefined): boolean {
  if (!scope) return false;
  return scope
    .split(/[\s,]+/)
    .map((entry) => entry.trim())
    .includes(GA4_EDIT_SCOPE);
}

export const GA4_SELF_HOSTED_SETUP_DOCS_URL =
  "https://github.com/emerilansel-jpg/SeoTool/blob/main/docs/SELF_HOSTING_CLOUDFLARE.md#2-configure-authentication-and-secrets";
