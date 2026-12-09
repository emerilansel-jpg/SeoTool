import { createFileRoute } from "@tanstack/react-router";
import { env } from "cloudflare:workers";
import { getAuth, hasHostedAuthConfig } from "@/lib/auth";
import { isHostedAuthMode } from "@/lib/auth-mode";
import { normalizeGenericOAuthCallbackRequest } from "@/lib/generic-oauth-callback";

async function handleAuthRequest(request: Request) {
  if (!isHostedAuthMode(env.AUTH_MODE)) {
    return new Response("Not found", {
      status: 404,
    });
  }

  if (!hasHostedAuthConfig()) {
    return new Response("Missing Better Auth hosted configuration", {
      status: 500,
    });
  }

  try {
    const auth = getAuth();
    const normalizedRequest =
      await normalizeGenericOAuthCallbackRequest(request);
    return await auth.handler(normalizedRequest);
  } catch (error) {
    console.error("Better Auth request failed:", error);
    const message =
      error instanceof Error ? error.message : "Authentication error";
    return new Response(JSON.stringify({ error: message, status: 500 }), {
      status: 500,
      headers: { "content-type": "application/json; charset=utf-8" },
    });
  }
}

export const Route = createFileRoute("/api/auth/$")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        return handleAuthRequest(request);
      },
      POST: async ({ request }: { request: Request }) => {
        return handleAuthRequest(request);
      },
    },
  },
});
