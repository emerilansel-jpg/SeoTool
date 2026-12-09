import { getAuth } from "@/lib/auth";
import { findBetterAuthAccountId } from "@/server/lib/better-auth-account";
import { GA4_OAUTH_PROVIDER_ID } from "@/shared/ga4";
import { z } from "zod";

const GA4_DATA_API_BASE = "https://analyticsdata.googleapis.com/v1beta";
const GA4_ADMIN_API_BASE = "https://analyticsadmin.googleapis.com/v1beta";
const GOOGLE_USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";

/** A GA4 REST call returned a non-2xx status. `status` drives user-facing messaging. */
export class Ga4ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly body?: string,
  ) {
    super(message);
    this.name = "Ga4ApiError";
  }
}

/** No fresh access token could be minted — the user revoked the grant, or the
 *  refresh token expired (e.g. weekly in Google's OAuth "Testing" mode). */
export class Ga4TokenError extends Error {
  constructor(
    message: string,
    public readonly cause?: unknown,
  ) {
    super(message);
    this.name = "Ga4TokenError";
  }
}

export type Ga4Property = {
  /** Resource name, e.g. "properties/123456789". */
  property: string;
  displayName: string;
  /** Parent Google Analytics account id ("accounts/123"). */
  accountId: string;
};

export type Ga4AccountSummary = {
  /** Resource name, e.g. "accounts/123456789". */
  accountId: string;
  displayName: string;
};

export type Ga4CreatedProperty = {
  name: string;
  displayName: string;
};

export type Ga4CreatedDataStream = {
  name: string;
  displayName: string;
  measurementId: string | null;
  defaultUri: string | null;
};

// Subset of the Admin API `accountSummaries` response we consume. Google sends
// `account` as a resource-name string ("accounts/123"), not an Account object.
// Keep the response validation at the HTTP boundary so a wire-shape drift fails
// visibly instead of silently discarding every property.
const accountSummariesResponseSchema = z.object({
  accountSummaries: z
    .array(
      z.object({
        account: z.string().optional(),
        displayName: z.string().optional(),
        propertySummaries: z
          .array(
            z.object({
              property: z.string().optional(),
              displayName: z.string().optional(),
            }),
          )
          .optional(),
      }),
    )
    .optional(),
  nextPageToken: z.string().optional(),
});

const createdPropertyResponseSchema = z.object({
  name: z.string().min(1),
  displayName: z.string().optional(),
});

const createdDataStreamResponseSchema = z.object({
  name: z.string().min(1),
  displayName: z.string().optional(),
  webStreamData: z
    .object({
      measurementId: z.string().optional(),
      defaultUri: z.string().optional(),
    })
    .optional(),
});

const provisionAccountTicketResponseSchema = z.object({
  accountTicketId: z.string().min(1),
});

/** GA4 Data API `runReport` request body. Keep permissive — filters and order
 *  clauses are passed through unchanged. */
export type Ga4ReportRequest = {
  dateRanges: Array<{ startDate: string; endDate: string }>;
  dimensions?: Array<{ name: string }>;
  metrics?: Array<{ name: string }>;
  dimensionFilter?: unknown;
  orderBys?: unknown[];
  limit?: number;
  offset?: number;
  metricAggregations?: string[];
  keepEmptyRows?: boolean;
};

export type Ga4ReportRow = {
  dimensionValues?: Array<{ value?: string }>;
  metricValues?: Array<{ value?: string }>;
};

export type Ga4ReportTotals = {
  dimensionValues?: Array<{ value?: string }>;
  metricValues?: Array<{ value?: string }>;
};

export type Ga4ReportResponse = {
  dimensionHeaders?: Array<{ name?: string }>;
  metricHeaders?: Array<{ name?: string; type?: string }>;
  rows?: Ga4ReportRow[];
  /** One entry per metricAggregation requested, aligned to that aggregation. */
  totals?: Ga4ReportTotals[];
  rowCount?: number;
  metadata?: {
    currencyCode?: string;
    timezone?: string;
    dataLossFromOtherRow?: boolean;
  };
};

