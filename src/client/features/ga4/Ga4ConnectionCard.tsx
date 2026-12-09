import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { isHostedClientAuthMode } from "@/lib/auth-mode";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import { captureClientEvent } from "@/client/lib/posthog";
import { GoogleGlyph } from "@/client/features/gsc/GoogleGlyph";
import { Ga4SelfHostedSetupWarning } from "@/client/features/ga4/SelfHostedSetupWarning";
import {
  PropertyPicker,
  type Ga4PropertySelection,
} from "@/client/features/ga4/PropertyPicker";
import { CreateGa4PropertyForm } from "@/client/features/ga4/CreateGa4PropertyForm";
import {
  Ga4ConnectedState,
  Ga4IntegrationCard,
} from "@/client/features/ga4/Ga4ConnectionParts";
import {
  readProvisionReturnParams,
  type ProvisionReturnState,
} from "@/client/features/ga4/ga4-provision-draft";
import {
  GA4_GRANT_STATUS_KEY,
  invalidateGa4ProjectQueries,
  useGa4ProvisionFlow,
} from "@/client/features/ga4/useGa4ProvisionFlow";
import { startGa4Link } from "@/client/features/ga4/startGa4Link";
import {
  disconnectGa4,
  getGa4Connection,
  listGa4Properties,
  setGa4Property,
} from "@/serverFunctions/ga4";

