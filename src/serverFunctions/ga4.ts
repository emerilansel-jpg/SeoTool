import { createServerFn } from "@tanstack/react-start";
import { getRequest, setCookie } from "@tanstack/react-start/server";
import { waitUntil } from "cloudflare:workers";
import { z } from "zod";
import { GA4_PROVISION_CALLBACK_PATH } from "@/shared/ga4";
import {
  GA4_PROVISION_RETURN_COOKIE,
  resolveProvisionReturnPath,
} from "@/server/features/ga4/provisionCallback";
import { Ga4Service } from "@/server/features/ga4/services/Ga4Service";
import { hasSelfHostedGa4Config } from "@/server/features/ga4/oauth-config";
import { createSelfHostedGa4AuthorizationUrl } from "@/server/features/ga4/selfHostedOAuth";
import { captureServerEvent } from "@/server/lib/posthog";
import { getPublicOrigin } from "@/server/mcp/public-origin";
import {
  getOptionalEnvValue,
  isHostedServerAuthMode,
} from "@/server/lib/runtime-env";
import {
  requireAuthenticatedContext,
  requireProjectContext,
} from "@/serverFunctions/middleware";

const projectScopedSchema = z.object({ projectId: z.string().min(1) });
const setPropertySchema = projectScopedSchema.extend({
  accountId: z.string().min(1),
  propertyId: z.string().min(1),
});
const createPropertySchema = projectScopedSchema.extend({
  googleAccountId: z.string().min(1).optional(),
  gaAccountId: z.string().min(1).optional(),
  existingAccountIds: z.array(z.string().min(1)).optional(),
  afterTosRedirect: z.boolean().optional(),
  accountDisplayName: z.string().trim().min(1).max(100).optional(),
  regionCode: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{2}$/)
    .optional(),
  propertyName: z.string().trim().min(1).max(100),
  websiteUrl: z
    .string()
    .trim()
    .url()
    .refine((value) => {
      const url = new URL(value);
      return url.protocol === "https:" || url.protocol === "http:";
    }, "Website URL must start with http:// or https://"),
  timeZone: z.string().trim().min(1).max(100),
  currencyCode: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{3}$/)
    .transform((value) => value.toUpperCase()),
  returnPath: z.string().optional(),
});
const startSelfHostedLinkSchema = z.object({
  callbackURL: z.string().min(1),
});

export const getGa4Connection = createServerFn({ method: "POST" })
  .middleware([requireProjectContext])
  .validator(projectScopedSchema)
  .handler(async ({ context }) => {
    const [connection, currentUserHasGrant, hosted, ga4Configured] =
      await Promise.all([
        Ga4Service.getConnection(context.projectId),
        Ga4Service.userHasGrant(context.userId),
        isHostedServerAuthMode(),
        hasSelfHostedGa4Config(),
      ]);
    return {
      connected: Boolean(connection),
      currentUserHasGrant,
      googleOAuthConfigured: hosted || ga4Configured,
      propertyId: connection?.propertyId ?? null,
      propertyName: connection?.propertyName ?? null,
      connectedByEmail: connection?.connectedAccountEmail ?? null,
      connectedAt: connection?.createdAt ?? null,
    };
  });

export const listGa4Properties = createServerFn({ method: "POST" })
  .middleware([requireProjectContext])
  .validator(projectScopedSchema)
  .handler(async ({ context }) => {
    const [propertyList, connection] = await Promise.all([
      Ga4Service.listPropertiesForUserWithGrantStatus(context.userId),
      Ga4Service.getConnection(context.projectId),
    ]);
    return {
      accounts: propertyList.accounts.map((grant) => ({
        accountId: grant.accountId,
        email: grant.email,
        requiresReconnect: grant.requiresReconnect,
        hasEditScope: grant.hasEditScope,
        gaAccounts: grant.gaAccounts,
        properties: grant.properties.map((property) => ({
          propertyId: property.property,
          displayName: property.displayName,
          selectable: true,
          isSelected:
            connection?.ga4AccountId === grant.accountId &&
            connection?.propertyId === property.property,
        })),
      })),
    };
  });

export const createGa4Property = createServerFn({ method: "POST" })
  .middleware([requireProjectContext])
  .validator(createPropertySchema)
  .handler(async ({ data, context }) => {
    const returnOrigin =
      (await getOptionalEnvValue("BETTER_AUTH_URL"))
        ?.trim()
        .replace(/\/+$/, "") || getPublicOrigin(getRequest());

    const result = await Ga4Service.createPropertyAndConnect({
      projectId: context.projectId,
      organizationId: context.organizationId,
      userId: context.userId,
      googleAccountId: data.googleAccountId,
      gaAccountId: data.gaAccountId,
      existingAccountIds: data.existingAccountIds,
      afterTosRedirect: data.afterTosRedirect,
      accountDisplayName: data.accountDisplayName,
      regionCode: data.regionCode,
      propertyName: data.propertyName,
      websiteUrl: data.websiteUrl,
      timeZone: data.timeZone,
      currencyCode: data.currencyCode,
      returnOrigin,
    });

    if (result.status === "tos_required") {
      const returnPath = resolveProvisionReturnPath(
        data.returnPath,
        context.projectId,
      );
      setCookie(GA4_PROVISION_RETURN_COOKIE, returnPath, {
        httpOnly: true,
        path: GA4_PROVISION_CALLBACK_PATH,
        sameSite: "lax",
        secure: returnOrigin.startsWith("https:"),
        maxAge: 1800,
      });
      return result;
    }

    if (result.status === "connected") {
      waitUntil(
        captureServerEvent({
          distinctId: context.userId,
          event: "ga4:property_create",
          organizationId: context.organizationId,
          properties: {
            project_id: context.projectId,
            property_id: result.propertyId,
          },
        }),
      );
    }

    return result;
  });

export const setGa4Property = createServerFn({ method: "POST" })
  .middleware([requireProjectContext])
  .validator(setPropertySchema)
  .handler(async ({ data, context }) => {
    const connection = await Ga4Service.setProperty({
      projectId: context.projectId,
      organizationId: context.organizationId,
      accountId: data.accountId,
      propertyId: data.propertyId,
      userId: context.userId,
    });
    waitUntil(
      captureServerEvent({
        distinctId: context.userId,
        event: "ga4:property_select",
        organizationId: context.organizationId,
        properties: {
          project_id: context.projectId,
          property_id: data.propertyId,
        },
      }),
    );
    return {
      connected: true as const,
      propertyId: connection.propertyId,
      propertyName: connection.propertyName,
    };
  });

export const disconnectGa4 = createServerFn({ method: "POST" })
  .middleware([requireProjectContext])
  .validator(projectScopedSchema)
  .handler(async ({ context }) => {
    await Ga4Service.disconnect({
      projectId: context.projectId,
      userId: context.userId,
    });
    waitUntil(
      captureServerEvent({
        distinctId: context.userId,
        event: "ga4:disconnect",
        organizationId: context.organizationId,
        properties: { project_id: context.projectId },
      }),
    );
    return { connected: false as const };
  });

export const startSelfHostedGa4Link = createServerFn({ method: "POST" })
  .middleware([requireAuthenticatedContext])
  .validator(startSelfHostedLinkSchema)
  .handler(async ({ data, context }) => {
    const publicOrigin = getPublicOrigin(getRequest());
    const url = await createSelfHostedGa4AuthorizationUrl({
      user: {
        userId: context.userId,
        userEmail: context.userEmail,
      },
      callbackURL: data.callbackURL,
      publicOrigin,
    });

    return { url };
  });
