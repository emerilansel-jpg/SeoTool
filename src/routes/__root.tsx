/// <reference types="vite/client" />
import {
  ClientOnly,
  HeadContent,
  Outlet,
  Scripts,
  createRootRoute,
  useRouterState,
} from "@tanstack/react-router";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";
import { TanStackDevtools } from "@tanstack/react-devtools";
import { QueryClientProvider } from "@tanstack/react-query";
import * as React from "react";
import { DefaultCatchBoundary } from "@/client/components/DefaultCatchBoundary";
import { ExportToSheetsModal } from "@/client/components/table/ExportToSheetsModal";
import { themePreferenceInitScript } from "@/client/lib/theme";
import {
  identifyAnalyticsUser,
  resetAnalyticsUser,
  startAnalyticsCapture,
  stopAnalyticsCapture,
} from "@/client/lib/posthog";
import {
  captureRedditAttributionFromLocation,
  getStoredRedditAttribution,
  hasMarkedRedditSignupConversion,
  markRedditSignupConversion,
  unmarkRedditSignupConversion,
} from "@/client/lib/reddit-attribution";
import { NotFound } from "@/client/components/NotFound";
import appCss from "@/client/styles/app.css?url";
import { useSession } from "@/lib/auth-client";
import { isHostedClientAuthMode } from "@/lib/auth-mode";
import { Toaster } from "sonner";
import { queryClient } from "@/client/tanstack-db";
import { getActiveOrganizationId } from "@/lib/auth-session";
import { captureRedditConversionEvent } from "@/serverFunctions/redditConversions";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      {
        title: "SeoTool.im",
      },
      {
        charSet: "utf-8",
      },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1, viewport-fit=cover",
      },
      {
        name: "description",
        content:
          "All-in-one SEO platform with keyword research, rank tracking, site audits, backlinks, AI visibility, and white-label reports.",
      },
      { property: "og:title", content: "SeoTool.im" },
      {
        property: "og:description",
        content:
          "The unified SEO workspace. Live SERP intelligence, technical audits, backlink tracking, and autonomous AI agents.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://seotool.im" },
      {
        property: "og:image",
        content: "https://seotool.im/transparent-logo.png",
      },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "SeoTool.im" },
      {
        name: "twitter:description",
        content:
          "The unified SEO workspace. Live SERP intelligence, technical audits, backlink tracking, and autonomous AI agents.",
      },
      { name: "theme-color", content: "#7624f4" },
      {
        name: "google-site-verification",
        content: "uTnALZZtYvYM999JkYwuGSRft45KfK0bha00iZZ3SvY",
      },
      // Disable browser auto-translate (Google Translate) app-wide. It rewrites
      // text nodes into <font> wrappers, which React then can't remove/insert,
      // crashing render with NotFoundError ("removeChild"/"insertBefore"). The
      // product UI is data-dense (keywords, domains, metrics) and not meaningful
      // to machine-translate; the marketing site is a separate app and unaffected.
      {
        name: "google",
        content: "notranslate",
      },
      {
        name: "apple-mobile-web-app-capable",
        content: "yes",
      },
      {
        name: "apple-mobile-web-app-status-bar-style",
        content: "black-translucent",
      },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      {
        rel: "apple-touch-icon",
        sizes: "180x180",
        href: "/apple-touch-icon.png?v=2",
      },
      {
        rel: "icon",
        type: "image/png",
        sizes: "32x32",
        href: "/favicon-32x32.png?v=2",
      },
      {
        rel: "icon",
        type: "image/png",
        sizes: "16x16",
        href: "/favicon-16x16.png?v=2",
      },
      { rel: "icon", type: "image/x-icon", href: "/favicon.ico?v=2" },
      { rel: "manifest", href: "/site.webmanifest?v=2" },
    ],
    scripts: [],
  }),
  component: AppLayout,
  errorComponent: DefaultCatchBoundary,
  notFoundComponent: () => <NotFound />,
  shellComponent: RootDocument,
});

function AppLayout() {
  return <Outlet />;
}

