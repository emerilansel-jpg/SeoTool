import * as React from "react";
import { useMutation, useQuery, type QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import { captureClientEvent } from "@/client/lib/posthog";
import { createGa4Property } from "@/serverFunctions/ga4";
import { getProjects } from "@/serverFunctions/projects";
import type { CreateGa4FormSubmission } from "@/client/features/ga4/CreateGa4PropertyForm";
import { startGa4EditLink } from "@/client/features/ga4/startGa4Link";
import {
  buildGa4ProvisionCallbackUrl,
  clearCreatedGa4Tag,
  clearGa4CreateDraft,
  clearProvisionReturnParamsFromUrl,
  readCreatedGa4Tag,
  readGa4CreateDraft,
  saveCreatedGa4Tag,
  saveGa4CreateDraft,
  type CreatedGa4TagInfo,
  type ProvisionReturnState,
} from "@/client/features/ga4/ga4-provision-draft";

export const GA4_GRANT_STATUS_KEY = ["ga4GrantStatus"];

export function invalidateGa4ProjectQueries(
  queryClient: QueryClient,
  projectId: string,
): void {
  const keys: unknown[][] = [
    ["ga4Connection", projectId],
    ["ga4Properties", projectId],
    GA4_GRANT_STATUS_KEY,
    ["ga4Report", projectId],
    ["ga4ReportTable", projectId],
    ["dashboardActivation", projectId],
    ["dashboardGa4Report", projectId],
  ];
  for (const queryKey of keys) {
    void queryClient.invalidateQueries({ queryKey });
  }
}

type Ga4ProvisionAccount = {
  accountId: string;
  email: string | null;
  requiresReconnect: boolean;
  hasEditScope: boolean;
  gaAccounts: Array<{ accountId: string; displayName: string }>;
};

export function useGa4ProvisionFlow({
  projectId,
  queryClient,
  accounts,
  healthyAccounts,
  propertiesLoaded,
  pendingProvision,
  clearPendingProvision,
  onConnected,
}: {
  projectId: string;
  queryClient: QueryClient;
  accounts: Ga4ProvisionAccount[];
  healthyAccounts: Ga4ProvisionAccount[];
  propertiesLoaded: boolean;
  pendingProvision: ProvisionReturnState | null;
  clearPendingProvision: () => void;
  onConnected: () => void;
}) {
  const [creating, setCreating] = React.useState(() =>
    Boolean(pendingProvision && readGa4CreateDraft(projectId)),
  );
  const [createdTag, setCreatedTag] = React.useState<CreatedGa4TagInfo | null>(
    () => readCreatedGa4Tag(projectId),
  );
  const resumedProvisionRef = React.useRef(false);

  const projectsQuery = useQuery({
    queryKey: ["projects"],
    queryFn: () => getProjects(),
    enabled: creating || Boolean(pendingProvision),
  });
  const projectSummary =
    projectsQuery.data?.find((entry) => entry.id === projectId) ?? null;

  const createPropertyMutation = useMutation({
    mutationFn: (payload: {
      googleAccountId?: string;
      googleAccountEmail?: string | null;
      gaAccountId?: string;
      existingAccountIds?: string[];
      afterTosRedirect?: boolean;
      accountDisplayName?: string;
      regionCode?: string;
      propertyName: string;
      websiteUrl: string;
      timeZone: string;
      currencyCode: string;
    }) => {
      const returnPath =
        typeof window !== "undefined" ? window.location.pathname : undefined;
      return createGa4Property({
        data: {
          projectId,
          googleAccountId: payload.googleAccountId,
          gaAccountId: payload.gaAccountId,
          existingAccountIds: payload.existingAccountIds,
          afterTosRedirect: payload.afterTosRedirect,
          accountDisplayName: payload.accountDisplayName,
          regionCode: payload.regionCode,
          propertyName: payload.propertyName,
          websiteUrl: payload.websiteUrl,
          timeZone: payload.timeZone,
          currencyCode: payload.currencyCode,
          returnPath,
        },
      });
    },
    onSuccess: (result, variables) => {
      if (result.status === "scope_required") {
        void startGa4EditLink(
          buildGa4ProvisionCallbackUrl(window.location.href),
          variables.googleAccountEmail,
        );
        return;
      }
      if (result.status === "tos_required") {
        window.location.href = result.tosUrl;
        return;
      }
      clearGa4CreateDraft(projectId);
      clearPendingProvision();
      setCreating(false);
      onConnected();

      const tagInfo: CreatedGa4TagInfo = {
        propertyId: result.propertyId,
        propertyName: result.propertyName,
        measurementId: result.measurementId,
        defaultUri: result.defaultUri,
      };
      if (tagInfo.measurementId) {
        saveCreatedGa4Tag(projectId, tagInfo);
        setCreatedTag(tagInfo);
      }
      captureClientEvent("ga4:property_create");
      toast.success("Google Analytics 4 property created and connected");
      invalidateGa4ProjectQueries(queryClient, projectId);
    },
    onError: (error) => {
      clearPendingProvision();
      toast.error(getStandardErrorMessage(error));
    },
  });

  const { mutate: runCreateProperty } = createPropertyMutation;

  React.useEffect(() => {
    if (!pendingProvision || resumedProvisionRef.current || !propertiesLoaded) {
      return;
    }
    resumedProvisionRef.current = true;
    clearProvisionReturnParamsFromUrl();

    const draft = readGa4CreateDraft(projectId);
    if (!draft) {
      clearPendingProvision();
      setCreating(false);
      return;
    }

    const matchedAccount =
      accounts.find((entry) => entry.accountId === draft.googleAccountId) ??
      healthyAccounts[0];
    if (
      pendingProvision.mode === "scope" &&
      (!matchedAccount || !matchedAccount.hasEditScope)
    ) {
      clearGa4CreateDraft(projectId);
      clearPendingProvision();
      setCreating(true);
      toast.error("Google Analytics management permission was not granted.");
      return;
    }

    const isAfterTos = pendingProvision.mode === "tos";
    const resolvedGaAccountId = pendingProvision.accountId
      ? pendingProvision.accountId
      : isAfterTos
        ? undefined
        : draft.gaAccountId;

    setCreating(true);
    runCreateProperty({
      googleAccountId: matchedAccount?.accountId ?? draft.googleAccountId,
      googleAccountEmail: matchedAccount?.email ?? null,
      gaAccountId: resolvedGaAccountId,
      existingAccountIds: draft.existingAccountIds,
      afterTosRedirect: isAfterTos,
      accountDisplayName: draft.accountDisplayName,
      regionCode: draft.regionCode,
      propertyName: draft.propertyName,
      websiteUrl: draft.websiteUrl,
      timeZone: draft.timeZone,
      currencyCode: draft.currencyCode,
    });
  }, [
    accounts,
    clearPendingProvision,
    healthyAccounts,
    pendingProvision,
    projectId,
    propertiesLoaded,
    runCreateProperty,
  ]);

  function submitCreateProperty(values: CreateGa4FormSubmission) {
    saveGa4CreateDraft({
      projectId,
      googleAccountId: values.googleAccountId,
      gaAccountId: values.gaAccountId,
      existingAccountIds: values.existingAccountIds,
      accountDisplayName: values.accountDisplayName,
      regionCode: values.regionCode,
      propertyName: values.propertyName,
      websiteUrl: values.websiteUrl,
      timeZone: values.timeZone,
      currencyCode: values.currencyCode,
    });

    if (!values.hasEditScope) {
      void startGa4EditLink(
        buildGa4ProvisionCallbackUrl(window.location.href),
        values.googleAccountEmail,
      );
      return;
    }

    runCreateProperty({
      googleAccountId: values.googleAccountId,
      googleAccountEmail: values.googleAccountEmail,
      gaAccountId: values.gaAccountId,
      existingAccountIds: values.existingAccountIds,
      accountDisplayName: values.accountDisplayName,
      regionCode: values.regionCode,
      propertyName: values.propertyName,
      websiteUrl: values.websiteUrl,
      timeZone: values.timeZone,
      currencyCode: values.currencyCode,
    });
  }

  function cancelCreating() {
    clearGa4CreateDraft(projectId);
    setCreating(false);
  }

  function dismissCreatedTag() {
    clearCreatedGa4Tag(projectId);
    setCreatedTag(null);
  }

  function resetProvisionState() {
    clearGa4CreateDraft(projectId);
    clearCreatedGa4Tag(projectId);
    setCreatedTag(null);
    setCreating(false);
  }

  return {
    creating,
    startCreating: () => setCreating(true),
    cancelCreating,
    createdTag,
    dismissCreatedTag,
    resetProvisionState,
    projectSummary,
    isSubmittingCreate: createPropertyMutation.isPending,
    submitCreateProperty,
  };
}
