import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { account } from "@/db/schema";
import {
  GA4_OAUTH_PROVIDER_ID,
  GA4_PROVISION_CALLBACK_PATH,
  hasGa4EditScope,
} from "@/shared/ga4";
import { AppError } from "@/server/lib/errors";
import {
  createGa4Client,
  Ga4ApiError,
  Ga4TokenError,
  isGa4InsufficientScopeError,
  type Ga4AccountSummary,
  type Ga4Property,
  type Ga4ReportRequest,
  type Ga4ReportResponse,
} from "@/server/lib/ga4Client";
import {
  buildReportRequest,
  type Ga4ReportInput,
} from "@/server/features/ga4/analyticsRequest";
import {
  Ga4ConnectionRepository,
  type Ga4Connection,
} from "@/server/features/ga4/repositories/Ga4ConnectionRepository";

type Ga4ReportResult = {
  propertyId: string;
  propertyName: string | null;
  connectedBy: string | null;
  request: Ga4ReportRequest;
  response: Ga4ReportResponse;
};

const CREATE_NEW_GA_ACCOUNT_SENTINEL = "__create_new__";

type Ga4PropertyListResult = {
  accounts: Array<{
    accountId: string;
    email: string | null;
    requiresReconnect: boolean;
    hasEditScope: boolean;
    gaAccounts: Ga4AccountSummary[];
    properties: Ga4Property[];
  }>;
};

export type CreateGa4PropertyResult =
  | {
      status: "connected";
      propertyId: string;
      propertyName: string;
      measurementId: string | null;
      defaultUri: string | null;
    }
  | {
      status: "scope_required";
    }
  | {
      status: "tos_required";
      tosUrl: string;
    };

/** Thrown when a project has no connected GA4 property. */
export class Ga4NotConnectedError extends Error {
  constructor(public readonly projectId: string) {
    super("Google Analytics is not connected for this project");
    this.name = "Ga4NotConnectedError";
  }
}

async function getConnection(projectId: string): Promise<Ga4Connection | null> {
  return Ga4ConnectionRepository.getByProjectId(projectId);
}

/** Whether this user has linked a google-analytics grant (regardless of whether
 *  they've picked a property yet). Drives the connect-vs-pick UI. */