export function isGa4InsufficientScopeError(error: unknown): boolean {
  return (
    error instanceof Ga4ApiError &&
    error.status === 403 &&
    /ACCESS_TOKEN_SCOPE_INSUFFICIENT|insufficient authentication scopes/i.test(
      error.body ?? "",
    )
  );
}

function messageForStatus(status: number, body: string): string {
  if (
    status === 403 &&
    /ACCESS_TOKEN_SCOPE_INSUFFICIENT|insufficient authentication scopes/i.test(
      body,
    )
  ) {
    return "Google Analytics write permission is required to create a property.";
  }
  if (status === 401 || status === 403) {
    return "Google Analytics denied access to this property (no permission, or the connection was revoked).";
  }
  if (status === 404) {
    return "Google Analytics property not found. It may have been deleted.";
  }
  if (status === 429) {
    return "Google Analytics rate limit reached. Retry shortly.";
  }
  return `Google Analytics API error (${status}): ${body.slice(0, 300)}`;
}

/** Free Google Analytics Data API client. Like GSC it is first-party data with
 *  no per-call cost and is NOT metered. Access tokens are minted (and
 *  auto-refreshed) by Better Auth from the connector's stored google-analytics
 *  grant. */
export function createGa4Client(opts: {
  userId: string;
  ga4AccountId?: string;
}) {
  async function getToken(): Promise<string> {
    let result: { accessToken?: string } | undefined;
    try {
      // Headerless call: getAccessToken trusts body.userId when no request
      // session is present, and auto-refreshes via the genericOAuth provider.
      const accountId = await findBetterAuthAccountId({
        userId: opts.userId,
        providerId: GA4_OAUTH_PROVIDER_ID,
        providerAccountId: opts.ga4AccountId,
      });
      if (!accountId) {
        throw new Ga4TokenError("Google Analytics grant not found.");
      }
      result = await getAuth().api.getAccessToken({
        body: { accountId, userId: opts.userId },
      });
    } catch (error) {
      throw new Ga4TokenError(
        "Could not mint a Google Analytics access token (grant revoked or expired).",
        error,
      );
    }
    if (!result?.accessToken) {
      throw new Ga4TokenError(
        "Google Analytics returned no access token (grant revoked or expired).",
      );
    }
    return result.accessToken;
  }

  async function request<T>(
    url: string,
    init?: { method?: string; body?: unknown },
  ): Promise<T> {
    const token = await getToken();
    const hasBody = init?.body !== undefined;
    const response = await fetch(url, {
      method: init?.method ?? "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        ...(hasBody ? { "Content-Type": "application/json" } : {}),
      },
      body: hasBody ? JSON.stringify(init?.body) : undefined,
    });
    if (!response.ok) {
      const body = await response.text().catch(() => "");
      throw new Ga4ApiError(
        response.status,
        messageForStatus(response.status, body),
        body,
      );
    }
    return (await response.json()) as T;
  }

  async function listAccountSummaries(): Promise<{
    accounts: Ga4AccountSummary[];
    properties: Ga4Property[];
  }> {
    const accountMap = new Map<string, Ga4AccountSummary>();
    const properties: Ga4Property[] = [];
    let pageToken: string | undefined;

    do {
      const url = new URL(`${GA4_ADMIN_API_BASE}/accountSummaries`);
      url.searchParams.set("pageSize", "200");
      if (pageToken) url.searchParams.set("pageToken", pageToken);

      const data = accountSummariesResponseSchema.parse(
        await request<unknown>(url.toString()),
      );
      for (const summary of data.accountSummaries ?? []) {
        const accountId = summary.account;
        if (!accountId) continue;
        if (!accountMap.has(accountId)) {
          accountMap.set(accountId, {
            accountId,
            displayName: summary.displayName || accountId,
          });
        }
        for (const prop of summary.propertySummaries ?? []) {
          if (!prop.property) continue;
          properties.push({
            property: prop.property,
            displayName: prop.displayName ?? prop.property,
            accountId,
          });
        }
      }

      pageToken = data.nextPageToken?.trim() || undefined;
    } while (pageToken);

    return {
      accounts: Array.from(accountMap.values()),
      properties,
    };
  }

  return {
    async getUserInfoEmail(): Promise<string | null> {
      const data = await request<{ email?: unknown }>(GOOGLE_USERINFO_URL);
      return typeof data.email === "string" ? data.email : null;
    },

    /** Admin API `accountSummaries.list` — returns both accessible GA
     *  accounts (even when they have zero properties) and flattened GA4 properties. */
    listAccountSummaries,

    /** Admin API `accountSummaries.list` — every GA4 property the grant can
     *  see, flattened to a selectable list. Each property is a
     *  "properties/NNN" resource name used verbatim by runReport. */
    async listProperties(): Promise<Ga4Property[]> {
      const result = await listAccountSummaries();
      return result.properties;
    },

    /** Admin API `properties.create` — creates a standard GA4 property under
     *  an existing Google Analytics account (`accounts/{id}`). */
    async createProperty(input: {
      parent: string;
      displayName: string;
      timeZone: string;
      currencyCode: string;
    }): Promise<Ga4CreatedProperty> {
      const data = createdPropertyResponseSchema.parse(
        await request<unknown>(`${GA4_ADMIN_API_BASE}/properties`, {
          method: "POST",
          body: {
            parent: input.parent,
            displayName: input.displayName,
            timeZone: input.timeZone,
            currencyCode: input.currencyCode,
          },
        }),
      );
      return {
        name: data.name,
        displayName: data.displayName ?? input.displayName,
      };
    },

    /** Admin API `properties.dataStreams.create` — adds a Web Data Stream to a
     *  GA4 property and returns the generated `G-...` Measurement ID. */
    async createWebDataStream(input: {
      propertyId: string;
      displayName: string;
      defaultUri: string;
    }): Promise<Ga4CreatedDataStream> {
      const data = createdDataStreamResponseSchema.parse(
        await request<unknown>(
          `${GA4_ADMIN_API_BASE}/${input.propertyId}/dataStreams`,
          {
            method: "POST",
            body: {
              type: "WEB_DATA_STREAM",
              displayName: input.displayName,
              webStreamData: {
                defaultUri: input.defaultUri,
              },
            },
          },
        ),
      );
      return {
        name: data.name,
        displayName: data.displayName ?? input.displayName,
        measurementId: data.webStreamData?.measurementId ?? null,
        defaultUri: data.webStreamData?.defaultUri ?? input.defaultUri,
      };
    },

    /** Admin API `accounts.provisionAccountTicket` — starts Google Analytics ToS
     *  acceptance for users who do not yet have a Google Analytics Account. */
    async provisionAccountTicket(input: {
      displayName: string;
      regionCode: string;
      redirectUri: string;
    }): Promise<{ accountTicketId: string }> {
      return provisionAccountTicketResponseSchema.parse(
        await request<unknown>(
          `${GA4_ADMIN_API_BASE}/accounts:provisionAccountTicket`,
          {
            method: "POST",
            body: {
              account: {
                displayName: input.displayName,
                regionCode: input.regionCode,
              },
              redirectUri: input.redirectUri,
            },
          },
        ),
      );
    },

    /** Data API `properties/{property}:runReport`. `property` is the verbatim
     *  "properties/NNN" resource name. */
    async runReport(
      property: string,
      body: Ga4ReportRequest,
    ): Promise<Ga4ReportResponse> {
      return request<Ga4ReportResponse>(
        `${GA4_DATA_API_BASE}/${property}:runReport`,
        { method: "POST", body },
      );
    },
  };
}
