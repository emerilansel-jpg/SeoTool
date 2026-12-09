import { betterAuth } from "better-auth";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GA4_OAUTH_PROVIDER_ID } from "@/shared/ga4";
import { GSC_OAUTH_PROVIDER_ID } from "@/shared/gsc";
import {
  getLegacyGenericOAuthRedirectUri,
  normalizeGenericOAuthCallbackRequest,
} from "./generic-oauth-callback";

const mockEnv: Record<string, string | undefined> = {
  BETTER_AUTH_URL: "https://seotool.im",
  GOOGLE_CLIENT_ID: "google-client-id",
  GOOGLE_CLIENT_SECRET: "google-client-secret",
};

vi.mock("cloudflare:workers", () => ({
  env: mockEnv,
}));

describe("generic-oauth callback compatibility", () => {
  beforeEach(() => {
    mockEnv.BETTER_AUTH_URL = "https://seotool.im";
    mockEnv.GOOGLE_CLIENT_ID = "google-client-id";
    mockEnv.GOOGLE_CLIENT_SECRET = "google-client-secret";
    vi.restoreAllMocks();
  });

  it("builds legacy oauth2 callback redirect URIs without double slashes", () => {
    expect(
      getLegacyGenericOAuthRedirectUri(
        "https://seotool.im",
        GSC_OAUTH_PROVIDER_ID,
      ),
    ).toBe("https://seotool.im/api/auth/oauth2/callback/google-search-console");

    expect(
      getLegacyGenericOAuthRedirectUri(
        " https://seotool.im/ ",
        GA4_OAUTH_PROVIDER_ID,
      ),
    ).toBe("https://seotool.im/api/auth/oauth2/callback/google-analytics");

    expect(
      getLegacyGenericOAuthRedirectUri("", GSC_OAUTH_PROVIDER_ID),
    ).toBeUndefined();
    expect(
      getLegacyGenericOAuthRedirectUri(undefined, GA4_OAUTH_PROVIDER_ID),
    ).toBeUndefined();
  });

  it("rewrites GET oauth2 callbacks for GSC and GA4 while preserving query and headers", async () => {
    const gscReq = new Request(
      "https://seotool.im/api/auth/oauth2/callback/google-search-console?code=auth-code&state=state-123&scope=openid",
      {
        method: "GET",
        headers: {
          cookie: "__Secure-better-auth.state=cookie-state",
          "x-test": "preserved",
        },
      },
    );

    const normalizedGsc = await normalizeGenericOAuthCallbackRequest(gscReq);
    expect(normalizedGsc).not.toBe(gscReq);
    expect(normalizedGsc.method).toBe("GET");
    expect(normalizedGsc.url).toBe(
      "https://seotool.im/api/auth/callback/google-search-console?code=auth-code&state=state-123&scope=openid",
    );
    expect(normalizedGsc.headers.get("cookie")).toBe(
      "__Secure-better-auth.state=cookie-state",
    );
    expect(normalizedGsc.headers.get("x-test")).toBe("preserved");

    // Reverse proxies like Caddy may forward with Host: localhost.
    const proxiedGa4Req = new Request(
      "http://localhost/api/auth/oauth2/callback/google-analytics?code=ga4-code&state=ga4-state",
    );
    const normalizedGa4 =
      await normalizeGenericOAuthCallbackRequest(proxiedGa4Req);
    expect(normalizedGa4.url).toBe(
      "http://localhost/api/auth/callback/google-analytics?code=ga4-code&state=ga4-state",
    );
  });

  it("rewrites POST oauth2 callbacks and preserves form bodies", async () => {
    const req = new Request(
      "https://seotool.im/api/auth/oauth2/callback/google-search-console",
      {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
        },
        body: "code=post-code&state=post-state",
      },
    );

    const normalized = await normalizeGenericOAuthCallbackRequest(req);
    expect(normalized).not.toBe(req);
    expect(normalized.method).toBe("POST");
    expect(normalized.url).toBe(
      "https://seotool.im/api/auth/callback/google-search-console",
    );
    expect(await normalized.text()).toBe("code=post-code&state=post-state");
  });

  it("leaves MCP oauth2 endpoints, regular Google callback, and unknown providers untouched", async () => {
    const untouchedUrls = [
      "https://seotool.im/api/auth/oauth2/authorize?client_id=claude",
      "https://seotool.im/api/auth/oauth2/token",
      "https://seotool.im/api/auth/oauth2/register",
      "https://seotool.im/api/auth/callback/google?code=123&state=456",
      "https://seotool.im/api/auth/callback/google-search-console?code=123&state=456",
      "https://seotool.im/api/auth/oauth2/callback/other-provider?code=123",
      "https://seotool.im/api/auth/oauth2/callback/google-search-console/extra?code=123",
    ];

    for (const url of untouchedUrls) {
      const req = new Request(url);
      const result = await normalizeGenericOAuthCallbackRequest(req);
      expect(result).toBe(req);
    }
  });

  it("configures genericOAuth providers to authorize and exchange tokens with the legacy redirect URI", async () => {
    const { createBaseAuthConfig } = await import("./auth-config");
    const config = createBaseAuthConfig();
    const genericOAuthPlugin = config.plugins.find(
      (plugin) => plugin.id === "generic-oauth",
    );
    expect(genericOAuthPlugin).toBeDefined();
    expect(genericOAuthPlugin?.options.config).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          providerId: GSC_OAUTH_PROVIDER_ID,
          redirectURI:
            "https://seotool.im/api/auth/oauth2/callback/google-search-console",
        }),
        expect.objectContaining({
          providerId: GA4_OAUTH_PROVIDER_ID,
          redirectURI:
            "https://seotool.im/api/auth/oauth2/callback/google-analytics",
        }),
      ]),
    );

    const tokenBodies: URLSearchParams[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const targetUrl =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;

      if (targetUrl.includes(".well-known/openid-configuration")) {
        return new Response(
          JSON.stringify({
            issuer: "https://accounts.google.com",
            authorization_endpoint:
              "https://accounts.google.com/o/oauth2/v2/auth",
            token_endpoint: "https://oauth2.googleapis.com/token",
            userinfo_endpoint:
              "https://openidconnect.googleapis.com/v1/userinfo",
          }),
          {
            status: 200,
            headers: { "content-type": "application/json" },
          },
        );
      }

      if (targetUrl === "https://oauth2.googleapis.com/token") {
        const rawBody =
          typeof init?.body === "string"
            ? init.body
            : init?.body instanceof URLSearchParams
              ? init.body.toString()
              : "";
        tokenBodies.push(new URLSearchParams(rawBody));
        return new Response(
          JSON.stringify({
            access_token: "ya29.test",
            refresh_token: "1//refresh-test",
            token_type: "Bearer",
            expires_in: 3600,
            scope: "openid https://www.googleapis.com/auth/webmasters.readonly",
          }),
          {
            status: 200,
            headers: { "content-type": "application/json" },
          },
        );
      }

      throw new Error(`Unexpected fetch in test: ${targetUrl}`);
    });

    const auth = betterAuth({
      ...config,
      baseURL: "https://seotool.im",
      secret: "0123456789abcdef0123456789abcdef",
    });
    const ctx = await auth.$context;

    const providers = ctx.socialProviders;
    const gscProvider = providers.find((p) => p.id === GSC_OAUTH_PROVIDER_ID);
    const ga4Provider = providers.find((p) => p.id === GA4_OAUTH_PROVIDER_ID);
    expect(gscProvider).toBeDefined();
    expect(ga4Provider).toBeDefined();

    // Normalized legacy callback requests route to Better Auth's callbackOAuth handler
    // instead of returning 404.
    const gscCallbackRes = await auth.handler(
      await normalizeGenericOAuthCallbackRequest(
        new Request(
          "https://seotool.im/api/auth/oauth2/callback/google-search-console?state=missing-state",
        ),
      ),
    );
    expect(gscCallbackRes.status).toBe(302);
    expect(gscCallbackRes.headers.get("location")).toContain(
      "/api/auth/error?error=state_mismatch",
    );

    const ga4CallbackRes = await auth.handler(
      await normalizeGenericOAuthCallbackRequest(
        new Request(
          "https://seotool.im/api/auth/oauth2/callback/google-analytics?state=missing-state",
        ),
      ),
    );
    expect(ga4CallbackRes.status).toBe(302);
    expect(ga4CallbackRes.headers.get("location")).toContain(
      "/api/auth/error?error=state_mismatch",
    );

    // Better Auth 1.7's linkSocialAccount passes /callback/:id, but genericOAuth's
    // configured redirectURI must win so Google sees /oauth2/callback/:id.
    const gscAuthUrl = await gscProvider?.createAuthorizationURL({
      state: "test-state",
      codeVerifier: "test-verifier",
      redirectURI: "https://seotool.im/api/auth/callback/google-search-console",
    });
    expect(gscAuthUrl?.searchParams.get("redirect_uri")).toBe(
      "https://seotool.im/api/auth/oauth2/callback/google-search-console",
    );

    const ga4AuthUrl = await ga4Provider?.createAuthorizationURL({
      state: "test-state",
      codeVerifier: "test-verifier",
      redirectURI: "https://seotool.im/api/auth/callback/google-analytics",
    });
    expect(ga4AuthUrl?.searchParams.get("redirect_uri")).toBe(
      "https://seotool.im/api/auth/oauth2/callback/google-analytics",
    );

    await gscProvider?.validateAuthorizationCode({
      code: "test-code",
      codeVerifier: "test-verifier",
      redirectURI: "https://seotool.im/api/auth/callback/google-search-console",
    });
    expect(tokenBodies[0]?.get("redirect_uri")).toBe(
      "https://seotool.im/api/auth/oauth2/callback/google-search-console",
    );

    await ga4Provider?.validateAuthorizationCode({
      code: "test-code",
      codeVerifier: "test-verifier",
      redirectURI: "https://seotool.im/api/auth/callback/google-analytics",
    });
    expect(tokenBodies[1]?.get("redirect_uri")).toBe(
      "https://seotool.im/api/auth/oauth2/callback/google-analytics",
    );
  });

  it("omits redirectURI when BETTER_AUTH_URL is unset", async () => {
    mockEnv.BETTER_AUTH_URL = undefined;
    const { createBaseAuthConfig } = await import("./auth-config");
    const config = createBaseAuthConfig();
    const genericOAuthPlugin = config.plugins.find(
      (plugin) => plugin.id === "generic-oauth",
    );
    for (const entry of genericOAuthPlugin?.options.config ?? []) {
      expect(entry.redirectURI).toBeUndefined();
    }
  });
});
