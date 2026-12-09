import { toast } from "sonner";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import { authClient } from "@/lib/auth-client";
import { isHostedClientAuthMode } from "@/lib/auth-mode";
import { startSelfHostedGa4Link } from "@/serverFunctions/ga4";
import {
  GA4_EDIT_SCOPE,
  GA4_OAUTH_PROVIDER_ID,
  GA4_OAUTH_SCOPES,
} from "@/shared/ga4";

/**
 * Kick off the incremental Google Analytics 4 OAuth grant. On success this
 * redirects the whole page to Google's consent screen; `callbackURL` is where
 * Google returns the user afterward. Shared by the connect card and the project
 * settings section so the link/error/redirect flow stays in one place — callers
 * keep their own analytics/dismissal at the call site.
 */
export async function startGa4Link(callbackURL: string): Promise<void> {
  try {
    if (!isHostedClientAuthMode()) {
      const res = await startSelfHostedGa4Link({ data: { callbackURL } });
      window.location.href = res.url;
      return;
    }

    const res = await authClient.linkSocial({
      provider: GA4_OAUTH_PROVIDER_ID,
      callbackURL,
    });
    if (res.error) {
      toast.error(res.error.message ?? "Could not start Google sign-in");
      return;
    }
    if (res.data?.url) {
      window.location.href = res.data.url;
    }
  } catch (error) {
    toast.error(getStandardErrorMessage(error));
  }
}

/**
 * Request incremental `analytics.edit` permission only when creating a new GA4
 * property/account, leaving ordinary read-only GA4 connections least-privilege.
 */
export async function startGa4EditLink(
  callbackURL: string,
  loginHint?: string | null,
): Promise<void> {
  try {
    if (!isHostedClientAuthMode()) {
      toast.error(
        "Creating a GA4 property with automatic OAuth scope upgrade is only supported in hosted mode.",
      );
      return;
    }

    const res = await authClient.linkSocial({
      provider: GA4_OAUTH_PROVIDER_ID,
      callbackURL,
      scopes: [...GA4_OAUTH_SCOPES, GA4_EDIT_SCOPE],
      ...(loginHint ? { loginHint } : {}),
    });
    if (res.error) {
      toast.error(
        res.error.message ??
          "Could not start Google Analytics permission upgrade",
      );
      return;
    }
    if (res.data?.url) {
      window.location.href = res.data.url;
    }
  } catch (error) {
    toast.error(getStandardErrorMessage(error));
  }
}
