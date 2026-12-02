import { createServerFn } from "@tanstack/react-start";
import { KeywordResearchProService } from "@/server/features/keywords/services/KeywordResearchProService";
import { resolveLabsMarket } from "@/shared/keyword-locations";
import {
  keywordResearchProBacklinksSchema,
  keywordResearchProSchema,
  keywordResearchProSerpChunkSchema,
} from "@/types/schemas/keyword-research-pro";
import { requireProjectContext } from "@/serverFunctions/middleware";
import { isHostedServerAuthMode } from "@/server/lib/runtime-env";
import { isPlatformAdmin } from "@/server/lib/platform-admin";
import { KeywordProRepository } from "@/server/features/keywords/repositories/KeywordProRepository";
import { QuotaRepository } from "@/server/features/billing/repositories/QuotaRepository";
import { AppError } from "@/server/lib/errors";
import { resolveAllAccessFeatureEntitlement } from "@/shared/keyword-pro-membership";
import type { KeywordResearchProBillingMode } from "@/shared/keyword-research-pro";

type ProAuthContext = {
  organizationId: string;
  userId: string;
  userEmail: string;
  projectId: string;
};

async function resolveProExecutionContext(
  context: ProAuthContext,
  billingMode: KeywordResearchProBillingMode,
  inlineByokCredential?: string,
) {
  if (await isHostedServerAuthMode()) {
    const [membership, subscription, admin] = await Promise.all([
      KeywordProRepository.getMembership(context.organizationId),
      QuotaRepository.getSubscription(context.organizationId),
      isPlatformAdmin({
        userId: context.userId,
        userEmail: context.userEmail,
      }),
    ]);
    const entitlement = resolveAllAccessFeatureEntitlement({
      membershipStatus: membership?.status,
      membershipCurrentPeriodEnd: membership?.currentPeriodEnd,
      subscription,
    });
    if (!admin && !entitlement.hasFeatureAccess) {
      throw new AppError(
        "PAYMENT_REQUIRED",
        "An active SeoTool.im paid plan is required for Pro Analysis.",
      );
    }
  }

  let byokCredential = inlineByokCredential;
  if (billingMode === "byok" && !byokCredential) {
    const { ByokRepository } =
      await import("@/server/features/byok/repositories/ByokRepository");
    const saved = await ByokRepository.getByOrganizationId(
      context.organizationId,
    );
    if (!saved?.dataforseoApiKey) {
      throw new AppError(
        "VALIDATION_ERROR",
        "DataForSEO BYOK key is not configured. Please save it in Settings > BYOK Integrations or enter it here.",
      );
    }
    byokCredential = saved.dataforseoApiKey;
  }

  return byokCredential;
}

export const researchKeywordsPro = createServerFn({ method: "POST" })
  .middleware([requireProjectContext])
  .validator(keywordResearchProSchema)
  .handler(async ({ data, context }) => {
    const byokCredential = await resolveProExecutionContext(
      context,
      data.billingMode,
      data.byokCredential,
    );

    return KeywordResearchProService.research(
      {
        ...data,
        ...resolveLabsMarket(data, context.project),
        projectId: context.projectId,
        byokCredential,
      },
      { ...context, projectId: context.projectId },
    );
  });

export const researchKeywordsProOverview = createServerFn({ method: "POST" })
  .middleware([requireProjectContext])
  .validator(keywordResearchProSchema)
  .handler(async ({ data, context }) => {
    const byokCredential = await resolveProExecutionContext(
      context,
      data.billingMode,
      data.byokCredential,
    );

    return KeywordResearchProService.researchOverview(
      {
        ...data,
        ...resolveLabsMarket(data, context.project),
        projectId: context.projectId,
        byokCredential,
      },
      { ...context, projectId: context.projectId },
    );
  });

export const researchKeywordsProSerpChunk = createServerFn({ method: "POST" })
  .middleware([requireProjectContext])
  .validator(keywordResearchProSerpChunkSchema)
  .handler(async ({ data, context }) => {
    const byokCredential = await resolveProExecutionContext(
      context,
      data.billingMode,
      data.byokCredential,
    );

    return KeywordResearchProService.researchSerpChunk(
      {
        ...data,
        ...resolveLabsMarket(data, context.project),
        projectId: context.projectId,
        byokCredential,
      },
      { ...context, projectId: context.projectId },
    );
  });

export const researchKeywordsProBacklinks = createServerFn({ method: "POST" })
  .middleware([requireProjectContext])
  .validator(keywordResearchProBacklinksSchema)
  .handler(async ({ data, context }) => {
    const byokCredential = await resolveProExecutionContext(
      context,
      data.billingMode,
      data.byokCredential,
    );

    return KeywordResearchProService.enrichBacklinks(
      {
        ...data,
        projectId: context.projectId,
        byokCredential,
      },
      { ...context, projectId: context.projectId },
    );
  });