export function Ga4ConnectionCard({ projectId }: { projectId: string }) {
  const hosted = isHostedClientAuthMode();
  const queryClient = useQueryClient();
  const [pendingProvision, setPendingProvision] =
    React.useState<ProvisionReturnState | null>(() =>
      readProvisionReturnParams(),
    );
  const clearPendingProvision = React.useCallback(
    () => setPendingProvision(null),
    [],
  );
  const [picking, setPicking] = React.useState(false);
  const [selection, setSelection] = React.useState<Ga4PropertySelection | null>(
    null,
  );

  const connectionQuery = useQuery({
    queryKey: ["ga4Connection", projectId],
    queryFn: () => getGa4Connection({ data: { projectId } }),
  });
  const connection = connectionQuery.data;
  const connected = Boolean(connection?.connected);
  const selfHostedNeedsSetup =
    !hosted && connectionQuery.isSuccess && !connection?.googleOAuthConfigured;

  const showPicker = picking || (connection?.currentUserHasGrant && !connected);
  const propertiesQuery = useQuery({
    queryKey: ["ga4Properties", projectId],
    queryFn: () => listGa4Properties({ data: { projectId } }),
    enabled: Boolean((showPicker || pendingProvision) && !selfHostedNeedsSetup),
  });

  const accounts = React.useMemo(
    () => propertiesQuery.data?.accounts ?? [],
    [propertiesQuery.data?.accounts],
  );
  const healthyAccounts = React.useMemo(
    () => accounts.filter((account) => !account.requiresReconnect),
    [accounts],
  );
  const requiresReconnect = accounts.some(
    (account) => account.requiresReconnect,
  );

  const provision = useGa4ProvisionFlow({
    projectId,
    queryClient,
    accounts,
    healthyAccounts,
    propertiesLoaded: propertiesQuery.isSuccess,
    pendingProvision,
    clearPendingProvision,
    onConnected: () => setPicking(false),
  });

  React.useEffect(() => {
    if (!requiresReconnect) return;
    void queryClient.invalidateQueries({
      queryKey: ["ga4Connection", projectId],
    });
    void queryClient.invalidateQueries({ queryKey: GA4_GRANT_STATUS_KEY });
  }, [requiresReconnect, queryClient, projectId]);

  React.useEffect(() => {
    if (selection) return;
    for (const account of accounts) {
      const selectedProperty = account.properties.find(
        (property) => property.isSelected,
      );
      if (selectedProperty) {
        setSelection({
          accountId: account.accountId,
          propertyId: selectedProperty.propertyId,
        });
        return;
      }
    }
  }, [accounts, selection]);

  const setPropertyMutation = useMutation({
    mutationFn: (selected: Ga4PropertySelection) =>
      setGa4Property({ data: { projectId, ...selected } }),
    onSuccess: () => {
      captureClientEvent("ga4:property_select");
      toast.success("Google Analytics connected");
      setPicking(false);
      invalidateGa4ProjectQueries(queryClient, projectId);
    },
    onError: (error) => toast.error(getStandardErrorMessage(error)),
  });

  const disconnectMutation = useMutation({
    mutationFn: () => disconnectGa4({ data: { projectId } }),
    onSuccess: () => {
      toast.success("Google Analytics disconnected");
      provision.resetProvisionState();
      setPicking(false);
      setSelection(null);
      invalidateGa4ProjectQueries(queryClient, projectId);
    },
    onError: (error) => toast.error(getStandardErrorMessage(error)),
  });

  const handleConnect = () => void startGa4Link(window.location.href);

  return (
    <Ga4IntegrationCard
      status={
        connectionQuery.isLoading || connectionQuery.isError
          ? undefined
          : selfHostedNeedsSetup
            ? "setup_required"
            : connected
              ? "connected"
              : "disconnected"
      }
    >
      {connectionQuery.isLoading ? (
        <div className="flex items-center gap-2 text-sm text-base-content/50">
          <span className="loading loading-spinner loading-sm" />
          Checking…
        </div>
      ) : connectionQuery.isError ? (
        <div className="space-y-3">
          <p className="text-sm text-error">
            {getStandardErrorMessage(
              connectionQuery.error,
              "Couldn't check Google Analytics connection.",
            )}
          </p>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => void connectionQuery.refetch()}
          >
            Try again
          </button>
        </div>
      ) : selfHostedNeedsSetup ? (
        <Ga4SelfHostedSetupWarning />
      ) : pendingProvision &&
        (propertiesQuery.isLoading || provision.isSubmittingCreate) ? (
        <div className="flex items-center gap-2 text-sm text-base-content/60">
          <span className="loading loading-spinner loading-sm" />
          Creating your Google Analytics 4 property…
        </div>
      ) : provision.creating && healthyAccounts.length > 0 ? (
        <CreateGa4PropertyForm
          accounts={healthyAccounts}
          project={provision.projectSummary}
          pending={provision.isSubmittingCreate}
          onSubmit={provision.submitCreateProperty}
          onCancel={provision.cancelCreating}
        />
      ) : connected && !picking ? (
        <Ga4ConnectedState
          propertyName={connection?.propertyName ?? ""}
          propertyId={connection?.propertyId ?? ""}
          connectedByEmail={connection?.connectedByEmail ?? null}
          createdTag={provision.createdTag}
          onDismissTag={provision.dismissCreatedTag}
          onChange={() => {
            setSelection(null);
            setPicking(true);
          }}
          onDisconnect={() => disconnectMutation.mutate()}
          disconnecting={disconnectMutation.isPending}
        />
      ) : showPicker ? (
        <PropertyPicker
          loading={propertiesQuery.isLoading}
          error={propertiesQuery.isError}
          accounts={accounts}
          selection={selection}
          onSelect={setSelection}
          onSave={() => selection && setPropertyMutation.mutate(selection)}
          saving={setPropertyMutation.isPending}
          onRetry={() => void propertiesQuery.refetch()}
          onReconnect={handleConnect}
          onStartCreate={hosted ? provision.startCreating : undefined}
          secondaryAction={
            connected
              ? { label: "Cancel", onClick: () => setPicking(false) }
              : {
                  label: "Disconnect",
                  destructive: true,
                  disabled: disconnectMutation.isPending,
                  onClick: () => disconnectMutation.mutate(),
                }
          }
        />
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-base-content/70">
            Connect Google Analytics 4 to see traffic, sessions, users, and
            engagement for this website.
          </p>
          <button
            type="button"
            onClick={handleConnect}
            className="inline-flex items-center gap-2.5 rounded-lg border border-base-300 bg-base-100 px-4 py-2.5 text-sm font-semibold text-base-content shadow-sm transition hover:bg-base-200 hover:shadow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <GoogleGlyph className="size-[18px]" />
            Connect with Google
          </button>
        </div>
      )}
    </Ga4IntegrationCard>
  );
}