function PostHogBootstrap() {
  const isHostedMode = isHostedClientAuthMode();
  const { data: session, isPending: isSessionPending } = useSession();
  const userId = session?.user?.id ?? null;
  const optedOut = session?.user?.analyticsOptedOut === true;
  const organizationId = getActiveOrganizationId(session);
  const previousUserIdRef = React.useRef<string | null>(null);
  const redditSignupInFlightRef = React.useRef(false);

  React.useEffect(() => {
    captureRedditAttributionFromLocation();
  }, []);

  React.useEffect(() => {
    if (!isHostedMode || isSessionPending) {
      return;
    }

    if (userId && !optedOut) {
      startAnalyticsCapture();
      identifyAnalyticsUser({ userId, organizationId });
      previousUserIdRef.current = userId;
    } else if (userId && optedOut) {
      stopAnalyticsCapture();
    } else if (previousUserIdRef.current) {
      previousUserIdRef.current = null;
      resetAnalyticsUser();
    }
  }, [isHostedMode, isSessionPending, optedOut, organizationId, userId]);

  React.useEffect(() => {
    if (!isHostedMode || isSessionPending || !userId) return;
    if (hasMarkedRedditSignupConversion(userId)) return;

    const attribution = getStoredRedditAttribution();
    if (!attribution) return;
    if (redditSignupInFlightRef.current) return;

    redditSignupInFlightRef.current = true;
    void captureRedditConversionEvent({
      data: { attribution, eventType: "SIGN_UP" },
    })
      .then((result) => {
        if (result.status === "sent" || result.status === "already_sent") {
          markRedditSignupConversion(userId);
        }
      })
      .catch(() => {
        // The server deduplicates this event; allow a future session to retry.
        unmarkRedditSignupConversion();
      })
      .finally(() => {
        redditSignupInFlightRef.current = false;
      });
  }, [isHostedMode, isSessionPending, userId]);

  return null;
}

const SSR_PUBLIC_LEGAL_PATHS = new Set([
  "/privacy",
  "/terms-and-conditions",
  "/refund-policy",
]);

function RootDocument({ children }: { children: React.ReactNode }) {
  const showDevtools =
    import.meta.env.DEV && import.meta.env.VITE_SHOW_DEVTOOLS !== "false";
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });
  const normalizedPathname =
    pathname.length > 1 && pathname.endsWith("/")
      ? pathname.slice(0, -1)
      : pathname;
  const renderContentOnServer = SSR_PUBLIC_LEGAL_PATHS.has(normalizedPathname);

  const clientEffects = (
    <ClientOnly>
      <PostHogBootstrap />
      <ExportToSheetsModal />
      <Toaster position="bottom-right" mobileOffset={{ bottom: 100 }} />
      {showDevtools ? (
        <TanStackDevtools
          config={{ position: "bottom-right" }}
          eventBusConfig={{ connectToServerBus: true }}
          plugins={[
            {
              name: "TanStack Router",
              render: <TanStackRouterDevtoolsPanel />,
              defaultOpen: true,
            },
          ]}
        />
      ) : null}
    </ClientOnly>
  );

  const appTree = (
    <QueryClientProvider client={queryClient}>
      {renderContentOnServer ? (
        <>
          {children}
          {clientEffects}
        </>
      ) : (
        <>
          <PostHogBootstrap />
          {children}
          <ExportToSheetsModal />
          <Toaster position="bottom-right" mobileOffset={{ bottom: 100 }} />
          {showDevtools ? (
            <TanStackDevtools
              config={{ position: "bottom-right" }}
              eventBusConfig={{ connectToServerBus: true }}
              plugins={[
                {
                  name: "TanStack Router",
                  render: <TanStackRouterDevtoolsPanel />,
                  defaultOpen: true,
                },
              ]}
            />
          ) : null}
        </>
      )}
    </QueryClientProvider>
  );

  return (
    <html lang="en-US" suppressHydrationWarning translate="no">
      <head>
        <script
          dangerouslySetInnerHTML={{ __html: themePreferenceInitScript }}
        />
        <HeadContent />
      </head>
      <body>
        {renderContentOnServer ? appTree : <ClientOnly>{appTree}</ClientOnly>}
        <Scripts />
      </body>
    </html>
  );
}
