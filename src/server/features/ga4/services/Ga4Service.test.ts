import { beforeEach, describe, expect, it, vi } from "vitest";
import { GA4_EDIT_SCOPE } from "@/shared/ga4";

const mocks = vi.hoisted(() => {
  class Ga4ApiError extends Error {
    constructor(
      public readonly status: number,
      message: string,
      public readonly body?: string,
    ) {
      super(message);
      this.name = "Ga4ApiError";
    }
  }

  class Ga4TokenError extends Error {
    constructor(message = "token unavailable") {
      super(message);
      this.name = "Ga4TokenError";
    }
  }

  const state: {
    selectRows: Array<{ id: string; accountId: string; scope: string | null }>;
  } = {
    selectRows: [],
  };

  const listAccountSummaries = vi.fn<
    () => Promise<{
      accounts: Array<{ accountId: string; displayName: string }>;
      properties: Array<{
        property: string;
        displayName: string;
        accountId: string;
      }>;
    }>
  >();
  const createProperty = vi.fn();
  const createWebDataStream = vi.fn();
  const provisionAccountTicket = vi.fn();
  const getUserInfoEmail = vi.fn();

  const dbSelect = vi.fn(() => ({
    from: vi.fn(() => ({
      where: vi.fn(() => {
        const rows = state.selectRows;
        return Object.assign(Promise.resolve(rows), {
          limit: vi.fn().mockResolvedValue(rows),
        });
      }),
    })),
  }));

  return {
    state,
    dbSelect,
    dbDelete: vi.fn(() => ({ where: vi.fn() })),
    listAccountSummaries,
    createProperty,
    createWebDataStream,
    provisionAccountTicket,
    getUserInfoEmail,
    upsert: vi.fn(),
    getByProjectId: vi.fn(),
    deleteByProjectId: vi.fn(),
    existsForConnectorAccount: vi.fn(),
    Ga4ApiError,
    Ga4TokenError,
    isGa4InsufficientScopeError: (err: unknown) =>
      err instanceof Ga4ApiError &&
      err.status === 403 &&
      /ACCESS_TOKEN_SCOPE_INSUFFICIENT/.test(err.body ?? ""),
  };
});

vi.mock("cloudflare:workers", () => ({ env: {} }));
vi.mock("@/db", () => ({
  db: { select: mocks.dbSelect, delete: mocks.dbDelete },
}));
vi.mock("@/server/lib/ga4Client", () => ({
  createGa4Client: () => ({
    listAccountSummaries: mocks.listAccountSummaries,
    listProperties: async () => (await mocks.listAccountSummaries()).properties,
    createProperty: mocks.createProperty,
    createWebDataStream: mocks.createWebDataStream,
    provisionAccountTicket: mocks.provisionAccountTicket,
    getUserInfoEmail: mocks.getUserInfoEmail,
    runReport: vi.fn(),
  }),
  Ga4ApiError: mocks.Ga4ApiError,
  Ga4TokenError: mocks.Ga4TokenError,
  isGa4InsufficientScopeError: mocks.isGa4InsufficientScopeError,
}));
vi.mock("@/server/features/ga4/repositories/Ga4ConnectionRepository", () => ({
  Ga4ConnectionRepository: {
    upsert: mocks.upsert,
    getByProjectId: mocks.getByProjectId,
    deleteByProjectId: mocks.deleteByProjectId,
    existsForConnectorAccount: mocks.existsForConnectorAccount,
  },
}));

import { Ga4Service } from "./Ga4Service";

