import { createFileRoute } from "@tanstack/react-router";
import { GA4_PROVISION_CALLBACK_PATH } from "@/shared/ga4";
import { getPublicOrigin } from "@/server/mcp/public-origin";
import { getOptionalEnvValue } from "@/server/lib/runtime-env";
import {
  GA4_PROVISION_RETURN_COOKIE,
  normalizeProvisionAccountId,
  readCookieValue,
  validateStoredProvisionReturnPath,
} from "@/server/features/ga4/provisionCallback";

export const Route = createFileRoute("/api/ga4/provision/callback")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        const requestUrl = new URL(request.url);
        const returnPath = validateStoredProvisionReturnPath(
          readCookieValue(
            request.headers.get("cookie"),
            GA4_PROVISION_RETURN_COOKIE,
          ),
        );

        const baseOrigin =
          (await getOptionalEnvValue("BETTER_AUTH_URL"))
            ?.trim()
            .replace(/\/+$/, "") || getPublicOrigin(request);
        const target = new URL(returnPath, baseOrigin);
        target.searchParams.set("ga4_provision", "tos");

        const accountId = normalizeProvisionAccountId(
          requestUrl.searchParams.get("accountId") ??
            requestUrl.searchParams.get("account_id"),
        );
        if (accountId) {
          target.searchParams.set("ga4_account_id", accountId);
        }

        const headers = new Headers();
        headers.set("Location", target.toString());
        headers.append(
          "Set-Cookie",
          `${GA4_PROVISION_RETURN_COOKIE}=; Path=${GA4_PROVISION_CALLBACK_PATH}; Max-Age=0; HttpOnly; SameSite=Lax${baseOrigin.startsWith("https:") ? "; Secure" : ""}`,
        );
        return new Response(null, { status: 302, headers });
      },
    },
  },
});
