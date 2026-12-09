import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getAccessToken: vi.fn(),
  fetch: vi.fn<typeof fetch>(),
}));

vi.mock("@/lib/auth", () => ({
  getAuth: () => ({ api: { getAccessToken: mocks.getAccessToken } }),
}));

vi.mock("@/server/lib/better-auth-account", () => ({
  findBetterAuthAccountId: vi.fn(
    async (input: { providerAccountId?: string }) =>
      input.providerAccountId ?? "account-legacy",
  ),
}));

function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, { status });
}

describe("ga4Client", () => {
  beforeEach(() => {
    mocks.getAccessToken.mockReset();
    mocks.getAccessToken.mockResolvedValue({ accessToken: "tok_123" });
    mocks.fetch.mockReset();
    vi.stubGlobal("fetch", mocks.fetch);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("maps Google's string account resource to selectable GA4 properties", async () => {
    mocks.fetch.mockResolvedValue(
      jsonResponse({
        accountSummaries: [
          {
            name: "accountSummaries/123",
            account: "accounts/123",
            displayName: "Example account",
            propertySummaries: [
              {
                property: "properties/456",
                displayName: "Example property",
              },
            ],
          },
        ],
      }),
    );

    const { createGa4Client } = await import("./ga4Client");
    const properties = await createGa4Client({
      userId: "u1",
      ga4AccountId: "google-sub-a",
    }).listProperties();

    expect(properties).toEqual([
      {
        property: "properties/456",
        displayName: "Example property",
        accountId: "accounts/123",
      },
    ]);
    expect(mocks.getAccessToken).toHaveBeenCalledWith({
      body: {
        accountId: "google-sub-a",
        userId: "u1",
      },
    });
    expect(mocks.fetch.mock.calls[0]?.[0]).toBe(
      "https://analyticsadmin.googleapis.com/v1beta/accountSummaries?pageSize=200",
    );
  });

  it("loads every account-summary page", async () => {
    mocks.fetch
      .mockResolvedValueOnce(
        jsonResponse({
          accountSummaries: [
            {
              account: "accounts/1",
              propertySummaries: [{ property: "properties/1" }],
            },
          ],
          nextPageToken: "next page",
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          accountSummaries: [
            {
              account: "accounts/2",
              propertySummaries: [
                { property: "properties/2", displayName: "Second" },
              ],
            },
          ],
        }),
      );

    const { createGa4Client } = await import("./ga4Client");
    const properties = await createGa4Client({ userId: "u1" }).listProperties();

    expect(properties).toEqual([
      {
        property: "properties/1",
        displayName: "properties/1",
        accountId: "accounts/1",
      },
      {
        property: "properties/2",
        displayName: "Second",
        accountId: "accounts/2",
      },
    ]);
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
    expect(mocks.fetch.mock.calls[1]?.[0]).toBe(
      "https://analyticsadmin.googleapis.com/v1beta/accountSummaries?pageSize=200&pageToken=next+page",
    );
  });

  it("lists GA accounts even when propertySummaries are empty", async () => {
    mocks.fetch.mockResolvedValue(
      jsonResponse({
        accountSummaries: [
          {
            name: "accountSummaries/999",
            account: "accounts/999",
            displayName: "Empty GA Account",
            propertySummaries: [],
          },
        ],
      }),
    );

    const { createGa4Client } = await import("./ga4Client");
    const summaries = await createGa4Client({
      userId: "u1",
    }).listAccountSummaries();

    expect(summaries).toEqual({
      accounts: [
        { accountId: "accounts/999", displayName: "Empty GA Account" },
      ],
      properties: [],
    });
  });

  it("creates a GA4 property, web data stream, and account provisioning ticket", async () => {
    mocks.fetch
      .mockResolvedValueOnce(
        jsonResponse({
          name: "properties/555666",
          displayName: "Quimbleshaw",
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          name: "properties/555666/dataStreams/777",
          displayName: "Quimbleshaw",
          webStreamData: {
            measurementId: "G-ABC1234567",
            defaultUri: "https://thequimbleshaw.com",
          },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          accountTicketId: "ticket-xyz-99",
        }),
      );

    const { createGa4Client } = await import("./ga4Client");
    const client = createGa4Client({
      userId: "u1",
      ga4AccountId: "google-sub",
    });

    const prop = await client.createProperty({
      parent: "accounts/123",
      displayName: "Quimbleshaw",
      timeZone: "Asia/Jakarta",
      currencyCode: "IDR",
    });
    expect(prop).toEqual({
      name: "properties/555666",
      displayName: "Quimbleshaw",
    });
    expect(mocks.fetch.mock.calls[0]?.[0]).toBe(
      "https://analyticsadmin.googleapis.com/v1beta/properties",
    );

    const stream = await client.createWebDataStream({
      propertyId: "properties/555666",
      displayName: "Quimbleshaw",
      defaultUri: "https://thequimbleshaw.com",
    });
    expect(stream).toEqual({
      name: "properties/555666/dataStreams/777",
      displayName: "Quimbleshaw",
      measurementId: "G-ABC1234567",
      defaultUri: "https://thequimbleshaw.com",
    });
    expect(mocks.fetch.mock.calls[1]?.[0]).toBe(
      "https://analyticsadmin.googleapis.com/v1beta/properties/555666/dataStreams",
    );

    const ticket = await client.provisionAccountTicket({
      displayName: "Quimbleshaw",
      regionCode: "ID",
      redirectUri: "https://seotool.im/api/ga4/provision/callback",
    });
    expect(ticket).toEqual({ accountTicketId: "ticket-xyz-99" });
    expect(mocks.fetch.mock.calls[2]?.[0]).toBe(
      "https://analyticsadmin.googleapis.com/v1beta/accounts:provisionAccountTicket",
    );
  });

  it("detects insufficient scope errors on 403 responses", async () => {
    mocks.fetch.mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: 403,
            status: "PERMISSION_DENIED",
            details: [{ reason: "ACCESS_TOKEN_SCOPE_INSUFFICIENT" }],
          },
        }),
        { status: 403 },
      ),
    );

    const { createGa4Client, isGa4InsufficientScopeError } =
      await import("./ga4Client");

    let caught: unknown;
    try {
      await createGa4Client({ userId: "u1" }).createProperty({
        parent: "accounts/123",
        displayName: "Test",
        timeZone: "UTC",
        currencyCode: "USD",
      });
    } catch (error) {
      caught = error;
    }
    expect(isGa4InsufficientScopeError(caught)).toBe(true);
  });
});
