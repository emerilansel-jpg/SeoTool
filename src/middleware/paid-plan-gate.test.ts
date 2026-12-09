// oxlint-disable typescript-eslint(no-unsafe-type-assertion)
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/server/billing/subscription", () => ({
  customerHasPaidPlan: vi.fn(async () => false),
}));

vi.mock("@/server/lib/runtime-env", () => ({
  isHostedServerAuthMode: vi.fn(async () => true),
  getOptionalEnvValue: vi.fn(async () => undefined),
}));

vi.mock("@/server/lib/platform-admin", () => ({
  isPlatformAdmin: vi.fn(async () => false),
}));

import { paidPlanGateMiddleware } from "./paid-plan-gate";

type MiddlewareHandler = (opts: {
  context?: Record<string, unknown>;
  serverFnMeta?: { id: string; name: string; filename: string };
  next: (ctx?: { context?: Record<string, unknown> }) => Promise<unknown>;
}) => Promise<unknown>;

const handler = (
  paidPlanGateMiddleware as unknown as {
    options: { server: MiddlewareHandler };
  }
).options.server;

const cmsMeta = {
  id: "fn-1",
  name: "getPublishedPage",
  filename: "src/serverFunctions/cms-public.ts",
};

const toolMeta = {
  id: "fn-2",
  name: "runAudit",
  filename: "src/serverFunctions/audit.ts",
};

const membershipMeta = {
  id: "fn-3",
  name: "createMembershipCheckout",
  filename: "src/serverFunctions/membership.ts",
};

const projectsMeta = {
  id: "fn-4",
  name: "setProjectDomain",
  filename: "src/serverFunctions/projects.ts",
};

const anonymousContext = {};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("paidPlanGateMiddleware hosted mode", () => {
  it("lets anonymous callers read public CMS functions (legal/blog pages)", async () => {
    const next = vi.fn(async () => ({ ok: true }));

    const result = await handler({
      context: anonymousContext,
      serverFnMeta: cmsMeta,
      next,
    });

    expect(result).toEqual({ ok: true });
  });

  it("still blocks anonymous callers on gated tool functions", async () => {
    const next = vi.fn(async () => ({ ok: true }));

    await expect(
      handler({ context: anonymousContext, serverFnMeta: toolMeta, next }),
    ).rejects.toMatchObject({ code: "PAYMENT_REQUIRED" });
    expect(next).not.toHaveBeenCalled();
  });

  it("keeps the All Access membership funnel reachable before payment", async () => {
    const next = vi.fn(async () => ({ ok: true }));

    const result = await handler({
      context: anonymousContext,
      serverFnMeta: membershipMeta,
      next,
    });

    expect(result).toEqual({ ok: true });
    expect(next).toHaveBeenCalledOnce();
  });

  it("keeps project setup functions reachable for free-tier users", async () => {
    const next = vi.fn(async () => ({ ok: true }));

    const result = await handler({
      context: anonymousContext,
      serverFnMeta: projectsMeta,
      next,
    });

    expect(result).toEqual({ ok: true });
    expect(next).toHaveBeenCalledOnce();
  });

  it("keeps GSC and GA4 connection setup functions reachable for free-tier users", async () => {
    const integrationCalls = [
      {
        id: "gsc-status",
        name: "getGscGrantStatus",
        filename: "src/serverFunctions/gsc.ts",
      },
      {
        id: "gsc-conn",
        name: "getGscConnection",
        filename: "src/serverFunctions/gsc.ts",
      },
      {
        id: "gsc-sites",
        name: "listGscSites",
        filename: "src/serverFunctions/gsc.ts",
      },
      {
        id: "gsc-set",
        name: "setGscSite",
        filename: "src/serverFunctions/gsc.ts",
      },
      {
        id: "gsc-disc",
        name: "disconnectGsc",
        filename: "src/serverFunctions/gsc.ts",
      },
      {
        id: "ga4-conn",
        name: "getGa4Connection",
        filename: "src/serverFunctions/ga4.ts",
      },
      {
        id: "ga4-props",
        name: "listGa4Properties",
        filename: "src/serverFunctions/ga4.ts",
      },
      {
        id: "ga4-set",
        name: "setGa4Property",
        filename: "src/serverFunctions/ga4.ts",
      },
      {
        id: "ga4-disc",
        name: "disconnectGa4",
        filename: "src/serverFunctions/ga4.ts",
      },
    ];

    for (const meta of integrationCalls) {
      const next = vi.fn(async () => ({ ok: true }));
      const result = await handler({
        context: anonymousContext,
        serverFnMeta: meta,
        next,
      });
      expect(result).toEqual({ ok: true });
      expect(next).toHaveBeenCalledOnce();
    }
  });

  it("still gates GSC and GA4 analytics report functions behind a paid plan", async () => {
    const reportCalls = [
      {
        id: "gsc-report",
        name: "getSearchPerformanceReport",
        filename: "src/serverFunctions/searchPerformance.ts",
      },
      {
        id: "ga4-report",
        name: "getGa4Report",
        filename: "src/serverFunctions/ga4Report.ts",
      },
    ];

    for (const meta of reportCalls) {
      const next = vi.fn(async () => ({ ok: true }));
      await expect(
        handler({ context: anonymousContext, serverFnMeta: meta, next }),
      ).rejects.toMatchObject({ code: "PAYMENT_REQUIRED" });
      expect(next).not.toHaveBeenCalled();
    }
  });
});