describe("Ga4Service.createPropertyAndConnect", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.state.selectRows = [];
    mocks.getUserInfoEmail.mockResolvedValue("owner@example.com");
    mocks.upsert.mockResolvedValue({ id: "conn-1" });
  });

  it("requests incremental analytics.edit scope when stored grant only has analytics.readonly", async () => {
    mocks.state.selectRows = [
      {
        id: "acc-row-1",
        accountId: "google-sub-1",
        scope: "openid,https://www.googleapis.com/auth/analytics.readonly",
      },
    ];

    const result = await Ga4Service.createPropertyAndConnect({
      projectId: "proj-1",
      organizationId: "org-1",
      userId: "user-1",
      propertyName: "Quimbleshaw",
      websiteUrl: "https://thequimbleshaw.com",
      timeZone: "Asia/Jakarta",
      currencyCode: "IDR",
      returnOrigin: "https://seotool.im",
    });

    expect(result).toEqual({ status: "scope_required" });
    expect(mocks.createProperty).not.toHaveBeenCalled();
  });

  it("provisions an Analytics account ToS ticket when user has no GA accounts", async () => {
    mocks.state.selectRows = [
      {
        id: "acc-row-1",
        accountId: "google-sub-1",
        scope: `openid,${GA4_EDIT_SCOPE}`,
      },
    ];
    mocks.listAccountSummaries.mockResolvedValue({
      accounts: [],
      properties: [],
    });
    mocks.provisionAccountTicket.mockResolvedValue({
      accountTicketId: "ticket-abc",
    });

    const result = await Ga4Service.createPropertyAndConnect({
      projectId: "proj-1",
      organizationId: "org-1",
      userId: "user-1",
      accountDisplayName: "Quimbleshaw",
      regionCode: "id",
      propertyName: "Quimbleshaw",
      websiteUrl: "https://thequimbleshaw.com",
      timeZone: "Asia/Jakarta",
      currencyCode: "IDR",
      returnOrigin: "https://seotool.im",
    });

    expect(mocks.provisionAccountTicket).toHaveBeenCalledWith({
      displayName: "Quimbleshaw",
      regionCode: "ID",
      redirectUri: "https://seotool.im/api/ga4/provision/callback",
    });
    expect(result).toEqual({
      status: "tos_required",
      tosUrl:
        "https://analytics.google.com/analytics/web/?provisioningSignup=false#/termsofservice/ticket-abc",
    });
  });

  it("throws validation error if returning from ToS without creating an account", async () => {
    mocks.state.selectRows = [
      {
        id: "acc-row-1",
        accountId: "google-sub-1",
        scope: `openid,${GA4_EDIT_SCOPE}`,
      },
    ];
    mocks.listAccountSummaries.mockResolvedValue({
      accounts: [{ accountId: "accounts/111", displayName: "Existing" }],
      properties: [],
    });

    await expect(
      Ga4Service.createPropertyAndConnect({
        projectId: "proj-1",
        organizationId: "org-1",
        userId: "user-1",
        existingAccountIds: ["accounts/111"],
        afterTosRedirect: true,
        propertyName: "Quimbleshaw",
        websiteUrl: "https://thequimbleshaw.com",
        timeZone: "Asia/Jakarta",
        currencyCode: "IDR",
        returnOrigin: "https://seotool.im",
      }),
    ).rejects.toThrow("Google Analytics account creation was not completed");
    expect(mocks.provisionAccountTicket).not.toHaveBeenCalled();
  });

  it("creates property + web data stream and binds connection when a GA account exists", async () => {
    mocks.state.selectRows = [
      {
        id: "acc-row-1",
        accountId: "google-sub-1",
        scope: `openid,https://www.googleapis.com/auth/analytics.readonly,${GA4_EDIT_SCOPE}`,
      },
    ];
    mocks.listAccountSummaries.mockResolvedValue({
      accounts: [{ accountId: "accounts/222", displayName: "Main Account" }],
      properties: [],
    });
    mocks.createProperty.mockResolvedValue({
      name: "properties/987654",
      displayName: "Quimbleshaw",
    });
    mocks.createWebDataStream.mockResolvedValue({
      name: "properties/987654/dataStreams/1",
      displayName: "Quimbleshaw",
      measurementId: "G-TEST999",
      defaultUri: "https://thequimbleshaw.com",
    });

    const result = await Ga4Service.createPropertyAndConnect({
      projectId: "proj-1",
      organizationId: "org-1",
      userId: "user-1",
      propertyName: "Quimbleshaw",
      websiteUrl: "https://thequimbleshaw.com",
      timeZone: "Asia/Jakarta",
      currencyCode: "IDR",
      returnOrigin: "https://seotool.im",
    });

    expect(mocks.createProperty).toHaveBeenCalledWith({
      parent: "accounts/222",
      displayName: "Quimbleshaw",
      timeZone: "Asia/Jakarta",
      currencyCode: "IDR",
    });
    expect(mocks.createWebDataStream).toHaveBeenCalledWith({
      propertyId: "properties/987654",
      displayName: "Quimbleshaw",
      defaultUri: "https://thequimbleshaw.com",
    });
    expect(mocks.upsert).toHaveBeenCalledWith({
      projectId: "proj-1",
      organizationId: "org-1",
      propertyId: "properties/987654",
      propertyName: "Quimbleshaw",
      connectedByUserId: "user-1",
      ga4AccountId: "google-sub-1",
      connectedAccountEmail: "owner@example.com",
    });
    expect(result).toEqual({
      status: "connected",
      propertyId: "properties/987654",
      propertyName: "Quimbleshaw",
      measurementId: "G-TEST999",
      defaultUri: "https://thequimbleshaw.com",
    });
  });

  it("returns scope_required if Google rejects token with ACCESS_TOKEN_SCOPE_INSUFFICIENT", async () => {
    mocks.state.selectRows = [
      {
        id: "acc-row-1",
        accountId: "google-sub-1",
        scope: `openid,${GA4_EDIT_SCOPE}`,
      },
    ];
    mocks.listAccountSummaries.mockResolvedValue({
      accounts: [{ accountId: "accounts/222", displayName: "Main" }],
      properties: [],
    });
    mocks.createProperty.mockRejectedValue(
      new mocks.Ga4ApiError(
        403,
        "scope error",
        '{"error":{"details":[{"reason":"ACCESS_TOKEN_SCOPE_INSUFFICIENT"}]}}',
      ),
    );

    const result = await Ga4Service.createPropertyAndConnect({
      projectId: "proj-1",
      organizationId: "org-1",
      userId: "user-1",
      propertyName: "Quimbleshaw",
      websiteUrl: "https://thequimbleshaw.com",
      timeZone: "Asia/Jakarta",
      currencyCode: "IDR",
      returnOrigin: "https://seotool.im",
    });

    expect(result).toEqual({ status: "scope_required" });
  });
});