async function userHasGrant(userId: string): Promise<boolean> {
  const rows = await db
    .select({ id: account.id })
    .from(account)
    .where(
      and(
        eq(account.userId, userId),
        eq(account.providerId, GA4_OAUTH_PROVIDER_ID),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

async function listGrantsForUser(userId: string) {
  return db
    .select({
      id: account.id,
      accountId: account.accountId,
      scope: account.scope,
    })
    .from(account)
    .where(
      and(
        eq(account.userId, userId),
        eq(account.providerId, GA4_OAUTH_PROVIDER_ID),
      ),
    );
}

/** Expected ways a stored grant fails to reach Google Analytics: no token
 *  could be minted (refresh token revoked or expired), or Google rejected the
 *  call (401/403). These surface a reconnect prompt without fault logging. */
export function isExpectedGrantFailure(error: unknown): boolean {
  if (error instanceof Ga4TokenError) return true;
  return (
    error instanceof Ga4ApiError &&
    (error.status === 401 || error.status === 403)
  );
}

async function listPropertiesForUserWithGrantStatus(
  userId: string,
): Promise<Ga4PropertyListResult> {
  const grants = await listGrantsForUser(userId);
  const accounts = await Promise.all(
    grants.map(async (grant) => {
      const client = createGa4Client({
        userId,
        ga4AccountId: grant.accountId,
      });

      try {
        const { accounts: gaAccounts, properties } =
          await client.listAccountSummaries();
        let email: string | null = null;
        try {
          email = await client.getUserInfoEmail();
        } catch {
          email = null;
        }
        return {
          accountId: grant.accountId,
          email,
          requiresReconnect: false,
          hasEditScope: hasGa4EditScope(grant.scope),
          gaAccounts,
          properties,
        };
      } catch (error) {
        if (!isExpectedGrantFailure(error)) {
          console.error(
            "Failed to list Google Analytics properties for account",
            grant.accountId,
            error,
          );
        }
        return {
          accountId: grant.accountId,
          email: null,
          requiresReconnect: true,
          hasEditScope: hasGa4EditScope(grant.scope),
          gaAccounts: [],
          properties: [],
        };
      }
    }),
  );
  return { accounts };
}

/** Map a GA4 property to a project. Rejects properties not present on the
 *  connector's grant (the Admin API only returns properties the grant can see,
 *  so presence implies access). */
async function setProperty(input: {
  projectId: string;
  organizationId: string;
  propertyId: string;
  accountId: string;
  userId: string;
}): Promise<Ga4Connection> {
  const grants = await listGrantsForUser(input.userId);
  if (!grants.some((grant) => grant.accountId === input.accountId)) {
    throw new AppError(
      "NOT_FOUND",
      "That Google account isn't connected to your SeoTool.im account.",
    );
  }

  const client = createGa4Client({
    userId: input.userId,
    ga4AccountId: input.accountId,
  });
  const properties = await client.listProperties();
  const match = properties.find((p) => p.property === input.propertyId);
  if (!match) {
    throw new AppError(
      "NOT_FOUND",
      "That Google Analytics property isn't available on your connected Google account.",
    );
  }
  let connectedAccountEmail: string | null = null;
  try {
    connectedAccountEmail = await client.getUserInfoEmail();
  } catch {
    connectedAccountEmail = null;
  }
  return Ga4ConnectionRepository.upsert({
    projectId: input.projectId,
    organizationId: input.organizationId,
    propertyId: input.propertyId,
    propertyName: match.displayName,
    connectedByUserId: input.userId,
    ga4AccountId: input.accountId,
    connectedAccountEmail,
  });
}

async function unlinkUserGrant(
  userId: string,
  ga4AccountId: string,
): Promise<void> {
  await db
    .delete(account)
    .where(
      and(
        eq(account.userId, userId),
        eq(account.providerId, GA4_OAUTH_PROVIDER_ID),
        eq(account.accountId, ga4AccountId),
      ),
    );
}

async function disconnect(input: {
  projectId: string;
  userId: string;
}): Promise<void> {
  const connection = await Ga4ConnectionRepository.getByProjectId(
    input.projectId,
  );
  await Ga4ConnectionRepository.deleteByProjectId(input.projectId);
  if (
    connection?.ga4AccountId &&
    connection.connectedByUserId === input.userId
  ) {
    const stillUsed = await Ga4ConnectionRepository.existsForConnectorAccount(
      input.userId,
      connection.ga4AccountId,
    );
    if (!stillUsed) {
      await unlinkUserGrant(input.userId, connection.ga4AccountId);
    }
  }
}

/** Pass-through of GA4 Data API `runReport` for a project's connected property. */
async function getReport(input: Ga4ReportInput): Promise<Ga4ReportResult> {
  const connection = await Ga4ConnectionRepository.getByProjectId(
    input.projectId,
  );
  if (!connection) {
    throw new Ga4NotConnectedError(input.projectId);
  }
  const request = buildReportRequest(input);
  const client = createGa4Client({
    userId: connection.connectedByUserId,
    ga4AccountId: connection.ga4AccountId ?? undefined,
  });
  const response = await client.runReport(connection.propertyId, request);
  return {
    propertyId: connection.propertyId,
    propertyName: connection.propertyName,
    connectedBy: connection.connectedAccountEmail,
    request,
    response,
  };
}

/** Provision a new GA4 property (and Analytics account via ToS ticket if
 *  needed), create its Web Data Stream, and bind the property to the project. */
async function createPropertyAndConnect(input: {
  projectId: string;
  organizationId: string;
  userId: string;
  googleAccountId?: string;
  gaAccountId?: string;
  existingAccountIds?: string[];
  afterTosRedirect?: boolean;
  accountDisplayName?: string;
  regionCode?: string;
  propertyName: string;
  websiteUrl: string;
  timeZone: string;
  currencyCode: string;
  returnOrigin: string;
}): Promise<CreateGa4PropertyResult> {
  const grants = await listGrantsForUser(input.userId);
  const grant = input.googleAccountId
    ? grants.find((g) => g.accountId === input.googleAccountId)
    : grants[0];
  if (!grant || !hasGa4EditScope(grant.scope)) {
    return { status: "scope_required" };
  }

  const client = createGa4Client({
    userId: input.userId,
    ga4AccountId: grant.accountId,
  });

  try {
    let parentAccount: string | undefined;
    if (
      input.gaAccountId &&
      input.gaAccountId !== CREATE_NEW_GA_ACCOUNT_SENTINEL
    ) {
      parentAccount = input.gaAccountId;
    } else if (input.gaAccountId !== CREATE_NEW_GA_ACCOUNT_SENTINEL) {
      const { accounts: gaAccounts } = await client.listAccountSummaries();
      if (input.existingAccountIds && input.existingAccountIds.length > 0) {
        const previousSet = new Set(input.existingAccountIds);
        const newlyCreated = gaAccounts.find(
          (entry) => !previousSet.has(entry.accountId),
        );
        parentAccount = newlyCreated?.accountId;
      } else {
        parentAccount = gaAccounts[0]?.accountId;
      }
    }

    if (!parentAccount) {
      if (input.afterTosRedirect) {
        throw new AppError(
          "VALIDATION_ERROR",
          "Google Analytics account creation was not completed. Please accept the Google Analytics Terms of Service and try again.",
        );
      }
      const ticket = await client.provisionAccountTicket({
        displayName: input.accountDisplayName?.trim() || input.propertyName,
        regionCode: (input.regionCode?.trim() || "US").toUpperCase(),
        redirectUri: `${input.returnOrigin}${GA4_PROVISION_CALLBACK_PATH}`,
      });
      return {
        status: "tos_required",
        tosUrl: `https://analytics.google.com/analytics/web/?provisioningSignup=false#/termsofservice/${encodeURIComponent(ticket.accountTicketId)}`,
      };
    }

    const createdProperty = await client.createProperty({
      parent: parentAccount,
      displayName: input.propertyName,
      timeZone: input.timeZone,
      currencyCode: input.currencyCode,
    });

    let measurementId: string | null = null;
    let defaultUri: string | null = input.websiteUrl;
    try {
      const stream = await client.createWebDataStream({
        propertyId: createdProperty.name,
        displayName: input.propertyName,
        defaultUri: input.websiteUrl,
      });
      measurementId = stream.measurementId;
      defaultUri = stream.defaultUri;
    } catch (streamError) {
      console.warn(
        "Created GA4 property but failed to create initial web data stream:",
        createdProperty.name,
        streamError,
      );
    }

    let connectedAccountEmail: string | null = null;
    try {
      connectedAccountEmail = await client.getUserInfoEmail();
    } catch {
      connectedAccountEmail = null;
    }

    await Ga4ConnectionRepository.upsert({
      projectId: input.projectId,
      organizationId: input.organizationId,
      propertyId: createdProperty.name,
      propertyName: createdProperty.displayName,
      connectedByUserId: input.userId,
      ga4AccountId: grant.accountId,
      connectedAccountEmail,
    });

    return {
      status: "connected",
      propertyId: createdProperty.name,
      propertyName: createdProperty.displayName,
      measurementId,
      defaultUri,
    };
  } catch (error) {
    if (isGa4InsufficientScopeError(error)) {
      return { status: "scope_required" };
    }
    if (error instanceof Ga4ApiError && error.status === 403) {
      throw new AppError(
        "FORBIDDEN",
        "This Google Analytics account does not allow creating properties. Choose another account or create a new Google Analytics account.",
      );
    }
    throw error;
  }
}

export const Ga4Service = {
  getConnection,
  userHasGrant,
  listPropertiesForUserWithGrantStatus,
  setProperty,
  createPropertyAndConnect,
  disconnect,
  getReport,
};
